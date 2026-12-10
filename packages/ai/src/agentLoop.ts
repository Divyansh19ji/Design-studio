import type { Command, Project } from '@studio/core';
import type { Patch } from 'immer';
import { type AdapterMessage, type LLMAdapter } from './adapters.js';
import { buildChatContextPrompt, STARTER_SYSTEM_PROMPT } from './prompts.js';
import {
  executeStudioToolCall,
  STUDIO_TOOLS,
  type RenderPreviewHook,
  type ToolCallInput,
} from './tools.js';

export const MAX_PREVIEW_ROUNDS = 3;

export interface RunAgentTurnInput {
  adapter: LLMAdapter;
  project: Project;
  activeSceneId: string;
  selectedLayerIds: string[];
  currentFrame: number;
  userMessage: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  renderPreview?: RenderPreviewHook;
  maxRounds?: number;
  signal?: AbortSignal;
}

export interface ToolTraceEntry {
  round: number;
  call: ToolCallInput;
  ok: boolean;
  result: unknown;
  imageDataUrl?: string;
}

export interface RunAgentTurnResult {
  assistantMessage: string;
  project: Project;
  patches: Patch[];
  inversePatches: Patch[];
  commandsApplied: Command[];
  toolTrace: ToolTraceEntry[];
  previews: Array<{ sceneId: string; frame: number; imageDataUrl?: string }>;
}

export async function runAgentTurn(input: RunAgentTurnInput): Promise<RunAgentTurnResult> {
  const maxRounds = Math.min(6, Math.max(1, input.maxRounds ?? 4));
  let workingProject = input.project;
  const commandsApplied: Command[] = [];
  const forwardPatches: Patch[] = [];
  const inversePatchSteps: Patch[][] = [];
  const toolTrace: ToolTraceEntry[] = [];
  const previews: Array<{ sceneId: string; frame: number; imageDataUrl?: string }> = [];
  let previewCount = 0;

  const messages: AdapterMessage[] = [
    { role: 'system', content: STARTER_SYSTEM_PROMPT },
    {
      role: 'system',
      content: buildChatContextPrompt({
        project: input.project,
        activeSceneId: input.activeSceneId,
        selectedLayerIds: input.selectedLayerIds,
        currentFrame: input.currentFrame,
      }),
    },
    ...(input.history ?? []).slice(-8).map((h) => ({
      role: h.role,
      content: h.content,
    })),
    { role: 'user', content: input.userMessage },
  ];

  let finalText = '';

  for (let round = 0; round < maxRounds; round++) {
    if (input.signal?.aborted) {
      throw new Error('AI turn cancelled');
    }

    const response = await input.adapter.generate(messages, STUDIO_TOOLS, {
      signal: input.signal,
    });

    if (response.toolCalls.length === 0) {
      finalText = response.text || 'Updated the project.';
      break;
    }

    messages.push({
      role: 'assistant',
      content: response.text,
      toolCalls: response.toolCalls,
    });

    for (const tc of response.toolCalls) {
      if (input.signal?.aborted) {
        throw new Error('AI turn cancelled');
      }

      if (tc.name === 'render_preview') {
        previewCount++;
        if (previewCount > MAX_PREVIEW_ROUNDS) {
          const skipResult = {
            error: `Preview check limit (${MAX_PREVIEW_ROUNDS} rounds) reached. Summarize your changes for the user now.`,
          };
          toolTrace.push({ round, call: tc, ok: false, result: skipResult });
          messages.push({
            role: 'tool',
            toolCallId: tc.id,
            toolName: tc.name,
            content: JSON.stringify(skipResult),
          });
          continue;
        }
      }

      const execOut = await executeStudioToolCall(workingProject, tc, {
        renderPreview: input.renderPreview,
      });

      toolTrace.push({
        round,
        call: tc,
        ok: execOut.ok,
        result: execOut.result,
        imageDataUrl: execOut.imageDataUrl,
      });

      if (execOut.ok && execOut.nextProject && execOut.mutatingCommand) {
        workingProject = execOut.nextProject;
        commandsApplied.push(execOut.mutatingCommand);
        if (execOut.patches && execOut.inversePatches) {
          forwardPatches.push(...execOut.patches);
          inversePatchSteps.push(execOut.inversePatches);
        }
      }

      if (tc.name === 'render_preview' && execOut.ok) {
        previews.push({
          sceneId: String(tc.args.sceneId ?? input.activeSceneId),
          frame: Number(tc.args.frame ?? input.currentFrame),
          imageDataUrl: execOut.imageDataUrl,
        });
      }

      messages.push({
        role: 'tool',
        toolCallId: tc.id,
        toolName: tc.name,
        content: JSON.stringify(execOut.result),
        imageDataUrl: execOut.imageDataUrl,
      });
    }

    if (round === maxRounds - 1 && !finalText) {
      finalText =
        commandsApplied.length > 0
          ? `Applied ${commandsApplied.length} change(s) to the project.`
          : 'Completed inspection.';
    }
  }

  // Compose forward & inverse patches directly from the executed steps
  // so generated layer IDs are preserved with zero replay drift.
  const inversePatches = inversePatchSteps.reverse().flat();

  return {
    assistantMessage: finalText,
    project: workingProject,
    patches: forwardPatches,
    inversePatches,
    commandsApplied,
    toolTrace,
    previews,
  };
}
