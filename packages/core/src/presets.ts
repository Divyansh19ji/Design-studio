import { z } from 'zod';
import { EasingNameSchema, type EasingName, type KeyframesMap, type Layer } from './schema.js';

export const PresetNameSchema = z.enum(['fade', 'slide', 'pop', 'typewriter']);
export type PresetName = z.infer<typeof PresetNameSchema>;

export const PresetOptionsSchema = z.object({
  direction: z.enum(['left', 'right', 'up', 'down']).optional(),
  durationFrames: z.number().int().min(1).max(600).optional(),
  startFrame: z.number().int().min(0).optional(),
  easing: EasingNameSchema.optional(),
  canvasSize: z
    .object({
      w: z.number().positive(),
      h: z.number().positive(),
    })
    .optional(),
});

export type PresetOptions = z.infer<typeof PresetOptionsSchema>;

export function buildPresetKeyframes(
  layer: Layer,
  preset: PresetName,
  options: PresetOptions = {},
): KeyframesMap {
  const start = options.startFrame ?? layer.start ?? 0;
  const duration = options.durationFrames ?? 20;
  const end = Math.min(layer.end, start + duration);
  const effectiveEnd = Math.max(start + 1, end);
  const ease: EasingName = options.easing ?? 'outCubic';

  switch (preset) {
    case 'fade': {
      const targetOpacity = layer.opacity > 0 ? layer.opacity : 1;
      return {
        opacity: [
          { f: start, v: 0 },
          { f: effectiveEnd, v: targetOpacity, ease },
        ],
      };
    }

    case 'slide': {
      const dir = options.direction ?? 'left';
      const canvasW = options.canvasSize?.w ?? 1920;
      const canvasH = options.canvasSize?.h ?? 1080;
      const offsetX = Math.max(300, Math.round(canvasW * 0.4));
      const offsetY = Math.max(200, Math.round(canvasH * 0.35));

      if (dir === 'left' || dir === 'right') {
        const fromX = dir === 'left' ? layer.x - offsetX : layer.x + offsetX;
        return {
          x: [
            { f: start, v: fromX },
            { f: effectiveEnd, v: layer.x, ease },
          ],
          opacity: [
            { f: start, v: 0 },
            { f: Math.min(effectiveEnd, start + Math.max(6, Math.round(duration * 0.5))), v: layer.opacity, ease: 'outQuad' },
          ],
        };
      }

      const fromY = dir === 'up' ? layer.y + offsetY : layer.y - offsetY;
      return {
        y: [
          { f: start, v: fromY },
          { f: effectiveEnd, v: layer.y, ease },
        ],
        opacity: [
          { f: start, v: 0 },
          { f: Math.min(effectiveEnd, start + Math.max(6, Math.round(duration * 0.5))), v: layer.opacity, ease: 'outQuad' },
        ],
      };
    }

    case 'pop': {
      const targetScale = layer.scale > 0 ? layer.scale : 1;
      const midFrame = start + Math.max(1, Math.round((effectiveEnd - start) * 0.65));
      return {
        scale: [
          { f: start, v: 0.2 },
          { f: midFrame, v: Number((targetScale * 1.1).toFixed(3)), ease: 'outBack' },
          { f: effectiveEnd, v: targetScale, ease: 'outCubic' },
        ],
        opacity: [
          { f: start, v: 0 },
          { f: Math.min(effectiveEnd, start + Math.max(4, Math.round(duration * 0.35))), v: layer.opacity, ease: 'outQuad' },
        ],
      };
    }

    case 'typewriter': {
      if (layer.type === 'text') {
        const typeEnd = Math.min(layer.end, start + Math.max(duration, 30));
        return {
          reveal: [
            { f: start, v: 0 },
            { f: Math.max(start + 1, typeEnd), v: 1, ease: 'linear' },
          ],
        };
      }
      return {
        opacity: [
          { f: start, v: 0 },
          { f: effectiveEnd, v: layer.opacity > 0 ? layer.opacity : 1, ease: 'linear' },
        ],
      };
    }
  }
}
