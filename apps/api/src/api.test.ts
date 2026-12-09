import { createEmptyProject } from '@studio/core';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildServer } from './server.js';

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

  it('serves health and provider status', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.providers.local.configured).toBe(true);
  });

  it('saves, lists, and loads projects', async () => {
    const project = createEmptyProject('API Test Project');
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { project },
    });
    expect(createRes.statusCode).toBe(201);

    const listRes = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().projects.some((p: { id: string }) => p.id === project.id)).toBe(true);

    const getRes = await app.inject({ method: 'GET', url: `/api/projects/${project.id}` });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().project.name).toBe('API Test Project');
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
