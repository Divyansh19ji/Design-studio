# AI Design Studio Architecture

## Core Principle

Every edit in **AI Design Studio**—whether triggered by mouse drag, property form input, keyboard shortcut, or LLM tool call—passes through the same Zod-validated `executeCommand` pipeline in `@studio/core`.

```
Mouse / Keyboard ──┐
                   ├──► executeCommand (Zod + Immer patches) ──► Project JSON ──► Konva Canvas + Timeline
AI Chat / LLM ─────┘                                                ├──► IndexedDB Autosave
                                                                    ├──► Fastify API (/api/projects)
                                                                    └──► Render Planner (@studio/render)
```

## Packages & Apps

- `packages/core`
  - `schema.ts`: `Project` (`version: 1`, `fps`, `size`, `assets`, `scenes`), `Layer` (`text`, `shape`, `image`, `video`, `audio`, `group`), and `upgradeProject`.
  - `commands.ts`: Atomic commands (`add_layer`, `update_layer`, `delete_layer`, `duplicate_layer`, `reorder_layer`, `align_layers`, `group_layers`, `ungroup_layer`, `set_keyframes`, `clear_keyframes`, `apply_preset`, `split_clip`, `add_scene`, `update_scene`, `delete_scene`, `add_asset`, `update_project`, `batch`).
  - `history.ts`: Immer `Patch[]` undo/redo stacks.
  - `interpolation.ts` & `presets.ts`: Frame-integer keyframe evaluation with easing curves and presets (`fade`, `slide`, `pop`, `typewriter`).
  - `audio.ts` & `validation.ts`: Frame/timecode conversions, trimmed source frame math, and 5% safe-margin layout audits.
- `packages/ai`
  - `prompts.ts`: Starter system prompt and compact context builder.
  - `tools.ts`: Tool schemas (`STUDIO_TOOLS`) and execution bridge into `@studio/core`.
  - `adapters.ts`: Unified LLM adapter (`local`, `gemini`, `openai`, `anthropic`, `ollama`).
  - `agentLoop.ts`: Multi-round `runAgentTurn` with max 3 `render_preview` rounds and single-undo batching.
- `apps/api`: Fastify REST API for projects, media uploads, templates, and server-side LLM proxy.
- `apps/web`: React 19 + Konva + Zustand + Tailwind CSS + Radix UI editor.
- `apps/render`: Phase 4 render chunk planner and FFmpeg argument builder.
