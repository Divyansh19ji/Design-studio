import { describe, expect, it } from 'vitest';
import { auditSceneLayout, createEmptyProject, executeCommand, STUDIO_TEMPLATES } from './index.js';

describe('@studio/core layout audit and clear_keyframes', () => {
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
});
