import { createEmptyProject } from '@studio/core';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from './server.js';

function makeMultipartBody(boundary: string, filename: string, contentType: string, content: Buffer): Buffer {
  const header = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
  return Buffer.concat([header, content, footer]);
}

describe('@studio/api', () => {
  let tmpDir = '';
  let app: Awaited<ReturnType<typeof buildServer>>;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'studio-api-test-'));
    app = await buildServer({
      dataDir: path.join(tmpDir, 'projects'),
      uploadsDir: path.join(tmpDir, 'uploads'),
      logger: false,
    });
  });

  afterAll(async () => {
    await app.close();
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('serves health and accurate provider readiness', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.providers.local.configured).toBe(true);
  });

  it('creates, updates with revision check, lists, and loads projects', async () => {
    const project = createEmptyProject('API Test Project');
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { project },
    });
    expect(createRes.statusCode).toBe(201);

    // Duplicate POST must fail with 409 Conflict instead of overwriting
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { project },
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().code).toBe('PROJECT_EXISTS');

    // PUT with stale expectedRevision must fail with 409
    const stalePut = await app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}`,
      payload: { project: { ...project, name: 'Stale' }, expectedRevision: 99 },
    });
    expect(stalePut.statusCode).toBe(409);
    expect(stalePut.json().code).toBe('REVISION_CONFLICT');

    // Valid PUT increments revision
    const okPut = await app.inject({
      method: 'PUT',
      url: `/api/projects/${project.id}`,
      payload: { project: { ...project, name: 'Updated Name' }, expectedRevision: 1 },
    });
    expect(okPut.statusCode).toBe(200);
    expect(okPut.json().project.revision).toBe(2);

    const listRes = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().projects.some((p: { id: string }) => p.id === project.id)).toBe(true);

    const getRes = await app.inject({ method: 'GET', url: `/api/projects/${project.id}` });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().project.name).toBe('Updated Name');
  });

  it('returns 400/422 for invalid project payloads, unsupported versions, and corrupt files', async () => {
    const badDims = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: {
        project: {
          version: 1,
          size: { w: -10, h: 1080 },
          scenes: [{ id: 's1', name: 'S1', duration: 100, layers: [] }],
        },
      },
    });
    expect(badDims.statusCode).toBe(400);
    expect(badDims.json().code).toBe('INVALID_PROJECT');

    const futureVer = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: {
        project: {
          version: 999,
          scenes: [{ id: 's1', name: 'S1', duration: 100, layers: [] }],
        },
      },
    });
    expect(futureVer.statusCode).toBe(422);
    expect(futureVer.json().code).toBe('UNSUPPORTED_VERSION');

    await fs.writeFile(path.join(tmpDir, 'projects', 'corrupt_proj.json'), '{not-json', 'utf8');
    const corruptGet = await app.inject({ method: 'GET', url: '/api/projects/corrupt_proj' });
    expect(corruptGet.statusCode).toBe(422);
    expect(corruptGet.json().code).toBe('CORRUPT_PROJECT');
  });

  it('validates uploaded media magic bytes and rejects spoofed binaries', async () => {
    const boundary = '----StudioTestBoundary';
    const spoofed = makeMultipartBody(boundary, 'fake.png', 'image/png', Buffer.from('MZ-not-a-png-exe'));
    const badRes = await app.inject({
      method: 'POST',
      url: '/api/uploads',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: spoofed,
    });
    expect(badRes.statusCode).toBe(415);
    expect(badRes.json().code).toBe('UNSUPPORTED_MEDIA_TYPE');

    const realPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const okPayload = makeMultipartBody(boundary, 'sample.bin', 'application/octet-stream', realPngHeader);
    const okRes = await app.inject({
      method: 'POST',
      url: '/api/uploads',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: okPayload,
    });
    expect(okRes.statusCode).toBe(201);
    expect(okRes.json().asset.type).toBe('image');
    expect(okRes.json().asset.url.endsWith('.png')).toBe(true);
  });

  it('runs /api/chat with local provider and returns updated project + patches', async () => {
    const project = createEmptyProject('Chat API Project');
    const res = await app.inject({
      method: 'POST',
      url: '/api/chat',
      payload: {
        project,
        activeSceneId: 's1',
        selectedLayerIds: [],
        currentFrame: 0,
        userMessage: 'Add a title saying "Studio Live"',
        provider: 'local',
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.project.scenes[0].layers).toHaveLength(1);
    expect(body.patches.length).toBeGreaterThan(0);
  });

  it('lists starter templates and deletes projects cleanly', async () => {
    const tplRes = await app.inject({ method: 'GET', url: '/api/templates' });
    expect(tplRes.statusCode).toBe(200);
    expect(tplRes.json().templates.length).toBeGreaterThanOrEqual(3);

    const project = createEmptyProject('Delete Test');
    await app.inject({ method: 'POST', url: '/api/projects', payload: { project } });
    const delRes = await app.inject({ method: 'DELETE', url: `/api/projects/${project.id}` });
    expect(delRes.statusCode).toBe(200);

    const missingRes = await app.inject({ method: 'GET', url: `/api/projects/${project.id}` });
    expect(missingRes.statusCode).toBe(404);
  });
});
