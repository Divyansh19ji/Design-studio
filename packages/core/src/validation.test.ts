import { describe, expect, it } from 'vitest';
import {
  auditSceneLayout,
  createEmptyProject,
  executeCommand,
  instantiateTemplate,
  STUDIO_TEMPLATES,
  UnsupportedProjectVersionError,
  upgradeProject,
} from './index.js';

describe('@studio/core layout audit, invariants, and geometry', () => {
  it('detects 5% safe-margin and off-canvas layout issues', () => {
    let project = createEmptyProject('Audit Test');
    const res = executeCommand(project, {
      type: 'batch',
      commands: [
        {
          type: 'add_layer',
          sceneId: 's1',
          layerType: 'text',
          props: { id: 'edge_text', text: 'Too Close', x: 10, y: 10, width: 200, height: 60 },
        },
        {
          type: 'add_layer',
          sceneId: 's1',
          layerType: 'shape',
          props: { id: 'offscreen_box', x: 2500, y: 100, width: 100, height: 100 },
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    project = res.project;

    const audit = auditSceneLayout(project, 's1', 0);
    expect(audit.issues.some((i) => i.layerId === 'edge_text' && i.severity === 'warning')).toBe(true);
    expect(audit.issues.some((i) => i.layerId === 'offscreen_box' && i.severity === 'error')).toBe(true);
  });

  it('evaluates nested group visibility and world coordinates in layout audit', () => {
    let project = createEmptyProject('Group Audit');
    const res = executeCommand(project, {
      type: 'batch',
      commands: [
        {
          type: 'add_layer',
          sceneId: 's1',
          layerType: 'text',
          props: { id: 't1', text: 'Inside', x: 200, y: 200, width: 300, height: 80 },
        },
        {
          type: 'add_layer',
          sceneId: 's1',
          layerType: 'shape',
          props: { id: 's1_box', x: 220, y: 220, width: 100, height: 100 },
        },
        {
          type: 'group_layers',
          sceneId: 's1',
          layerIds: ['t1', 's1_box'],
          groupId: 'grp_hidden',
        },
        {
          type: 'update_layer',
          layerId: 'grp_hidden',
          props: { x: 10, y: 10, visible: false },
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Hidden group should produce zero issues
    expect(auditSceneLayout(res.project, 's1', 0).issues).toHaveLength(0);

    // Making group visible at (10,10) exposes safe-margin warning on nested text
    const shown = executeCommand(res.project, {
      type: 'update_layer',
      layerId: 'grp_hidden',
      props: { visible: true },
    });
    expect(shown.ok).toBe(true);
    if (!shown.ok) return;
    expect(auditSceneLayout(shown.project, 's1', 0).issues.some((i) => i.layerId === 't1')).toBe(true);
  });

  it('supports clear_keyframes for a property or entire layer', () => {
    let project = structuredClone(STUDIO_TEMPLATES[2].project);
    const title = project.scenes[0].layers.find((l) => l.id === 'reel_title');
    expect(title?.keyframes?.scale?.length).toBeGreaterThan(0);

    const clearOne = executeCommand(project, {
      type: 'clear_keyframes',
      layerId: 'reel_title',
      property: 'scale',
    });
    expect(clearOne.ok).toBe(true);
    if (!clearOne.ok) return;
    project = clearOne.project;
    expect(project.scenes[0].layers.find((l) => l.id === 'reel_title')?.keyframes?.scale).toBeUndefined();
    expect(project.scenes[0].layers.find((l) => l.id === 'reel_title')?.keyframes?.opacity).toBeDefined();

    const clearAll = executeCommand(project, {
      type: 'clear_keyframes',
      layerId: 'reel_title',
    });
    expect(clearAll.ok).toBe(true);
    if (!clearAll.ok) return;
    expect(clearAll.project.scenes[0].layers.find((l) => l.id === 'reel_title')?.keyframes).toBeUndefined();
  });

  it('rejects unsupported versions and missing asset references', () => {
    expect(() => upgradeProject({ version: 999, scenes: [{ id: 's1', name: 'S', duration: 100, layers: [] }] })).toThrow(
      UnsupportedProjectVersionError,
    );

    const project = createEmptyProject();
    const badAsset = executeCommand(project, {
      type: 'add_layer',
      sceneId: 's1',
      layerType: 'image',
      props: { assetId: 'missing_asset_id' },
    });
    expect(badAsset.ok).toBe(false);
    if (!badAsset.ok) {
      expect(badAsset.error).toContain('Asset not found');
    }
  });

  it('instantiates templates with unique project IDs and shifts clips with keyframes', () => {
    const p1 = instantiateTemplate('tpl_launch_intro');
    const p2 = instantiateTemplate('tpl_launch_intro');
    expect(p1).not.toBeNull();
    expect(p2).not.toBeNull();
    expect(p1?.id).not.toBe(p2?.id);
    expect(p1?.id).not.toBe('proj_launch_intro');

    if (!p1) return;
    const trimmed = executeCommand(p1, {
      type: 'update_layer',
      layerId: 'hero_title',
      props: { end: 100 },
    });
    expect(trimmed.ok).toBe(true);
    if (!trimmed.ok) return;

    const shifted = executeCommand(trimmed.project, {
      type: 'shift_clip',
      layerId: 'hero_title',
      deltaFrames: 10,
    });
    expect(shifted.ok).toBe(true);
    if (!shifted.ok) return;
    const hero = shifted.project.scenes[0].layers.find((l) => l.id === 'hero_title');
    expect(hero?.start).toBe(15);
    expect(hero?.end).toBe(110);
    expect(hero?.keyframes?.x?.[0].f).toBe(15);
  });
});
