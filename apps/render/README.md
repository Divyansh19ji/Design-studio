# Render Worker (Phase 4)

This directory is reserved for the background MP4/WebM render worker (`Headless Chromium + FFmpeg` + `BullMQ + Redis`) per the AI Design Studio blueprint.

For Phases 0–3, canvas rendering, keyframe interpolation, and PNG/JPG export run directly in `@studio/core` and `apps/web`.
