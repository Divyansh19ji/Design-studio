import { createEmptyProject } from '@studio/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/renderSnapshot', () => ({
  renderSceneSnapshot: vi.fn(async () => 'data:image/png;base64,stub'),
}));

import { useStudioStore } from './studioStore';

describe('@studio/web studioStore transactions and project isolation', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    useStudioStore.getState().newBlankProject();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('mints unique project IDs when instantiating templates', () => {
    useStudioStore.getState().loadTemplate('tpl_launch_intro');
    const id1 = useStudioStore.getState().project.id;

    useStudioStore.getState().loadTemplate('tpl_launch_intro');
    const id2 = useStudioStore.getState().project.id;

    expect(id1).not.toBe('proj_launch_intro');
    expect(id2).not.toBe('proj_launch_intro');
    expect(id1).not.toBe(id2);
  });

  it('rejects stale AI commits when an intervening manual edit occurs', async () => {
    useStudioStore.getState().loadProject(createEmptyProject('Concurrency Test'));
    const startRev = useStudioStore.getState().storeRevision;

    // Mock /api/llm/generate so round 1 adds a layer and round 2 finishes after a delay
    let round = 0;
    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/api/llm/generate')) {
        round++;
        if (round === 1) {
          // Simulate user making a manual edit while the AI request is in flight
          useStudioStore.getState().dispatchCommand({
            type: 'add_layer',
            sceneId: 's1',
            layerType: 'text',
            props: { id: 'manual_layer', text: 'Manual Edit' },
          });
          return new Response(
            JSON.stringify({
              ok: true,
              response: {
                text: '',
                toolCalls: [
                  {
                    id: 'ai_1',
                    name: 'add_layer',
                    args: { sceneId: 's1', type: 'shape', props: { id: 'ai_shape' } },
                  },
                ],
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ ok: true, response: { text: 'Done.', toolCalls: [] } }), {
          status: 200,
        });
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    await useStudioStore.getState().sendChatMessage('Add a shape');

    const finalState = useStudioStore.getState();
    expect(finalState.storeRevision).toBeGreaterThan(startRev);
    // Manual layer preserved, stale AI shape NOT applied
    expect(finalState.project.scenes[0].layers.some((l) => l.id === 'manual_layer')).toBe(true);
    expect(finalState.project.scenes[0].layers.some((l) => l.id === 'ai_shape')).toBe(false);
    expect(finalState.chatMessages.some((m) => m.content.includes('edited manually'))).toBe(true);
  });

  it('scopes chat history per project and guards bubble undo against newer edits', () => {
    const projA = createEmptyProject('Project A');
    const projB = createEmptyProject('Project B');

    useStudioStore.getState().loadProject(projA);
    const entryId = useStudioStore.getState().commitPatches(projA, [{ op: 'replace', path: ['name'], value: 'A2' }], [{ op: 'replace', path: ['name'], value: 'Project A' }], 'AI Edit');

    // Newer manual edit placed on top of history
    useStudioStore.getState().dispatchCommand({
      type: 'add_layer',
      sceneId: 's1',
      layerType: 'text',
      props: { id: 'later_edit', text: 'Later' },
    });

    // Attempting to undo the older AI bubble must not silently undo the later manual edit
    if (entryId) {
      const ok = useStudioStore.getState().undoHistoryEntry(entryId);
      expect(ok).toBe(false);
      expect(useStudioStore.getState().project.scenes[0].layers).toHaveLength(1);
    }

    // Switching projects isolates chat messages
    useStudioStore.setState((s) => ({
      chatMessages: [...s.chatMessages, { id: 'u1', role: 'user', content: 'In Project A', timestamp: 1 }],
    }));
    useStudioStore.getState().loadProject(projB);
    expect(useStudioStore.getState().chatMessages.some((m) => m.content === 'In Project A')).toBe(false);

    useStudioStore.getState().loadProject(projA);
    expect(useStudioStore.getState().chatMessages.some((m) => m.content === 'In Project A')).toBe(true);
  });
});
