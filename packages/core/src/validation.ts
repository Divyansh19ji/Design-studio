import { evaluateLayerWorldState, type EvaluatedLayerState } from './interpolation.js';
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

function getRotatedBounds(
  x: number,
  y: number,
  w: number,
  h: number,
  rotationDeg: number,
): { left: number; top: number; right: number; bottom: number } {
  if (!rotationDeg) {
    return { left: x, top: y, right: x + w, bottom: y + h };
  }
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ].map(([cx, cy]) => ({
    px: x + cx * cos - cy * sin,
    py: y + cx * sin + cy * cos,
  }));
  return {
    left: Math.min(...corners.map((c) => c.px)),
    top: Math.min(...corners.map((c) => c.py)),
    right: Math.max(...corners.map((c) => c.px)),
    bottom: Math.max(...corners.map((c) => c.py)),
  };
}

function collectWorldEntries(
  layers: Layer[],
  frame: number,
  parentState?: EvaluatedLayerState,
): Array<{ layer: Layer; state: EvaluatedLayerState }> {
  const result: Array<{ layer: Layer; state: EvaluatedLayerState }> = [];
  for (const layer of layers) {
    const world = evaluateLayerWorldState(layer, frame, parentState);
    result.push({ layer, state: world });
    if (layer.type === 'group') {
      result.push(...collectWorldEntries(layer.children, frame, world));
    }
  }
  return result;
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
  const entries = collectWorldEntries(scene.layers, frame);

  for (const { layer, state } of entries) {
    if (layer.type === 'audio' || layer.type === 'group' || !state.active) continue;

    const bounds = getLayerBounds(layer);
    const w = (state.width ?? bounds.width) * state.scale;
    const h = (state.height ?? bounds.height) * state.scale;
    const { left, top, right, bottom } = getRotatedBounds(state.x, state.y, w, h, state.rotation);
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
