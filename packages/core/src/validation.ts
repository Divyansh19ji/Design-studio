import { evaluateLayerAtFrame } from './interpolation.js';
import { getLayerBounds, type Layer, type Project } from './schema.js';

export interface LayoutIssue {
  layerId: string;
  layerName: string;
  severity: 'warning' | 'error';
  reason: string;
}

export interface SceneLayoutAudit {
  sceneId: string;
  frame: number;
  safeRect: { x: number; y: number; w: number; h: number };
  issues: LayoutIssue[];
}

function collectActiveLayers(layers: Layer[]): Layer[] {
  const list: Layer[] = [];
  for (const l of layers) {
    list.push(l);
    if (l.type === 'group') {
      list.push(...collectActiveLayers(l.children));
    }
  }
  return list;
}

export function auditSceneLayout(project: Project, sceneId: string, frame = 0): SceneLayoutAudit {
  const scene = project.scenes.find((s) => s.id === sceneId);
  if (!scene) {
    throw new Error(`Scene not found: ${sceneId}`);
  }

  const safeX = Math.round(project.size.w * 0.05);
  const safeY = Math.round(project.size.h * 0.05);
  const safeW = project.size.w - safeX * 2;
  const safeH = project.size.h - safeY * 2;

  const issues: LayoutIssue[] = [];
  const flat = collectActiveLayers(scene.layers);

  for (const layer of flat) {
    if (layer.type === 'audio') continue;
    const state = evaluateLayerAtFrame(layer, frame);
    if (!state.active) continue;

    const bounds = getLayerBounds(layer);
    const w = (state.width ?? bounds.width) * state.scale;
    const h = (state.height ?? bounds.height) * state.scale;
    const left = state.x;
    const top = state.y;
    const right = left + w;
    const bottom = top + h;
    const label = layer.name || layer.id;

    if (right < 0 || bottom < 0 || left > project.size.w || top > project.size.h) {
      issues.push({
        layerId: layer.id,
        layerName: label,
        severity: 'error',
        reason: 'Layer is completely outside the canvas bounds.',
      });
      continue;
    }

    if (layer.type === 'text') {
      if (left < safeX || top < safeY || right > safeX + safeW || bottom > safeY + safeH) {
        issues.push({
          layerId: layer.id,
          layerName: label,
          severity: 'warning',
          reason: 'Text extends outside the 5% safe margin.',
        });
      }
    }
  }

  return {
    sceneId,
    frame,
    safeRect: { x: safeX, y: safeY, w: safeW, h: safeH },
    issues,
  };
}
