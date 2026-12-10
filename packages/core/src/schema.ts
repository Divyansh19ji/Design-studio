import { z } from 'zod';

export const EasingNameSchema = z.enum([
  'linear',
  'inQuad',
  'outQuad',
  'inOutQuad',
  'inCubic',
  'outCubic',
  'inOutCubic',
  'outBack',
  'inOutSine',
]);

export type EasingName = z.infer<typeof EasingNameSchema>;

export const AnimatablePropertySchema = z.enum([
  'x',
  'y',
  'scale',
  'rotation',
  'opacity',
  'width',
  'height',
  'reveal',
]);

export type AnimatableProperty = z.infer<typeof AnimatablePropertySchema>;

export const KeyframeSchema = z.object({
  f: z.number().int().min(0),
  v: z.number().finite(),
  ease: EasingNameSchema.optional(),
});

export type Keyframe = z.infer<typeof KeyframeSchema>;

export const KeyframesMapSchema = z
  .object({
    x: z.array(KeyframeSchema).optional(),
    y: z.array(KeyframeSchema).optional(),
    scale: z.array(KeyframeSchema).optional(),
    rotation: z.array(KeyframeSchema).optional(),
    opacity: z.array(KeyframeSchema).optional(),
    width: z.array(KeyframeSchema).optional(),
    height: z.array(KeyframeSchema).optional(),
    reveal: z.array(KeyframeSchema).optional(),
  })
  .strict();

export type KeyframesMap = z.infer<typeof KeyframesMapSchema>;

export const AssetSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['image', 'video', 'audio']),
  name: z.string().min(1).default('Untitled Asset'),
  url: z.string().min(1),
  frames: z.number().int().min(1).optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  mimeType: z.string().optional(),
});

export type Asset = z.infer<typeof AssetSchema>;

const LayerBaseFields = {
  id: z.string().min(1),
  name: z.string().optional(),
  start: z.number().int().min(0).default(0),
  end: z.number().int().min(1).default(150),
  x: z.number().finite().default(0),
  y: z.number().finite().default(0),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  scale: z.number().finite().default(1),
  rotation: z.number().finite().default(0),
  opacity: z.number().min(0).max(1).default(1),
  reveal: z.number().min(0).max(1).optional(),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  keyframes: KeyframesMapSchema.optional(),
};

export const TextStyleSchema = z.object({
  font: z.string().min(1).default('Inter'),
  size: z.number().positive().default(64),
  color: z.string().min(1).default('#ffffff'),
  weight: z.enum(['normal', 'medium', 'semibold', 'bold']).optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  lineHeight: z.number().positive().optional(),
  letterSpacing: z.number().finite().optional(),
});

export type TextStyle = z.infer<typeof TextStyleSchema>;

export const ShapeStyleSchema = z.object({
  fill: z.string().default('#3b82f6'),
  stroke: z.string().optional(),
  strokeWidth: z.number().min(0).optional(),
  cornerRadius: z.number().min(0).optional(),
  sides: z.number().int().min(3).max(12).optional(),
});

export type ShapeStyle = z.infer<typeof ShapeStyleSchema>;

export const TextLayerSchema = z.object({
  ...LayerBaseFields,
  type: z.literal('text'),
  text: z.string().default('Hello'),
  style: TextStyleSchema.default({ font: 'Inter', size: 64, color: '#ffffff' }),
});

export const ShapeLayerSchema = z.object({
  ...LayerBaseFields,
  type: z.literal('shape'),
  shape: z.enum(['rect', 'circle', 'ellipse', 'star', 'polygon', 'line']).default('rect'),
  width: z.number().positive().default(240),
  height: z.number().positive().default(160),
  style: ShapeStyleSchema.default({ fill: '#3b82f6' }),
});

export const ImageLayerSchema = z.object({
  ...LayerBaseFields,
  type: z.literal('image'),
  assetId: z.string().min(1),
  width: z.number().positive().default(400),
  height: z.number().positive().default(300),
  fit: z.enum(['cover', 'contain', 'fill']).default('contain'),
});

export const VideoLayerSchema = z.object({
  ...LayerBaseFields,
  type: z.literal('video'),
  assetId: z.string().min(1),
  width: z.number().positive().default(640),
  height: z.number().positive().default(360),
  trimIn: z.number().int().min(0).default(0),
  volume: z.number().min(0).max(1).default(1),
});

