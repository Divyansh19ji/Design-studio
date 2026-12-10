import type { AnimatableProperty, EasingName, Keyframe, Layer } from './schema.js';

export const EASINGS: Record<EasingName, (t: number) => number> = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};

export function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

export function applyEasing(ease: EasingName | undefined, t: number): number {
  const fn = ease ? EASINGS[ease] : EASINGS.linear;
  return fn(clamp01(t));
}

export function sortKeyframes(keys: Keyframe[]): Keyframe[] {
  let isSorted = true;
  for (let i = 1; i < keys.length; i++) {
    if (keys[i].f < keys[i - 1].f) {
      isSorted = false;
      break;
    }
  }
  return isSorted ? keys : [...keys].sort((a, b) => a.f - b.f);
}

export function interpolateKeyframes(
  keys: Keyframe[] | undefined,
  frame: number,
  fallback: number,
): number {
  if (!keys || keys.length === 0) {
    return fallback;
  }
  const sorted = sortKeyframes(keys);
  if (frame <= sorted[0].f) {
    return sorted[0].v;
  }
  const last = sorted[sorted.length - 1];
  if (frame >= last.f) {
    return last.v;
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (frame >= k0.f && frame <= k1.f) {
      if (k1.f === k0.f) {
        return k1.v;
      }
      const rawT = (frame - k0.f) / (k1.f - k0.f);
      const easedT = applyEasing(k1.ease ?? k0.ease ?? 'linear', rawT);
      return k0.v + (k1.v - k0.v) * easedT;
    }
  }
  return last.v;
}

export interface EvaluatedLayerState {
  active: boolean;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  width?: number;
  height?: number;
  reveal: number;
}

export function evaluateLayerAtFrame(layer: Layer, frame: number): EvaluatedLayerState {
  const inTimeRange = frame >= layer.start && frame < layer.end;
  const active = inTimeRange && layer.visible !== false;

  const kf = layer.keyframes;
  const getVal = (prop: AnimatableProperty, base: number | undefined): number | undefined => {
    const keys = kf?.[prop];
    if (!keys || keys.length === 0) return base;
    return interpolateKeyframes(keys, frame, base ?? 0);
  };

  return {
    active,
    x: getVal('x', layer.x) ?? layer.x,
    y: getVal('y', layer.y) ?? layer.y,
    scale: getVal('scale', layer.scale) ?? layer.scale,
    rotation: getVal('rotation', layer.rotation) ?? layer.rotation,
    opacity: clamp01(getVal('opacity', layer.opacity) ?? layer.opacity),
    width: getVal('width', layer.width),
    height: getVal('height', layer.height),
    reveal: clamp01(getVal('reveal', layer.reveal ?? 1) ?? 1),
  };
}

export function evaluateLayerWorldState(
  layer: Layer,
  frame: number,
  parent?: EvaluatedLayerState,
): EvaluatedLayerState {
  const local = evaluateLayerAtFrame(layer, frame);
  if (!parent) return local;

  const rad = (parent.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = local.x * parent.scale;
  const sy = local.y * parent.scale;

  return {
    active: parent.active && local.active,
    x: parent.x + sx * cos - sy * sin,
    y: parent.y + sx * sin + sy * cos,
    scale: parent.scale * local.scale,
    rotation: parent.rotation + local.rotation,
    opacity: clamp01(parent.opacity * local.opacity),
    width: local.width,
    height: local.height,
    reveal: local.reveal,
  };
}
