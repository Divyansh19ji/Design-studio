# AI Design Studio

A graphic design, motion keyframe, and AI-assisted editing studio built from the **AI Design Studio Project Blueprint** (Phases 0–3 MVP).

## Workspace Structure

- `packages/core` — Zod project schema (`version: 1`, integer frame timing), command engine with Immer patches (`add_layer`, `update_layer`, `delete_layer`, `duplicate_layer`, `reorder_layer`, `align_layers`, `group_layers`, `ungroup_layer`, `set_keyframes`, `clear_keyframes`, `apply_preset`, `split_clip`, `add_scene`), undo/redo history, keyframe interpolator + easings, presets (`fade`, `slide`, `pop`, `typewriter`), audio/timecode helpers, layout audit, and starter templates.
- `packages/ai` — Studio tool definitions & Zod schemas (including `audit_scene_layout`), starter system prompt, compact context builder, unified LLM adapter (`local`, `gemini`, `openai`, `anthropic`, `ollama`), and multi-round `runAgentTurn` loop with `render_preview` verification and single-undo-step batching.
- `apps/api` — Fastify server for project persistence (`data/projects/`), starter templates (`/api/templates`), validated media uploads (`/uploads/`), and server-side LLM proxy (`/api/llm/generate`, `/api/chat`).
- `apps/web` — React + Vite + Tailwind CSS + Radix UI + Konva (`react-konva`) + Zustand editor with Top Bar, Create/Layers/Templates panel (with layer search), Canvas with Transformer/Snap/5% Safe Margins & PNG/JPG/JSON export, Properties/AI Chat panel (with layout audit & keyframe reset), Timeline with draggable clips & playback speed control, shortcuts modal, and IndexedDB autosave.
- `apps/render` — Phase 4 render chunk planner (`buildRenderPlan`) and FFmpeg encoding argument builder (`buildFfmpegEncodeArgs`).

## Getting Started

1. Optional: copy `.env.example` to `.env` and add API keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `OLLAMA_BASE_URL`). The built-in **Local Planner** mode works without any API keys.
2. Start both the API server and web editor:
   ```bash
   npm run dev
   ```
   - Web Editor: `http://localhost:5173`
   - API Server: `http://127.0.0.1:4000`

## Scripts

- `npm run dev` — Run `apps/api` and `apps/web` concurrently
- `npm run build` — Build all packages and apps
- `npm run typecheck` — TypeScript check across the monorepo
- `npm test` — Run Vitest suites (`@studio/core`, `@studio/ai`, `@studio/api`)

## Shortcuts

- `Space` — Play / Pause
- `S` — Split selected layer at playhead frame
- `Delete` / `Backspace` — Delete selected layer(s)
- `Ctrl+Z` / `Ctrl+Shift+Z` — Undo / Redo
- `Ctrl+D` — Duplicate selected layer
- `Arrow keys` (`+ Shift` for 10px) — Nudge selected layer