export const AudioLayerSchema = z.object({
  ...LayerBaseFields,
  type: z.literal('audio'),
  assetId: z.string().min(1),
  trimIn: z.number().int().min(0).default(0),
  volume: z.number().min(0).max(1).default(1),
});

export type TextLayer = z.infer<typeof TextLayerSchema>;
export type ShapeLayer = z.infer<typeof ShapeLayerSchema>;
export type ImageLayer = z.infer<typeof ImageLayerSchema>;
export type VideoLayer = z.infer<typeof VideoLayerSchema>;
export type AudioLayer = z.infer<typeof AudioLayerSchema>;

export interface GroupLayer {
  id: string;
  name?: string;
  type: 'group';
  start: number;
  end: number;
  x: number;
  y: number;
  width?: number;
  height?: number;
  scale: number;
  rotation: number;
  opacity: number;
  reveal?: number;
  visible: boolean;
  locked: boolean;
  keyframes?: KeyframesMap;
  children: Layer[];
}

export type Layer =
  | TextLayer
  | ShapeLayer
  | ImageLayer
  | VideoLayer
  | AudioLayer
  | GroupLayer;

export const LayerSchema: z.ZodType<Layer, z.ZodTypeDef, unknown> = z.lazy(() =>
  z.discriminatedUnion('type', [
    TextLayerSchema,
    ShapeLayerSchema,
    ImageLayerSchema,
    VideoLayerSchema,
    AudioLayerSchema,
    z.object({
      ...LayerBaseFields,
      type: z.literal('group'),
      children: z.array(LayerSchema).default([]),
    }),
  ]),
);

export const SceneSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  duration: z.number().int().min(1).default(150),
  background: z.string().default('#0f172a'),
  layers: z.array(LayerSchema).default([]),
});

export type Scene = z.infer<typeof SceneSchema>;

export const ProjectSizeSchema = z.object({
  w: z.number().int().min(64).max(7680).default(1920),
  h: z.number().int().min(64).max(4320).default(1080),
});

export const ProjectSchema = z
  .object({
    version: z.literal(1),
    revision: z.number().int().min(1).default(1),
    id: z.string().min(1).default('proj-default'),
    name: z.string().min(1).default('Untitled Studio Project'),
    fps: z.number().int().min(1).max(120).default(30),
    size: ProjectSizeSchema.default({ w: 1920, h: 1080 }),
    assets: z.record(z.string(), AssetSchema).default({}),
    scenes: z.array(SceneSchema).min(1),
  })
  .superRefine((project, ctx) => {
    const errors = validateProjectInvariants(project);
    for (const err of errors) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err,
      });
    }
  });

export type Project = z.infer<typeof ProjectSchema>;

export class UnsupportedProjectVersionError extends Error {
  readonly version: unknown;
  constructor(version: unknown) {
    super(`Unsupported project version: ${String(version)}. Only version 1 (and legacy v0) are supported.`);
    this.name = 'UnsupportedProjectVersionError';
    this.version = version;
  }
}

function collectLayerInvariants(
  layers: Layer[],
  assets: Record<string, Asset>,
  seenLayerIds: Set<string>,
  errors: string[],
): void {
  for (const layer of layers) {
    if (seenLayerIds.has(layer.id)) {
      errors.push(`Duplicate layer ID "${layer.id}" found in project.`);
    } else {
      seenLayerIds.add(layer.id);
    }

    if (layer.end <= layer.start) {
      errors.push(`Layer "${layer.id}" has invalid frame range (${layer.start}..${layer.end}).`);
    }

    if (layer.type === 'image' || layer.type === 'video' || layer.type === 'audio') {
      const asset = assets[layer.assetId];
      if (!asset) {
        errors.push(`Layer "${layer.id}" references missing asset "${layer.assetId}".`);
      } else if (asset.type !== layer.type) {
        errors.push(
          `Layer "${layer.id}" (${layer.type}) references asset "${layer.assetId}" of incompatible type (${asset.type}).`,
        );
      }
    }

    if (layer.type === 'group') {
      collectLayerInvariants(layer.children, assets, seenLayerIds, errors);
    }
  }
}

