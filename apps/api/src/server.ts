import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import {
  createLLMAdapter,
  DEFAULT_MODELS,
  runAgentTurn,
  STUDIO_TOOLS,
  type AdapterMessage,
  type LLMProvider,
} from '@studio/ai';
import { createEmptyProject, ProjectSchema, STUDIO_TEMPLATES, upgradeProject, type Project } from '@studio/core';
import Fastify, { type FastifyInstance } from 'fastify';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

export interface ServerOptions {
  dataDir?: string;
  uploadsDir?: string;
  logger?: boolean;
}

const ALLOWED_UPLOAD_MIME_PREFIXES = ['image/', 'video/', 'audio/'];
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const ChatRequestSchema = z.object({
  project: ProjectSchema,
  activeSceneId: z.string().min(1),
  selectedLayerIds: z.array(z.string()).default([]),
  currentFrame: z.number().int().min(0).default(0),
  userMessage: z.string().min(1).max(4000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      }),
    )
    .default([]),
  provider: z.enum(['local', 'gemini', 'openai', 'anthropic', 'ollama']).default('local'),
  model: z.string().optional(),
});

const LlmStepRequestSchema = z.object({
  provider: z.enum(['local', 'gemini', 'openai', 'anthropic', 'ollama']).default('local'),
  model: z.string().optional(),
  messages: z.array(
    z.object({
      role: z.enum(['system', 'user', 'assistant', 'tool']),
      content: z.string(),
      toolCalls: z
        .array(
          z.object({
            id: z.string(),
            name: z.string(),
            args: z.record(z.unknown()),
          }),
        )
        .optional(),
      toolCallId: z.string().optional(),
      toolName: z.string().optional(),
      imageDataUrl: z.string().optional(),
    }),
  ),
});

function resolveProviderConfig(provider: LLMProvider, model?: string) {
  switch (provider) {
    case 'gemini':
      return {
        provider,
        model: model || DEFAULT_MODELS.gemini,
        apiKey: process.env.GEMINI_API_KEY || '',
      };
    case 'openai':
      return {
        provider,
        model: model || DEFAULT_MODELS.openai,
        apiKey: process.env.OPENAI_API_KEY || '',
      };
    case 'anthropic':
      return {
        provider,
        model: model || DEFAULT_MODELS.anthropic,
        apiKey: process.env.ANTHROPIC_API_KEY || '',
      };
    case 'ollama':
      return {
        provider,
        model: model || DEFAULT_MODELS.ollama,
        baseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
      };
    case 'local':
    default:
      return {
        provider: 'local' as const,
        model: model || DEFAULT_MODELS.local,
      };
  }
}

