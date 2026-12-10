import type { Project } from '@studio/core';
import { STUDIO_TOOLS, type StudioToolDefinition, type ToolCallInput } from './tools.js';

export type LLMProvider = 'local' | 'gemini' | 'openai' | 'anthropic' | 'ollama';

export interface AdapterMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: ToolCallInput[];
  toolCallId?: string;
  toolName?: string;
  imageDataUrl?: string;
}

export interface AdapterResponse {
  text: string;
  toolCalls: ToolCallInput[];
}

export interface AdapterConfig {
  provider: LLMProvider;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface GenerateOptions {
  signal?: AbortSignal;
}

export interface LLMAdapter {
  provider: LLMProvider;
  model: string;
  generate(
    messages: AdapterMessage[],
    tools: StudioToolDefinition[],
    options?: GenerateOptions,
  ): Promise<AdapterResponse>;
}

function createDeadlineSignal(timeoutMs: number, externalSignal?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error(`LLM request timed out after ${timeoutMs}ms`)), timeoutMs);
  const onAbort = () => ctrl.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      ctrl.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
  }
  return {
    signal: ctrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onAbort);
    },
  };
}

export const DEFAULT_MODELS: Record<LLMProvider, string> = {
  local: 'studio-local-planner-v1',
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest',
  ollama: 'llama3.2',
};

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function safeJsonParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function createOpenAIAdapter(config: AdapterConfig, isOllama = false): LLMAdapter {
  const fetchFn = config.fetchImpl ?? fetch;
  const model = config.model || (isOllama ? DEFAULT_MODELS.ollama : DEFAULT_MODELS.openai);
  const baseUrl = (config.baseUrl || (isOllama ? 'http://127.0.0.1:11434' : 'https://api.openai.com')).replace(
    /\/+$/,
    '',
  );

  return {
    provider: isOllama ? 'ollama' : 'openai',
    model,
    async generate(messages, tools, options) {
      const apiMessages: Array<Record<string, unknown>> = [];
      for (const msg of messages) {
        if (msg.role === 'assistant') {
          apiMessages.push({
            role: 'assistant',
            content: msg.content || null,
            ...(msg.toolCalls && msg.toolCalls.length > 0
              ? {
                  tool_calls: msg.toolCalls.map((tc) => ({
                    id: tc.id,
                    type: 'function',
                    function: {
                      name: tc.name,
                      arguments: JSON.stringify(tc.args ?? {}),
                    },
                  })),
                }
              : {}),
          });
        } else if (msg.role === 'tool') {
          apiMessages.push({
            role: 'tool',
            tool_call_id: msg.toolCallId ?? 'call_0',
            content: msg.content,
          });
          if (msg.imageDataUrl && !isOllama) {
            apiMessages.push({
              role: 'user',
              content: [
                { type: 'text', text: `Preview image returned from ${msg.toolName ?? 'render_preview'}:` },
                { type: 'image_url', image_url: { url: msg.imageDataUrl } },
              ],
            });
          }
        } else {
          apiMessages.push({
            role: msg.role,
            content: msg.content,
          });
        }
      }

      const openAiTools = tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.jsonSchema,
        },
      }));

      const endpoint = isOllama ? `${baseUrl}/api/chat` : `${baseUrl}/v1/chat/completions`;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (!isOllama && config.apiKey) {
        headers.Authorization = `Bearer ${config.apiKey}`;
      }

      const body = isOllama
        ? {
            model,
            stream: false,
            messages: apiMessages,
            tools: openAiTools,
          }
        : {
            model,
            messages: apiMessages,
            tools: openAiTools,
            tool_choice: 'auto',
          };

      const { signal, cleanup } = createDeadlineSignal(config.timeoutMs ?? 30000, options?.signal);
      let res: Response;
      try {
        res = await fetchFn(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal,
        });
      } finally {
        cleanup();
      }

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`${isOllama ? 'Ollama' : 'OpenAI'} API error (${res.status}): ${errText}`);
      }

      const json = (await res.json()) as Record<string, unknown>;
      const message = isOllama
        ? (json.message as Record<string, unknown> | undefined)
        : ((json.choices as Array<Record<string, unknown>> | undefined)?.[0]?.message as
            | Record<string, unknown>
            | undefined);

      const text = typeof message?.content === 'string' ? message.content : '';
      const rawToolCalls = Array.isArray(message?.tool_calls)
        ? (message.tool_calls as Array<Record<string, unknown>>)
        : [];

      const toolCalls: ToolCallInput[] = rawToolCalls.map((tc, idx) => {
        const fn = (tc.function ?? {}) as Record<string, unknown>;
        const rawArgs = fn.arguments;
        const args =
          typeof rawArgs === 'string'
            ? safeJsonParse(rawArgs)
            : typeof rawArgs === 'object' && rawArgs !== null
              ? (rawArgs as Record<string, unknown>)
              : {};
        return {
          id: typeof tc.id === 'string' ? tc.id : `tc_${Date.now()}_${idx}`,
          name: String(fn.name ?? ''),
          args,
        };
      });

      return { text, toolCalls };
    },
  };
}