export function validateProjectInvariants(project: {
  assets: Record<string, Asset>;
  scenes: Scene[];
}): string[] {
  const errors: string[] = [];
  const seenSceneIds = new Set<string>();
  const seenLayerIds = new Set<string>();

  for (const scene of project.scenes) {
    if (seenSceneIds.has(scene.id)) {
      errors.push(`Duplicate scene ID "${scene.id}" found in project.`);
    } else {
      seenSceneIds.add(scene.id);
    }
    collectLayerInvariants(scene.layers, project.assets, seenLayerIds, errors);
  }

  return errors;
}

export function createId(prefix = 'id'): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${uuid}`;
}

export function createEmptyProject(name = 'Untitled Studio Project'): Project {
  return {
    version: 1,
    revision: 1,
    id: createId('proj'),
    name,
    fps: 30,
    size: { w: 1920, h: 1080 },
    assets: {},
    scenes: [
      {
        id: 's1',
        name: 'Scene 1',
        duration: 150,
        background: '#0f172a',
        layers: [],
      },
    ],
  };
}

export function upgradeProject(raw: unknown): Project {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Invalid project JSON: expected an object');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== undefined && obj.version !== 0 && obj.version !== 1) {
    throw new UnsupportedProjectVersionError(obj.version);
  }
  const normalized = {
    version: 1,
    revision: typeof obj.revision === 'number' && Number.isInteger(obj.revision) && obj.revision >= 1 ? obj.revision : 1,
    id: typeof obj.id === 'string' && obj.id ? obj.id : createId('proj'),
    name: typeof obj.name === 'string' && obj.name ? obj.name : 'Imported Project',
    fps: obj.fps === undefined ? 30 : obj.fps,
    size: obj.size === undefined ? { w: 1920, h: 1080 } : obj.size,
    assets: obj.assets === undefined ? {} : obj.assets,
    scenes:
      obj.scenes === undefined
        ? [{ id: 's1', name: 'Scene 1', duration: 150, background: '#0f172a', layers: [] }]
        : obj.scenes,
  };
  return ProjectSchema.parse(normalized);
}

export function findLayerInList(
  layers: Layer[],
  layerId: string,
): { layer: Layer; parentList: Layer[]; index: number; parentGroup?: GroupLayer } | null {
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (layer.id === layerId) {
      return { layer, parentList: layers, index: i };
    }
    if (layer.type === 'group') {
      const nested = findLayerInList(layer.children, layerId);
      if (nested) {
        return {
          ...nested,
          parentGroup: nested.parentGroup ?? layer,
        };
      }
    }
  }
  return null;
}

export function findLayerInProject(
  project: Project,
  layerId: string,
): { scene: Scene; layer: Layer; parentList: Layer[]; index: number; parentGroup?: GroupLayer } | null {
  for (const scene of project.scenes) {
    const found = findLayerInList(scene.layers, layerId);
    if (found) {
      return { scene, ...found };
    }
  }
  return null;
}

export function getLayerBounds(layer: Layer): { width: number; height: number } {
  if (layer.width && layer.height) {
    return { width: layer.width, height: layer.height };
  }
  if (layer.type === 'text') {
    const fontSize = layer.style.size;
    const lines = layer.text.split('\n');
    const maxChars = Math.max(1, ...lines.map((l) => l.length));
    const estWidth = Math.max(80, Math.round(maxChars * fontSize * 0.58));
    const estHeight = Math.max(fontSize * 1.2, Math.round(lines.length * fontSize * (layer.style.lineHeight ?? 1.2)));
    return { width: layer.width ?? estWidth, height: layer.height ?? estHeight };
  }
  if (layer.type === 'group') {
    if (layer.children.length === 0) {
      return { width: 200, height: 200 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const child of layer.children) {
      const b = getLayerBounds(child);
      minX = Math.min(minX, child.x);
      minY = Math.min(minY, child.y);
      maxX = Math.max(maxX, child.x + b.width * child.scale);
      maxY = Math.max(maxY, child.y + b.height * child.scale);
    }
    return {
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    };
  }
  return { width: layer.width ?? 240, height: layer.height ?? 160 };
}
