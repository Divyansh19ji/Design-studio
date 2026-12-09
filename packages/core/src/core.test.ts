import { describe, expect, it } from 'vitest';
import {
  createEmptyProject,
  createHistoryState,
  evaluateLayerAtFrame,
  executeCommand,
  interpolateKeyframes,
  pushHistoryEntry,
  redoHistory,
  undoHistory,
  upgradeProject,
} from './index.js';

describe('@studio/core', () => {
  it('executes add, update, delete commands and supports Immer patch undo/redo', () => {
    let project = createEmptyProject('Test Studio');
    let history = createHistoryState();

    const addRes = executeCommand(project, {
      type: 'add_layer',
      sceneId: 's1',
      layerType: 'text',
      props: {
        id: 'title_1',
        text: 'Hello World',
        x: 100,
        y: 200,
        style: { size: 72, color: '#ffffff' },
      },
    });
    expect(addRes.ok).toBe(true);
    if (!addRes.ok) return;

    project = addRes.project;
    history = pushHistoryEntry(history, {
      label: addRes.summary,
      patches: addRes.patches,
      inversePatches: addRes.inversePatches,
    });
    expect(project.scenes[0].layers).toHaveLength(1);
    expect(project.scenes[0].layers[0].id).toBe('title_1');

    const updRes = executeCommand(project, {
      type: 'update_layer',
      layerId: 'title_1',
      props: { x: 500, text: 'Updated Title' },
    });
    expect(updRes.ok).toBe(true);
    if (!updRes.ok) return;

    project = updRes.project;
    history = pushHistoryEntry(history, {
      label: updRes.summary,
      patches: updRes.patches,
      inversePatches: updRes.inversePatches,
    });
    const updatedLayer = project.scenes[0].layers[0];
    expect(updatedLayer.x).toBe(500);
    if (updatedLayer.type === 'text') {
      expect(updatedLayer.text).toBe('Updated Title');
    }

    // Undo update
    const undo1 = undoHistory(project, history);
    project = undo1.project;
    history = undo1.history;
    expect(project.scenes[0].layers[0].x).toBe(100);

    // Undo add
    const undo2 = undoHistory(project, history);
    project = undo2.project;
    history = undo2.history;
    expect(project.scenes[0].layers).toHaveLength(0);

    // Redo add
    const redo1 = redoHistory(project, history);
    project = redo1.project;
    history = redo1.history;
    expect(project.scenes[0].layers).toHaveLength(1);
  });

  it('rejects invalid commands with Zod error details', () => {
    const project = createEmptyProject();
    const res = executeCommand(project, {
      type: 'update_layer',
      layerId: '',
      props: { opacity: 5 },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('Invalid command');
    }
  });

  it('supports batch commands as a single undo step', () => {
    let project = createEmptyProject();
    let history = createHistoryState();

    const batchRes = executeCommand(project, {
      type: 'batch',
      label: 'Create hero card',
      commands: [
        {
          type: 'add_layer',
          sceneId: 's1',
          layerType: 'shape',
          props: { id: 'card_bg', shape: 'rect', x: 100, y: 100, width: 400, height: 240 },
        },
        {
          type: 'add_layer',
          sceneId: 's1',
          layerType: 'text',
          props: { id: 'card_title', text: 'Card', x: 140, y: 140 },
        },
      ],
    });
    expect(batchRes.ok).toBe(true);
    if (!batchRes.ok) return;

    project = batchRes.project;
    history = pushHistoryEntry(history, {
      label: batchRes.summary,
      patches: batchRes.patches,
      inversePatches: batchRes.inversePatches,
    });
    expect(project.scenes[0].layers).toHaveLength(2);

    const undone = undoHistory(project, history);
    expect(undone.project.scenes[0].layers).toHaveLength(0);
  });

  it('aligns, groups, ungroups, and splits clips accurately', () => {
    let project = createEmptyProject();
    const res = executeCommand(project, {
      type: 'batch',
      commands: [
        {
          type: 'add_layer',
          sceneId: 's1',
          layerType: 'shape',
          props: { id: 's_a', x: 10, y: 20, width: 100, height: 100, start: 0, end: 120 },
        },
        {
          type: 'add_layer',
          sceneId: 's1',
          layerType: 'shape',
          props: { id: 's_b', x: 300, y: 40, width: 200, height: 100, start: 0, end: 120 },
        },
        {
          type: 'align_layers',
          sceneId: 's1',
          layerIds: ['s_a'],
          alignment: 'center',
          toCanvas: true,
        },
        {
          type: 'group_layers',
          sceneId: 's1',
          layerIds: ['s_a', 's_b'],
          groupId: 'grp_1',
          name: 'Shapes Group',
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    project = res.project;
    expect(project.scenes[0].layers).toHaveLength(1);
    const grp = project.scenes[0].layers[0];
    expect(grp.type).toBe('group');
    if (grp.type === 'group') {
      expect(grp.children).toHaveLength(2);
    }

    const ungroupRes = executeCommand(project, {
      type: 'ungroup_layer',
      sceneId: 's1',
      groupId: 'grp_1',
    });
    expect(ungroupRes.ok).toBe(true);
    if (!ungroupRes.ok) return;
    project = ungroupRes.project;
    expect(project.scenes[0].layers).toHaveLength(2);
    // s_a was centered on 1920px canvas with width 100 -> x = 910
    expect(project.scenes[0].layers[0].x).toBe(910);

    // Split clip at frame 60
    const splitRes = executeCommand(project, {
      type: 'split_clip',
      layerId: 's_a',
      frame: 60,
      secondLayerId: 's_a_part2',
    });
    expect(splitRes.ok).toBe(true);
    if (!splitRes.ok) return;
    const left = splitRes.project.scenes[0].layers.find((l) => l.id === 's_a');
    const right = splitRes.project.scenes[0].layers.find((l) => l.id === 's_a_part2');
    expect(left?.end).toBe(60);
    expect(right?.start).toBe(60);
    expect(right?.end).toBe(120);
  });

  it('interpolates keyframes with easing and evaluates presets', () => {
    const valMid = interpolateKeyframes(
      [
        { f: 0, v: 0 },
        { f: 30, v: 100, ease: 'outCubic' },
      ],
      15,
      0,
    );
    // outCubic at t=0.5 is 1 - (0.5)^3 = 0.875 => 87.5
    expect(valMid).toBeCloseTo(87.5, 4);

    let project = createEmptyProject();
    const res = executeCommand(project, {
      type: 'batch',
      commands: [
        {
          type: 'add_layer',
          sceneId: 's1',
          layerType: 'text',
          props: { id: 'tw', text: 'Hello AI Studio', start: 0, end: 120 },
        },
        {
          type: 'apply_preset',
          layerId: 'tw',
          preset: 'typewriter',
          options: { startFrame: 0, durationFrames: 30 },
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const layer = res.project.scenes[0].layers[0];
    const at0 = evaluateLayerAtFrame(layer, 0);
    const at15 = evaluateLayerAtFrame(layer, 15);
    const at30 = evaluateLayerAtFrame(layer, 30);
    expect(at0.reveal).toBe(0);
    expect(at15.reveal).toBeCloseTo(0.5, 2);
    expect(at30.reveal).toBe(1);
  });

  it('upgrades raw project objects safely', () => {
    const upgraded = upgradeProject({ name: 'Legacy' });
    expect(upgraded.version).toBe(1);
    expect(upgraded.scenes.length).toBeGreaterThan(0);
  });
});
