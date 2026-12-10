# API Reference (`apps/api`)

Base URL (default): `http://127.0.0.1:4000` (local single-user deployment; CORS defaults to `localhost:5173` / `127.0.0.1:5173`).

## Endpoints

### Health & Provider Status
- `GET /api/health`
  - Returns `{ ok: true, providers }` where `ok` reflects server liveness independently of upstream LLM readiness.

### Templates
- `GET /api/templates`
  - Returns starter template metadata (`id`, `name`, `description`, `size`, `fps`).

### Projects
- `GET /api/projects` — List saved projects (`projects`) and report unreadable/corrupt filenames (`invalidFiles`).
- `GET /api/projects/:id` — Load a project (`404 PROJECT_NOT_FOUND` if missing, `422 CORRUPT_PROJECT` / `UNSUPPORTED_VERSION` if malformed or unsupported).
- `POST /api/projects` — Create a new project atomically (`409 PROJECT_EXISTS` on duplicate ID, `400 INVALID_PROJECT` on schema failure, `422 UNSUPPORTED_VERSION` on unsupported version).
- `PUT /api/projects/:id` — Update a project atomically with optional `expectedRevision` / `x-expected-revision` check (`409 REVISION_CONFLICT` on stale revision, `400 INVALID_PROJECT` on invalid payload).
- `DELETE /api/projects/:id` — Delete a saved project (`404 PROJECT_NOT_FOUND` if missing).

### Media Uploads
- `POST /api/uploads`
  - Multipart upload (max 25 MB) validated by magic-byte content inspection (`PNG`, `JPEG`, `GIF`, `WebP`, `SVG` without scripts, `MP4`, `WebM`, `MP3`, `WAV`, `OGG`).
  - Rejects unrecognized or spoofed files with `415 UNSUPPORTED_MEDIA_TYPE`.
  - Assigns a random ID and format-derived extension served under `/uploads/<filename>`.

### LLM Proxy
- `POST /api/llm/generate` — Single-round proxy for browser `runAgentTurn` so API keys remain on the server while offscreen Konva renders live staged previews.
- `POST /api/chat` — Full server-side `runAgentTurn` execution.
