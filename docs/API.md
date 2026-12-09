# API Reference (`apps/api`)

Base URL (default): `http://127.0.0.1:4000`

## Endpoints

### Health & Provider Status
- `GET /api/health`
  - Returns server status and which LLM providers (`local`, `gemini`, `openai`, `anthropic`, `ollama`) are configured.

### Templates
- `GET /api/templates`
  - Returns starter template metadata (`id`, `name`, `description`, `size`, `fps`).

### Projects
- `GET /api/projects` — List saved projects in `data/projects/`.
- `GET /api/projects/:id` — Load and schema-upgrade a project by ID.
- `POST /api/projects` — Create or persist a project JSON document.
- `PUT /api/projects/:id` — Validate with `ProjectSchema` and update a project.
- `DELETE /api/projects/:id` — Delete a saved project.

### Media Uploads
- `POST /api/uploads`
  - Multipart upload supporting `image/*`, `video/*`, and `audio/*` up to 25 MB.
  - Files are served statically under `/uploads/<filename>`.

### LLM Proxy
- `POST /api/llm/generate` — Single-round proxy for `runAgentTurn` in the browser so API keys remain on the server while Konva renders live `render_preview` images.
- `POST /api/chat` — Full server-side `runAgentTurn` execution.
