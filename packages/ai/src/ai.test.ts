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
});
