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
import {
  createEmptyProject,
  ProjectSchema,
  STUDIO_TEMPLATES,
  UnsupportedProjectVersionError,
  upgradeProject,
  type Project,
} from '@studio/core';
import Fastify, { type FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError, z } from 'zod';

export interface ServerOptions {
  dataDir?: string;
  uploadsDir?: string;
  logger?: boolean;
  allowedOrigins?: string[] | true;
  checkOllamaHealth?: boolean;
}

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

interface DetectedMedia {
  assetType: 'image' | 'video' | 'audio';
  mimeType: string;
  ext: string;
}

export function detectMediaFormat(buf: Buffer): DetectedMedia | null {
  if (buf.length < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { assetType: 'image', mimeType: 'image/png', ext: '.png' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { assetType: 'image', mimeType: 'image/jpeg', ext: '.jpg' };
  }

  // GIF: GIF87a / GIF89a
  if (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a') {
    return { assetType: 'image', mimeType: 'image/gif', ext: '.gif' };
  }

  // WEBP: RIFF....WEBP
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { assetType: 'image', mimeType: 'image/webp', ext: '.webp' };
  }

  // SVG (UTF-8 text with <svg tag, disallowing <script)
  const headText = buf.subarray(0, Math.min(buf.length, 4096)).toString('utf8').trimStart();
  if ((headText.startsWith('<svg') || headText.startsWith('<?xml')) && /<svg[\s>]/i.test(headText)) {
    const fullText = buf.toString('utf8');
    if (/<script[\s>]/i.test(fullText) || /\bon\w+\s*=/i.test(fullText)) {
      return null;
    }
    return { assetType: 'image', mimeType: 'image/svg+xml', ext: '.svg' };
  }

  // MP4 / MOV: ....ftyp
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { assetType: 'video', mimeType: 'video/mp4', ext: '.mp4' };
  }

  // WebM / Matroska: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { assetType: 'video', mimeType: 'video/webm', ext: '.webm' };
  }

  // WAV: RIFF....WAVE
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') {
    return { assetType: 'audio', mimeType: 'audio/wav', ext: '.wav' };
  }

  // MP3: ID3 or frame sync FF FB / FF F3 / FF F2
  if (buf.subarray(0, 3).toString('ascii') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return { assetType: 'audio', mimeType: 'audio/mpeg', ext: '.mp3' };
  }

  // OGG: OggS
  if (buf.subarray(0, 4).toString('ascii') === 'OggS') {
    return { assetType: 'audio', mimeType: 'audio/ogg', ext: '.ogg' };
  }

  return null;
}

async function writeFileAtomic(filePath: string, content: string | Buffer): Promise<void> {
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, content);
  await fs.rename(tmpPath, filePath);
}

function resolveSafeProjectId(rawId: string): string {
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) {
    throw new Error('Invalid project ID');
  }
  return safeId;
}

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

