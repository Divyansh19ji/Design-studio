import { createEmptyProject, createHistoryState, executeCommand, pushHistoryEntry, undoHistory } from '@studio/core';
import { describe, expect, it } from 'vitest';
import { createLLMAdapter, runAgentTurn } from './index.js';

describe('@studio/ai', () => {
  it('completes the blueprint milestone: "Make the title bigger and centred" as one undo step', async () => {
    let project = createEmptyProject();
    const initRes = executeCommand(project, {
      type: 'add_layer',
      sceneId: 's1',
      layerType: 'text',
      props: {
        id: 'title_1',
        name: 'Title',
        text: 'Welcome',
        x: 100,
        y: 120,
        width: 400,
        style: { font: 'Inter', size: 60, color: '#ffffff', align: 'left' },
      },
    });
    expect(initRes.ok).toBe(true);
    if (!initRes.ok) return;
    project = initRes.project;

    const adapter = createLLMAdapter({ provider: 'local' });
    const turn = await runAgentTurn({
      adapter,
      project,
      activeSceneId: 's1',
      selectedLayerIds: ['title_1'],
      currentFrame: 0,
      userMessage: 'Make the title bigger and centred',
    });

    expect(turn.commandsApplied.length).toBeGreaterThanOrEqual(2);
    expect(turn.previews).toHaveLength(1);
    const updatedTitle = turn.project.scenes[0].layers[0];
    expect(updatedTitle.type).toBe('text');
    if (updatedTitle.type === 'text') {
      expect(updatedTitle.style.size).toBeGreaterThan(60);
      expect(updatedTitle.style.align).toBe('center');
      // Centered on 1920px canvas with width 400 -> x = 760
      expect(updatedTitle.x).toBe(760);
    }

    // Verify all changes from this AI message undo in a single step
    let history = createHistoryState();
    history = pushHistoryEntry(history, {
      label: 'AI Edit',
      patches: turn.patches,
      inversePatches: turn.inversePatches,
    });
    const undone = undoHistory(turn.project, history);
    const restoredTitle = undone.project.scenes[0].layers[0];
    expect(restoredTitle.x).toBe(100);
    if (restoredTitle.type === 'text') {
      expect(restoredTitle.style.size).toBe(60);
    }
  });

  it('caps render_preview loops at 3 rounds and feeds Zod validation errors back', async () => {
    const project = createEmptyProject();
    let step = 0;
    const mockAdapter = {
      provider: 'local' as const,
      model: 'mock',
      async generate() {
        step++;
        if (step === 1) {
          // Invalid tool call first (missing sceneId)
          return {
            text: '',
            toolCalls: [{ id: 'bad_1', name: 'get_scene', args: {} }],
          };
        }
        if (step <= 5) {
          return {
            text: '',
            toolCalls: [{ id: `prev_${step}`, name: 'render_preview', args: { sceneId: 's1', frame: 0 } }],
          };
        }
        return { text: 'Finished preview checks.', toolCalls: [] };
      },
    };

    const turn = await runAgentTurn({
      adapter: mockAdapter,
      project,
      activeSceneId: 's1',
      selectedLayerIds: [],
      currentFrame: 0,
      userMessage: 'Check previews',
      maxRounds: 6,
    });

    expect(turn.toolTrace[0].ok).toBe(false);
    expect(turn.previews).toHaveLength(3);
    expect(turn.toolTrace.some((t) => t.call.name === 'render_preview' && !t.ok)).toBe(true);
  });

  it('builds a multi-layer hero layout with local planner', async () => {
    const project = createEmptyProject();
    const adapter = createLLMAdapter({ provider: 'local' });
    const turn = await runAgentTurn({
      adapter,
      project,
      activeSceneId: 's1',
      selectedLayerIds: [],
      currentFrame: 0,
      userMessage: 'Create a hero layout saying "Winter Launch"',
    });

    expect(turn.project.scenes[0].layers.length).toBeGreaterThanOrEqual(2);
    expect(turn.commandsApplied.some((c) => c.type === 'apply_preset')).toBe(true);
  });

  it('preserves generated IDs across rounds without replay drift and undoes in one step', async () => {
    const project = createEmptyProject();
    let step = 0;
    let createdLayerId = '';

    const mockAdapter = {
      provider: 'local' as const,
      model: 'mock',
      async generate(messages: Array<{ role: string; content: string; toolName?: string }>) {
        step++;
        if (step === 1) {
          return {
            text: '',
            toolCalls: [
              {
                id: 'add_auto',
                name: 'add_layer',
                args: { sceneId: 's1', type: 'text', props: { text: 'Auto ID' } },
              },
            ],
          };
        }
        if (step === 2) {
          const lastTool = [...messages].reverse().find((m) => m.toolName === 'add_layer');
          const parsed = JSON.parse(lastTool?.content ?? '{}') as { createdIds?: string[] };
          createdLayerId = parsed.createdIds?.[0] ?? '';
          return {
            text: '',
            toolCalls: [
              {
                id: 'upd_auto',
                name: 'update_layer',
                args: { layerId: createdLayerId, props: { x: 420 } },
              },
            ],
          };
        }
        return { text: 'Updated auto-generated layer.', toolCalls: [] };
      },
    };

    const turn = await runAgentTurn({
      adapter: mockAdapter,
      project,
      activeSceneId: 's1',
      selectedLayerIds: [],
      currentFrame: 0,
      userMessage: 'Add and move text',
    });

    expect(createdLayerId).toBeTruthy();
    expect(turn.project.scenes[0].layers).toHaveLength(1);
    expect(turn.project.scenes[0].layers[0].id).toBe(createdLayerId);
    expect(turn.project.scenes[0].layers[0].x).toBe(420);

    let history = createHistoryState();
    history = pushHistoryEntry(history, {
      label: 'AI multi-step',
      patches: turn.patches,
      inversePatches: turn.inversePatches,
    });
    const undone = undoHistory(turn.project, history);
    expect(undone.project.scenes[0].layers).toHaveLength(0);
    expect(undone.project.revision).toBe(project.revision);
  });

  it('reports explicit preview failure when capture returns no image and supports abort cancellation', async () => {
    const project = createEmptyProject();
    let step = 0;
    const mockAdapter = {
      provider: 'local' as const,
      model: 'mock',
      async generate() {
        step++;
        if (step === 1) {
          return {
            text: '',
            toolCalls: [{ id: 'p1', name: 'render_preview', args: { sceneId: 's1', frame: 0 } }],
          };
        }
        return { text: 'Done.', toolCalls: [] };
      },
    };

    const turn = await runAgentTurn({
      adapter: mockAdapter,
      project,
      activeSceneId: 's1',
      selectedLayerIds: [],
      currentFrame: 0,
      userMessage: 'Render preview',
      renderPreview: async () => ({ summary: 'empty' }),
    });
    expect(turn.toolTrace[0].ok).toBe(false);

    const ac = new AbortController();
    ac.abort(new Error('Cancelled by user'));
    await expect(
      runAgentTurn({
        adapter: mockAdapter,
        project,
        activeSceneId: 's1',
        selectedLayerIds: [],
        currentFrame: 0,
        userMessage: 'Aborted',
        signal: ac.signal,
      }),
    ).rejects.toThrow('AI turn cancelled');
  });
});