function createGeminiAdapter(config: AdapterConfig): LLMAdapter {
  const fetchFn = config.fetchImpl ?? fetch;
  const model = config.model || DEFAULT_MODELS.gemini;
  const baseUrl = (config.baseUrl || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');

  return {
    provider: 'gemini',
    model,
    async generate(messages, tools, options) {
      if (!config.apiKey) {
        throw new Error('GEMINI_API_KEY is not configured on the server.');
      }

      const systemTexts: string[] = [];
      const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];

      for (const msg of messages) {
        if (msg.role === 'system') {
          systemTexts.push(msg.content);
          continue;
        }
        if (msg.role === 'user') {
          contents.push({ role: 'user', parts: [{ text: msg.content }] });
          continue;
        }
        if (msg.role === 'assistant') {
          const parts: Array<Record<string, unknown>> = [];
          if (msg.content) parts.push({ text: msg.content });
          for (const tc of msg.toolCalls ?? []) {
            parts.push({
              functionCall: {
                name: tc.name,
                args: tc.args,
              },
            });
          }
          contents.push({ role: 'model', parts });
          continue;
        }
        if (msg.role === 'tool') {
          const parts: Array<Record<string, unknown>> = [
            {
              functionResponse: {
                name: msg.toolName ?? 'tool',
                response: safeJsonParse(msg.content),
              },
            },
          ];
          if (msg.imageDataUrl) {
            const parsedImg = parseDataUrl(msg.imageDataUrl);
            if (parsedImg) {
              parts.push({
                inlineData: {
                  mimeType: parsedImg.mimeType,
                  data: parsedImg.data,
                },
              });
            }
          }
          contents.push({ role: 'user', parts });
        }
      }

      const payload: Record<string, unknown> = {
        contents,
        tools: [
          {
            functionDeclarations: tools.map((t) => ({
              name: t.name,
              description: t.description,
              parameters: t.jsonSchema,
            })),
          },
        ],
      };

      if (systemTexts.length > 0) {
        payload.systemInstruction = {
          parts: [{ text: systemTexts.join('\n\n') }],
        };
      }

      const url = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(
        config.apiKey,
      )}`;
      const { signal, cleanup } = createDeadlineSignal(config.timeoutMs ?? 30000, options?.signal);
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal,
        });
      } finally {
        cleanup();
      }

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Gemini API error (${res.status}): ${errText}`);
      }

      const json = (await res.json()) as Record<string, unknown>;
      const candidates = json.candidates as Array<Record<string, unknown>> | undefined;
      const content = candidates?.[0]?.content as Record<string, unknown> | undefined;
      const parts = Array.isArray(content?.parts) ? (content.parts as Array<Record<string, unknown>>) : [];

      const texts: string[] = [];
      const toolCalls: ToolCallInput[] = [];
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (typeof part.text === 'string') {
          texts.push(part.text);
        }
        if (part.functionCall && typeof part.functionCall === 'object') {
          const fc = part.functionCall as Record<string, unknown>;
          toolCalls.push({
            id: `gemini_${Date.now()}_${i}`,
            name: String(fc.name ?? ''),
            args:
              typeof fc.args === 'object' && fc.args !== null
                ? (fc.args as Record<string, unknown>)
                : {},
          });
        }
      }

      return { text: texts.join('\n'), toolCalls };
    },
  };
}