async function isOllamaReachable(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/tags`, {
      signal: AbortSignal.timeout(350),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function buildServer(options: ServerOptions = {}): Promise<FastifyInstance> {
  const dataDir = options.dataDir ?? process.env.STUDIO_DATA_DIR ?? path.resolve(__dirname, '../data/projects');
  const uploadsDir =
    options.uploadsDir ?? process.env.STUDIO_UPLOADS_DIR ?? path.resolve(__dirname, '../uploads');

  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(uploadsDir, { recursive: true });

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 10 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: options.allowedOrigins ?? ['http://localhost:5173', 'http://127.0.0.1:5173'],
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
    const ollamaUrl = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
    const ollamaReady = options.checkOllamaHealth ? await isOllamaReachable(ollamaUrl) : Boolean(process.env.OLLAMA_BASE_URL);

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
          configured: ollamaReady,
          baseUrl: ollamaUrl,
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
    const items: Array<{ id: string; name: string; revision: number; updatedAt: string; scenes: number }> = [];
    const invalidFiles: string[] = [];

    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const fullPath = path.join(dataDir, file);
      try {
        const stat = await fs.stat(fullPath);
        const raw = JSON.parse(await fs.readFile(fullPath, 'utf8'));
        const project = upgradeProject(raw);
        items.push({
          id: project.id,
          name: project.name,
          revision: project.revision,
          updatedAt: stat.mtime.toISOString(),
          scenes: project.scenes.length,
        });
      } catch {
        invalidFiles.push(file);
      }
    }
    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { projects: items, invalidFiles };
  });

  // Get single project
  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    let safeId: string;
    try {
      safeId = resolveSafeProjectId(req.params.id);
    } catch {
      return reply.code(400).send({ code: 'INVALID_PROJECT_ID', error: 'Invalid project ID', requestId: req.id });
    }
    const filePath = path.join(dataDir, `${safeId}.json`);
    let rawText: string;
    try {
      rawText = await fs.readFile(filePath, 'utf8');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        return reply.code(404).send({
          code: 'PROJECT_NOT_FOUND',
          error: `Project not found: ${safeId}`,
          requestId: req.id,
        });
      }
      return reply.code(500).send({
        code: 'STORAGE_READ_ERROR',
        error: 'Failed to read project from storage',
        requestId: req.id,
      });
    }

    try {
      const project = upgradeProject(JSON.parse(rawText));
      return { project };
    } catch (err) {
      if (err instanceof UnsupportedProjectVersionError) {
        return reply.code(422).send({
          code: 'UNSUPPORTED_VERSION',
          error: err.message,
          requestId: req.id,
        });
      }
      return reply.code(422).send({
        code: 'CORRUPT_PROJECT',
        error: err instanceof Error ? err.message : 'Malformed project file',
        requestId: req.id,
      });
    }
  });

  // Create new project (rejects duplicate IDs with 409)
  app.post('/api/projects', async (req, reply) => {
    const body = (req.body ?? {}) as { project?: unknown; name?: string };
    let project: Project;

    if (body.project !== undefined) {
      try {
        project = upgradeProject(body.project);
      } catch (err) {
        if (err instanceof UnsupportedProjectVersionError) {
          return reply.code(422).send({
            code: 'UNSUPPORTED_VERSION',
            error: err.message,
            requestId: req.id,
          });
        }
        return reply.code(400).send({
          code: 'INVALID_PROJECT',
          error: err instanceof ZodError ? 'Invalid project payload' : err instanceof Error ? err.message : 'Invalid project',
          details: err instanceof ZodError ? err.issues : undefined,
          requestId: req.id,
        });
      }
    } else {
      project = createEmptyProject(typeof body.name === 'string' && body.name ? body.name : 'Untitled Project');
    }

    let safeId: string;
    try {
      safeId = resolveSafeProjectId(project.id);
    } catch {
      return reply.code(400).send({ code: 'INVALID_PROJECT_ID', error: 'Invalid project ID', requestId: req.id });
    }
    project.id = safeId;

    const filePath = path.join(dataDir, `${safeId}.json`);
    try {
      await fs.access(filePath);
      return reply.code(409).send({
        code: 'PROJECT_EXISTS',
        error: `Project "${safeId}" already exists. Use PUT /api/projects/${safeId} to update.`,
        requestId: req.id,
      });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        return reply.code(500).send({ code: 'STORAGE_ERROR', error: 'Could not verify project storage', requestId: req.id });
      }
    }

    await writeFileAtomic(filePath, JSON.stringify(project, null, 2));
    return reply.code(201).send({ project });
  });

  // Update existing project with optimistic concurrency revision check
  app.put<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    let safeId: string;
    try {
      safeId = resolveSafeProjectId(req.params.id);
    } catch {
      return reply.code(400).send({ code: 'INVALID_PROJECT_ID', error: 'Invalid project ID', requestId: req.id });
    }

    const rawBody = req.body as Record<string, unknown> | undefined;
    const hasWrapper = rawBody && typeof rawBody === 'object' && 'project' in rawBody;
    const candidate = hasWrapper ? rawBody.project : rawBody;
    const headerRev = req.headers['x-expected-revision'];
    const expectedRevision =
      typeof rawBody?.expectedRevision === 'number'
        ? rawBody.expectedRevision
        : typeof headerRev === 'string' && headerRev.trim() !== ''
          ? Number(headerRev)
          : undefined;

    const parsed = ProjectSchema.safeParse(candidate);
    if (!parsed.success) {
      return reply.code(400).send({
        code: 'INVALID_PROJECT',
        error: 'Invalid project payload',
        details: parsed.error.issues,
        requestId: req.id,
      });
    }

    const filePath = path.join(dataDir, `${safeId}.json`);
    let existingRevision = 0;
    try {
      const existingRaw = JSON.parse(await fs.readFile(filePath, 'utf8')) as { revision?: unknown };
      existingRevision = typeof existingRaw.revision === 'number' ? existingRaw.revision : 1;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        return reply.code(500).send({
          code: 'STORAGE_READ_ERROR',
          error: 'Could not read existing project revision',
          requestId: req.id,
        });
      }
    }

    if (expectedRevision !== undefined && existingRevision > 0 && expectedRevision !== existingRevision) {
      return reply.code(409).send({
        code: 'REVISION_CONFLICT',
        error: `Stale project revision: expected ${expectedRevision}, server has ${existingRevision}`,
        expectedRevision,
        actualRevision: existingRevision,
        requestId: req.id,
      });
    }

    const nextRevision = Math.max(parsed.data.revision, existingRevision + 1);
    const project: Project = { ...parsed.data, id: safeId, revision: nextRevision };
    await writeFileAtomic(filePath, JSON.stringify(project, null, 2));
    return { project };
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    let safeId: string;
    try {
      safeId = resolveSafeProjectId(req.params.id);
    } catch {
      return reply.code(400).send({ code: 'INVALID_PROJECT_ID', error: 'Invalid project ID', requestId: req.id });
    }
    const filePath = path.join(dataDir, `${safeId}.json`);
    try {
      await fs.unlink(filePath);
      return { ok: true };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return reply.code(404).send({
          code: 'PROJECT_NOT_FOUND',
          error: `Project not found: ${safeId}`,
          requestId: req.id,
        });
      }
      return reply.code(500).send({ code: 'STORAGE_DELETE_ERROR', error: 'Failed to delete project', requestId: req.id });
    }
  });

  // Media upload with magic-byte content validation and safe generated extensions
  app.post('/api/uploads', async (req, reply) => {
    const file = await req.file();
    if (!file) {
      return reply.code(400).send({ code: 'MISSING_FILE', error: 'No file uploaded', requestId: req.id });
    }

    const buffer = await file.toBuffer();
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      return reply.code(413).send({ code: 'FILE_TOO_LARGE', error: 'File exceeds 25MB limit', requestId: req.id });
    }

    const detected = detectMediaFormat(buffer);
    if (!detected) {
      return reply.code(415).send({
        code: 'UNSUPPORTED_MEDIA_TYPE',
        error: `File content does not match a supported image, video, or audio format.`,
        requestId: req.id,
      });
    }

    const id = `asset_${crypto.randomBytes(6).toString('hex')}`;
    const storedName = `${id}${detected.ext}`;
    await writeFileAtomic(path.join(uploadsDir, storedName), buffer);

    return reply.code(201).send({
      asset: {
        id,
        type: detected.assetType,
        name: file.filename || storedName,
        url: `/uploads/${storedName}`,
        mimeType: detected.mimeType,
      },
    });
  });

  // Single-turn LLM step proxy
  app.post('/api/llm/generate', async (req, reply) => {
    const parsed = LlmStepRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        code: 'INVALID_LLM_REQUEST',
        error: 'Invalid LLM request',
        details: parsed.error.issues,
        requestId: req.id,
      });
    }

    try {
      const adapterConfig = resolveProviderConfig(parsed.data.provider, parsed.data.model);
      const adapter = createLLMAdapter(adapterConfig);
      const response = await adapter.generate(parsed.data.messages as AdapterMessage[], STUDIO_TOOLS);
      return { ok: true, response, provider: adapter.provider, model: adapter.model };
    } catch (err) {
      req.log.error({ err, requestId: req.id }, 'LLM proxy failure');
      return reply.code(502).send({
        code: 'LLM_UPSTREAM_ERROR',
        error: err instanceof Error ? err.message : 'LLM provider request failed',
        requestId: req.id,
      });
    }
  });

  // Full server-side agent turn endpoint
  app.post('/api/chat', async (req, reply) => {
    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        code: 'INVALID_CHAT_REQUEST',
        error: 'Invalid chat request',
        details: parsed.error.issues,
        requestId: req.id,
      });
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
      req.log.error({ err, requestId: req.id }, 'Chat execution failure');
      return reply.code(502).send({
        code: 'CHAT_UPSTREAM_ERROR',
        error: err instanceof Error ? err.message : 'Chat execution failed',
        requestId: req.id,
      });
    }
  });

  return app;
}
