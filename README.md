# AI Design Studio

A local graphic design, keyframe motion, and AI-assisted editing studio built from the **AI Design Studio Project Blueprint** (Phases 0–3 implemented; Phase 4 media/MP4 worker scaffolded).

## Feature Status & Scope

- **Graphic Design & Motion (Implemented):** Text, shapes (`rect`, `circle`, `ellipse`, `star`, `polygon`, `line`), images, nested groups, alignment, color/stroke/corner styling, frame-integer keyframes (`x`, `y`, `scale`, `rotation`, `opacity`, `width`, `height`, `reveal`), easing curves, presets (`fade`, `slide`, `pop`, `typewriter`), 5% safe-margin guides & audit, PNG/JPG/JSON export, and starter templates.
- **AI Chat & Tools (Implemented):** Unified adapter (`local` planner without API keys, plus Gemini, OpenAI, Anthropic, and Ollama), Zod-validated tool calls, offscreen staged preview rendering (`render_preview`), abort/timeout support, revision conflict protection, and single-undo-step patch history.
- **Video / Audio / MP4 Worker (Phase 4 Scaffold):** `@studio/render` plans frame chunks and builds FFmpeg arguments; live video/audio playback and background MP4 rendering are not yet implemented.
- **Deployment Boundary:** Intended for **local single-user use** (`HOST=127.0.0.1`). Multi-user authentication, project ownership, and per-user rate/spend limits are required before shared hosting.

## Workspace Structure

- `packages/core` — Zod project schema (`version: 1`, `revision`, structural invariants, strict `upgradeProject`), command engine with Immer patches, undo/redo history, keyframe interpolator + easings, presets, audio/timecode helpers, world-transform layout audit, and starter templates (`instantiateTemplate`).
- `packages/ai` — Studio tool definitions & Zod schemas, starter system prompt, compact context builder, unified LLM adapters with timeouts/abort signals, and transactional `runAgentTurn`.
- `apps/api` — Fastify server with atomic project persistence (`data/projects/`), optimistic revision checks (`409 Conflict`), magic-byte validated media uploads (`/uploads/`), starter templates (`/api/templates`), and server-side LLM proxy (`/api/llm/generate`, `/api/chat`).
- `apps/web` — React 19 + Vite + Tailwind CSS + Radix UI + Konva (`react-konva`) + Zustand editor with Top Bar, Create/Layers/Templates panel, Canvas, Properties/AI Chat panel, Timeline with keyframe-aware clip shifting, shortcuts modal, and per-project IndexedDB autosave.
- `apps/render` — Phase 4 render chunk planner (`buildRenderPlan`) and FFmpeg encoding argument builder (`buildFfmpegEncodeArgs`).

## Getting Started (Node.js >= 20)

1. Optional: copy `.env.example` to `.env` and add API keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `OLLAMA_BASE_URL`). The built-in **Local Planner** mode works without any API keys.
2. Install and start both the API server and web editor:
   ```bash
   npm install
   npm run dev
   ```
   - Web Editor: `http://localhost:5173`
   - API Server: `http://127.0.0.1:4000`

## Scripts

- `npm run dev` — Run `apps/api` and `apps/web` concurrently
- `npm run build` — Build all workspaces (`core`, `ai`, `api`, `render`, `web`)
- `npm run typecheck` — TypeScript `--noEmit` check across all 5 workspaces
- `npm test` — Run all Vitest suites across packages and apps