export async function buildServer(options: ServerOptions = {}): Promise<FastifyInstance> {
  const dataDir = options.dataDir ?? path.resolve(process.cwd(), 'data/projects');
  const uploadsDir = options.uploadsDir ?? path.resolve(process.cwd(), 'uploads');

  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(uploadsDir, { recursive: true });

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 10 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: true,
  });

  await app.register(multipart, {
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: 1,
    },
  });

  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/uploads/',
    decorateReply: false,
  });

  app.get('/api/health', async () => {
    return {
      ok: true,
      providers: {
        local: { configured: true, defaultModel: DEFAULT_MODELS.local },
        gemini: { configured: Boolean(process.env.GEMINI_API_KEY), defaultModel: DEFAULT_MODELS.gemini },
        openai: { configured: Boolean(process.env.OPENAI_API_KEY), defaultModel: DEFAULT_MODELS.openai },
        anthropic: {
          configured: Boolean(process.env.ANTHROPIC_API_KEY),
          defaultModel: DEFAULT_MODELS.anthropic,
        },
        ollama: {
          configured: true,
          baseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
          defaultModel: DEFAULT_MODELS.ollama,
        },
      },
    };
  });

  app.get('/api/templates', async () => {
    return {
      templates: STUDIO_TEMPLATES.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        size: t.project.size,
        fps: t.project.fps,
      })),
    };
  });

  // List projects
  app.get('/api/projects', async () => {
    const files = await fs.readdir(dataDir);
    const items: Array<{ id: string; name: string; updatedAt: string; scenes: number }> = [];
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const fullPath = path.join(dataDir, file);
      try {
        const stat = await fs.stat(fullPath);
        const raw = JSON.parse(await fs.readFile(fullPath, 'utf8')) as Project;
        items.push({
          id: raw.id,
          name: raw.name,
          updatedAt: stat.mtime.toISOString(),
          scenes: Array.isArray(raw.scenes) ? raw.scenes.length : 1,
        });
      } catch {
        // skip malformed file
      }
    }
    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { projects: items };
  });

  // Get single project
  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const safeId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const filePath = path.join(dataDir, `${safeId}.json`);
    try {
      const raw = JSON.parse(await fs.readFile(filePath, 'utf8'));
      const project = upgradeProject(raw);
      return { project };
    } catch {
      return reply.code(404).send({ error: `Project not found: ${safeId}` });
    }
  });

  // Create or save project
  app.post('/api/projects', async (req, reply) => {
    const body = (req.body ?? {}) as { project?: unknown; name?: string };
    const project = body.project
      ? upgradeProject(body.project)
      : createEmptyProject(typeof body.name === 'string' && body.name ? body.name : 'Untitled Project');
    const safeId = project.id.replace(/[^a-zA-Z0-9_-]/g, '');
    project.id = safeId;
    await fs.writeFile(path.join(dataDir, `${safeId}.json`), JSON.stringify(project, null, 2), 'utf8');
    return reply.code(201).send({ project });
  });

  app.put<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const safeId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const parsed = ProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid project payload', details: parsed.error.issues });
    }
    const project = { ...parsed.data, id: safeId };
    await fs.writeFile(path.join(dataDir, `${safeId}.json`), JSON.stringify(project, null, 2), 'utf8');
    return { project };
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const safeId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const filePath = path.join(dataDir, `${safeId}.json`);
    try {
      await fs.unlink(filePath);
      return { ok: true };
    } catch {
      return reply.code(404).send({ error: `Project not found: ${safeId}` });
    }
  });

  // Media upload with type + size validation
  app.post('/api/uploads', async (req, reply) => {
    const file = await req.file();
    if (!file) {
      return reply.code(400).send({ error: 'No file uploaded' });
    }
    const mime = file.mimetype || '';
    if (!ALLOWED_UPLOAD_MIME_PREFIXES.some((p) => mime.startsWith(p))) {
      return reply.code(400).send({ error: `Unsupported media type: ${mime}` });
    }

    const buffer = await file.toBuffer();
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      return reply.code(400).send({ error: 'File exceeds 25MB limit' });
    }

    const ext = path.extname(file.filename || '').replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const id = `asset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const storedName = `${id}${ext}`;
    await fs.writeFile(path.join(uploadsDir, storedName), buffer);

    const assetType = mime.startsWith('video/')
      ? 'video'
      : mime.startsWith('audio/')
        ? 'audio'
        : 'image';

    return reply.code(201).send({
      asset: {
        id,
        type: assetType,
        name: file.filename || storedName,
        url: `/uploads/${storedName}`,
        mimeType: mime,
      },
    });
  });

  // Single-turn LLM step proxy (keeps API keys on server while browser executes tools & render_preview)
  app.post('/api/llm/generate', async (req, reply) => {
    const parsed = LlmStepRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid LLM request', details: parsed.error.issues });
    }

    try {
      const adapterConfig = resolveProviderConfig(parsed.data.provider, parsed.data.model);
      const adapter = createLLMAdapter(adapterConfig);
      const response = await adapter.generate(parsed.data.messages as AdapterMessage[], STUDIO_TOOLS);
      return { ok: true, response, provider: adapter.provider, model: adapter.model };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : 'LLM provider request failed',
      });
    }
  });

  // Full server-side agent turn endpoint
  app.post('/api/chat', async (req, reply) => {
    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid chat request', details: parsed.error.issues });
    }

    try {
      const adapterConfig = resolveProviderConfig(parsed.data.provider, parsed.data.model);
      const adapter = createLLMAdapter(adapterConfig);
      const result = await runAgentTurn({
        adapter,
        project: parsed.data.project,
        activeSceneId: parsed.data.activeSceneId,
        selectedLayerIds: parsed.data.selectedLayerIds,
        currentFrame: parsed.data.currentFrame,
        userMessage: parsed.data.userMessage,
        history: parsed.data.history,
      });
      return { ok: true, ...result };
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : 'Chat execution failed',
      });
    }
  });

  return app;
}