function createAnthropicAdapter(config: AdapterConfig): LLMAdapter {
  const fetchFn = config.fetchImpl ?? fetch;
  const model = config.model || DEFAULT_MODELS.anthropic;
  const baseUrl = (config.baseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');

  return {
    provider: 'anthropic',
    model,
    async generate(messages, tools, options) {
      if (!config.apiKey) {
        throw new Error('ANTHROPIC_API_KEY is not configured on the server.');
      }

      const systemTexts: string[] = [];
      const apiMessages: Array<{ role: 'user' | 'assistant'; content: Array<Record<string, unknown>> }> = [];

      for (const msg of messages) {
        if (msg.role === 'system') {
          systemTexts.push(msg.content);
          continue;
        }
        if (msg.role === 'user') {
          apiMessages.push({ role: 'user', content: [{ type: 'text', text: msg.content }] });
          continue;
        }
        if (msg.role === 'assistant') {
          const blocks: Array<Record<string, unknown>> = [];
          if (msg.content) blocks.push({ type: 'text', text: msg.content });
          for (const tc of msg.toolCalls ?? []) {
            blocks.push({
              type: 'tool_use',
              id: tc.id,
              name: tc.name,
              input: tc.args,
            });
          }
          apiMessages.push({ role: 'assistant', content: blocks });
          continue;
        }
        if (msg.role === 'tool') {
          const toolContent: Array<Record<string, unknown>> = [{ type: 'text', text: msg.content }];
          if (msg.imageDataUrl) {
            const parsedImg = parseDataUrl(msg.imageDataUrl);
            if (parsedImg) {
              toolContent.push({
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: parsedImg.mimeType,
                  data: parsedImg.data,
                },
              });
            }
          }
          apiMessages.push({
            role: 'user',
            content: [
              {
                type: 'tool_result',
                tool_use_id: msg.toolCallId ?? 'call_0',
                content: toolContent,
              },
            ],
          });
        }
      }

      const { signal, cleanup } = createDeadlineSignal(config.timeoutMs ?? 30000, options?.signal);
      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/v1/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': config.apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: 2048,
            system: systemTexts.join('\n\n'),
            messages: apiMessages,
            tools: tools.map((t) => ({
              name: t.name,
              description: t.description,
              input_schema: t.jsonSchema,
            })),
          }),
          signal,
        });
      } finally {
        cleanup();
      }

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Anthropic API error (${res.status}): ${errText}`);
      }

      const json = (await res.json()) as Record<string, unknown>;
      const blocks = Array.isArray(json.content) ? (json.content as Array<Record<string, unknown>>) : [];
      const texts: string[] = [];
      const toolCalls: ToolCallInput[] = [];

      for (const b of blocks) {
        if (b.type === 'text' && typeof b.text === 'string') {
          texts.push(b.text);
        } else if (b.type === 'tool_use') {
          toolCalls.push({
            id: String(b.id ?? `anthropic_${Date.now()}`),
            name: String(b.name ?? ''),
            args:
              typeof b.input === 'object' && b.input !== null
                ? (b.input as Record<string, unknown>)
                : {},
          });
        }
      }

      return { text: texts.join('\n'), toolCalls };
    },
  };
}

const COLOR_MAP: Record<string, string> = {
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22c55e',
  yellow: '#eab308',
  amber: '#f59e0b',
  gold: '#f59e0b',
  orange: '#f97316',
  purple: '#a855f7',
  violet: '#8b5cf6',
  pink: '#ec4899',
  cyan: '#06b6d4',
  sky: '#0ea5e9',
  white: '#ffffff',
  black: '#000000',
  gray: '#64748b',
  grey: '#64748b',
};

function extractColorFromPrompt(prompt: string): string | null {
  const hex = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/.exec(prompt);
  if (hex) return hex[0];
  const lower = prompt.toLowerCase();
  for (const [name, value] of Object.entries(COLOR_MAP)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) {
      return value;
    }
  }
  return null;
}

function extractQuotedOrAfter(prompt: string, keywords: string[]): string | null {
  const quoted = /["']([^"']+)["']/.exec(prompt);
  if (quoted) return quoted[1];
  for (const kw of keywords) {
    const match = new RegExp(`\\b${kw}\\s+(?:saying|with\\s+text|called|named)?\\s*(.+)$`, 'i').exec(prompt);
    if (match && match[1]) {
      return match[1].trim().replace(/[.!?]+$/, '');
    }
  }
  return null;
}

function createLocalPlannerAdapter(config: AdapterConfig): LLMAdapter {
  const model = config.model || DEFAULT_MODELS.local;

  return {
    provider: 'local',
    model,
    async generate(messages) {
      const userMsg = [...messages].reverse().find((m) => m.role === 'user');
      const prompt = userMsg?.content ?? '';
      const lower = prompt.toLowerCase();

      // Extract activeSceneId, currentFrame, selectedLayerIds, size from context system prompt
      const sysContext = messages.find((m) => m.role === 'system' && m.content.includes('Active Scene ID:'));
      const ctxText = sysContext?.content ?? '';
      const sceneMatch = /Active Scene ID:\s*([^\s\n]+)/.exec(ctxText);
      const frameMatch = /Current Frame:\s*(\d+)/.exec(ctxText);
      const sizeMatch = /size=(\d+)x(\d+)/.exec(ctxText);
      const selectedMatch = /Selected Layer IDs:\s*([^\n]+)/.exec(ctxText);

      const sceneId = sceneMatch?.[1] ?? 's1';
      const currentFrame = Number(frameMatch?.[1] ?? 0);
      const canvasW = Number(sizeMatch?.[1] ?? 1920);
      const canvasH = Number(sizeMatch?.[2] ?? 1080);
      const selectedRaw = selectedMatch?.[1]?.trim() ?? 'none';
      const selectedIds =
        selectedRaw === 'none' ? [] : selectedRaw.split(',').map((s) => s.trim()).filter(Boolean);

      // Check tool results already received in this turn
      const toolResults = messages.filter((m) => m.role === 'tool');
      const hasSceneRead = toolResults.some((m) => m.toolName === 'get_scene');
      const hasRenderedPreview = toolResults.some((m) => m.toolName === 'render_preview');
      const hasMutated = toolResults.some(
        (m) =>
          m.toolName &&
          !['get_scene', 'get_project_summary', 'search_assets', 'render_preview'].includes(m.toolName),
      );

      // Step 1: Read the scene first (as instructed by starter system prompt)
      if (!hasSceneRead) {
        return {
          text: '',
          toolCalls: [{ id: `local_read_${Date.now()}`, name: 'get_scene', args: { sceneId } }],
        };
      }

      // If we already mutated and haven't checked render_preview, run 1 preview check
      if (hasMutated && !hasRenderedPreview) {
        return {
          text: '',
          toolCalls: [
            {
              id: `local_preview_${Date.now()}`,
              name: 'render_preview',
              args: { sceneId, frame: currentFrame },
            },
          ],
        };
      }

      // If we already mutated AND previewed, write final summary
      if (hasMutated && hasRenderedPreview) {
        const applied = toolResults
          .filter(
            (m) =>
              m.toolName &&
              !['get_scene', 'get_project_summary', 'search_assets', 'render_preview'].includes(m.toolName),
          )
          .map((m) => {
            const parsed = safeJsonParse(m.content);
            return typeof parsed.summary === 'string' ? parsed.summary : m.toolName;
          });
        return {
          text: `Done! ${applied.join('; ')}. Checked the rendered preview at frame ${currentFrame}.`,
          toolCalls: [],
        };
      }

      // Parse scene layers from get_scene tool response
      const sceneTool = [...toolResults].reverse().find((m) => m.toolName === 'get_scene');
      const sceneData = sceneTool ? (safeJsonParse(sceneTool.content) as { layers?: Array<Record<string, unknown>> }) : {};
      const layers = Array.isArray(sceneData.layers) ? sceneData.layers : [];

      const findTargetLayer = (): Record<string, unknown> | undefined => {
        if (selectedIds.length > 0) {
          const bySelection = layers.find((l) => l.id === selectedIds[0]);
          if (bySelection) return bySelection;
        }
        if (/\b(title|headline|heading|text)\b/.test(lower)) {
          return (
            layers.find(
              (l) =>
                l.type === 'text' &&
                (String(l.name ?? '').toLowerCase().includes('title') ||
                  String(l.id ?? '').toLowerCase().includes('title')),
            ) ?? layers.find((l) => l.type === 'text')
          );
        }
        if (/\b(shape|box|rect|rectangle|circle|card|badge)\b/.test(lower)) {
          return layers.find((l) => l.type === 'shape');
        }
        return layers[0];
      };

      const plannedCalls: ToolCallInput[] = [];
      let callCounter = 1;
      const nextId = () => `local_cmd_${Date.now()}_${callCounter++}`;

      const safeMarginX = Math.round(canvasW * 0.06);
      const safeMarginY = Math.round(canvasH * 0.06);

      // 1. Add new scene
      if (/\b(add|create|new)\s+scene\b/.test(lower)) {
        const name = extractQuotedOrAfter(prompt, ['scene']) ?? 'New Scene';
        plannedCalls.push({
          id: nextId(),
          name: 'add_scene',
          args: { name, duration: 150, after: sceneId },
        });
      }
      // 2. Create full hero/poster/layout composition
      else if (/\b(create|make|build|design)\b.*\b(layout|banner|hero|poster|card|intro)\b/.test(lower)) {
        const bgColor = extractColorFromPrompt(prompt) ?? '#1e293b';
        const titleText = extractQuotedOrAfter(prompt, ['title', 'heading', 'banner', 'poster']) ?? 'AI Design Studio';
        const cardW = Math.round(canvasW * 0.72);
        const cardH = Math.round(canvasH * 0.48);
        const cardX = Math.round((canvasW - cardW) / 2);
        const cardY = Math.round((canvasH - cardH) / 2);

        plannedCalls.push({
          id: nextId(),
          name: 'add_layer',
          args: {
            sceneId,
            type: 'shape',
            props: {
              id: `card_${Date.now().toString(36)}`,
              name: 'Hero Card',
              shape: 'rect',
              x: cardX,
              y: cardY,
              width: cardW,
              height: cardH,
              style: { fill: bgColor, stroke: '#38bdf8', strokeWidth: 3, cornerRadius: 28 },
            },
          },
        });
        const titleId = `title_${Date.now().toString(36)}`;
        plannedCalls.push({
          id: nextId(),
          name: 'add_layer',
          args: {
            sceneId,
            type: 'text',
            props: {
              id: titleId,
              name: 'Headline',
              text: titleText,
              x: cardX + 60,
              y: Math.round(canvasH * 0.42),
              width: cardW - 120,
              style: { font: 'Inter', size: Math.round(canvasH * 0.075), color: '#ffffff', weight: 'bold', align: 'center' },
            },
          },
        });
        plannedCalls.push({
          id: nextId(),
          name: 'apply_preset',
          args: { layerId: titleId, preset: 'slide', options: { direction: 'up', durationFrames: 24 } },
        });
      }
      // 3. Add individual text or shape
      else if (/\b(add|create|insert)\b.*\b(text|title|heading|subtitle|label)\b/.test(lower)) {
        const textVal =
          extractQuotedOrAfter(prompt, ['text', 'title', 'heading', 'subtitle', 'label']) ?? 'New Heading';
        const color = extractColorFromPrompt(prompt) ?? '#ffffff';
        const isSubtitle = lower.includes('subtitle');
        plannedCalls.push({
          id: nextId(),
          name: 'add_layer',
          args: {
            sceneId,
            type: 'text',
            props: {
              name: isSubtitle ? 'Subtitle' : 'Title',
              text: textVal,
              x: safeMarginX,
              y: isSubtitle ? Math.round(canvasH * 0.56) : safeMarginY + 80,
              width: canvasW - safeMarginX * 2,
              style: {
                font: 'Inter',
                size: isSubtitle ? 40 : 84,
                color,
                weight: isSubtitle ? 'normal' : 'bold',
                align: 'center',
              },
            },
          },
        });
      } else if (/\b(add|create|draw)\b.*\b(rect|rectangle|box|square|circle|star|shape|polygon)\b/.test(lower)) {
        const shape = lower.includes('circle')
          ? 'circle'
          : lower.includes('star')
            ? 'star'
            : lower.includes('polygon')
              ? 'polygon'
              : 'rect';
        const fill = extractColorFromPrompt(prompt) ?? '#3b82f6';
        plannedCalls.push({
          id: nextId(),
          name: 'add_layer',
          args: {
            sceneId,
            type: 'shape',
            props: {
              name: `${shape[0].toUpperCase()}${shape.slice(1)}`,
              shape,
              x: Math.round(canvasW / 2 - 140),
              y: Math.round(canvasH / 2 - 140),
              width: 280,
              height: shape === 'rect' && !lower.includes('square') ? 180 : 280,
              style: { fill, cornerRadius: shape === 'rect' ? 20 : 0 },
            },
          },
        });
      } else {
        // Edit existing layer
        const target = findTargetLayer();
        if (!target) {
          return {
            text: 'There are no layers in this scene yet. Try asking me to add a title, shape, or hero layout!',
            toolCalls: [],
          };
        }
        const targetId = String(target.id);

        if (/\b(delete|remove)\b/.test(lower)) {
          plannedCalls.push({
            id: nextId(),
            name: 'delete_layer',
            args: { layerId: targetId },
          });
        } else if (/\b(clear|remove)\s+(?:all\s+)?(keyframes|animation)\b/.test(lower)) {
          plannedCalls.push({
            id: nextId(),
            name: 'clear_keyframes',
            args: { layerId: targetId },
          });
        } else if (/\bsplit\b/.test(lower)) {
          plannedCalls.push({
            id: nextId(),
            name: 'split_clip',
            args: { layerId: targetId, frame: Math.max(1, currentFrame) },
          });
        } else {
          const updateProps: Record<string, unknown> = {};
          const stylePatch: Record<string, unknown> = {};

          if (/\b(bigger|larger|increase\s+size|grow)\b/.test(lower)) {
            if (target.type === 'text') {
              const curSize = Number((target.style as Record<string, unknown> | undefined)?.size ?? 64);
              stylePatch.size = Math.min(260, Math.round(curSize * 1.35));
            } else {
              const curScale = Number(target.scale ?? 1);
              updateProps.scale = Number((curScale * 1.25).toFixed(2));
            }
          }
          if (/\b(smaller|shrink|reduce\s+size)\b/.test(lower)) {
            if (target.type === 'text') {
              const curSize = Number((target.style as Record<string, unknown> | undefined)?.size ?? 64);
              stylePatch.size = Math.max(16, Math.round(curSize * 0.75));
            } else {
              const curScale = Number(target.scale ?? 1);
              updateProps.scale = Number(Math.max(0.2, curScale * 0.8).toFixed(2));
            }
          }

          const color = extractColorFromPrompt(prompt);
          if (color) {
            if (target.type === 'text') stylePatch.color = color;
            if (target.type === 'shape') stylePatch.fill = color;
          }

          const rotateMatch = /rotate\s*(?:by|to)?\s*(-?\d+)/i.exec(prompt);
          if (rotateMatch) {
            updateProps.rotation = Number(rotateMatch[1]);
          }

          const opacityMatch = /opacity\s*(?:to)?\s*(0?\.\d+|1|0|\d+%)/i.exec(prompt);
          if (opacityMatch) {
            const raw = opacityMatch[1];
            updateProps.opacity = raw.endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw);
          }

          if (/\b(center|centre|centered|centred)\b/.test(lower)) {
            if (target.type === 'text') {
              stylePatch.align = 'center';
            }
          }

          if (Object.keys(stylePatch).length > 0) {
            updateProps.style = stylePatch;
          }
          if (Object.keys(updateProps).length > 0) {
            plannedCalls.push({
              id: nextId(),
              name: 'update_layer',
              args: { layerId: targetId, props: updateProps },
            });
          }

          if (/\b(center|centre|centered|centred)\b/.test(lower)) {
            plannedCalls.push({
              id: nextId(),
              name: 'align_layers',
              args: { sceneId, layerIds: [targetId], alignment: 'center', toCanvas: true },
            });
            plannedCalls.push({
              id: nextId(),
              name: 'align_layers',
              args: { sceneId, layerIds: [targetId], alignment: 'middle', toCanvas: true },
            });
          } else if (/\balign\b/.test(lower)) {
            for (const dir of ['left', 'right', 'top', 'bottom'] as const) {
              if (new RegExp(`\\b${dir}\\b`).test(lower)) {
                plannedCalls.push({
                  id: nextId(),
                  name: 'align_layers',
                  args: { sceneId, layerIds: [targetId], alignment: dir, toCanvas: true },
                });
              }
            }
          }

          for (const preset of ['fade', 'slide', 'pop', 'typewriter'] as const) {
            if (lower.includes(preset)) {
              plannedCalls.push({
                id: nextId(),
                name: 'apply_preset',
                args: {
                  layerId: targetId,
                  preset,
                  options: { startFrame: currentFrame, durationFrames: 24 },
                },
              });
            }
          }
          if (/\banimate\b/.test(lower) && !/(fade|slide|pop|typewriter)/.test(lower)) {
            plannedCalls.push({
              id: nextId(),
              name: 'apply_preset',
              args: {
                layerId: targetId,
                preset: 'slide',
                options: { direction: 'up', startFrame: currentFrame, durationFrames: 24 },
              },
            });
          }
        }
      }

      if (plannedCalls.length === 0) {
        return {
          text: `I inspected scene "${sceneId}" (${layers.length} layer(s)). Try commands like "Make the title bigger and centred", "Add a blue rectangle", "Apply pop animation", or "Create a hero layout".`,
          toolCalls: [],
        };
      }

      return {
        text: '',
        toolCalls: plannedCalls,
      };
    },
  };
}

export function createLLMAdapter(config: AdapterConfig): LLMAdapter {
  switch (config.provider) {
    case 'gemini':
      return createGeminiAdapter(config);
    case 'openai':
      return createOpenAIAdapter(config, false);
    case 'ollama':
      return createOpenAIAdapter(config, true);
    case 'anthropic':
      return createAnthropicAdapter(config);
    case 'local':
    default:
      return createLocalPlannerAdapter(config);
  }
}

export function getToolSchemas(): StudioToolDefinition[] {
  return STUDIO_TOOLS;
}

export type { Project };
