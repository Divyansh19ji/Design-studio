import { current, enablePatches, isDraft, produceWithPatches, type Patch } from 'immer';
import { z } from 'zod';
import { sortKeyframes } from './interpolation.js';
import { buildPresetKeyframes, PresetNameSchema, PresetOptionsSchema } from './presets.js';
import {
  AnimatablePropertySchema,
  AssetSchema,
  createId,
  findLayerInList,
  findLayerInProject,
  getLayerBounds,
  KeyframeSchema,
  KeyframesMapSchema,
  LayerSchema,
  ProjectSizeSchema,
  ShapeStyleSchema,
  TextStyleSchema,
  validateProjectInvariants,
  type GroupLayer,
  type Keyframe,
  type Layer,
  type Project,
  type Scene,
} from './schema.js';

enablePatches();

export const NewLayerPropsSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().optional(),
  start: z.number().int().min(0).optional(),
  end: z.number().int().min(1).optional(),
  x: z.number().finite().optional(),
  y: z.number().finite().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  scale: z.number().finite().optional(),
  rotation: z.number().finite().optional(),
  opacity: z.number().min(0).max(1).optional(),
  reveal: z.number().min(0).max(1).optional(),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
  keyframes: KeyframesMapSchema.optional(),
  // Type-specific fields
  text: z.string().optional(),
  style: z.record(z.unknown()).optional(),
  shape: z.enum(['rect', 'circle', 'ellipse', 'star', 'polygon', 'line']).optional(),
  assetId: z.string().min(1).optional(),
  fit: z.enum(['cover', 'contain', 'fill']).optional(),
  trimIn: z.number().int().min(0).optional(),
  volume: z.number().min(0).max(1).optional(),
  children: z.array(LayerSchema).optional(),
});

export type NewLayerProps = z.infer<typeof NewLayerPropsSchema>;

export const UpdateLayerPropsSchema = z.object({
  name: z.string().optional(),
  start: z.number().int().min(0).optional(),
  end: z.number().int().min(1).optional(),
  x: z.number().finite().optional(),
  y: z.number().finite().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  scale: z.number().finite().optional(),
  rotation: z.number().finite().optional(),
  opacity: z.number().min(0).max(1).optional(),
  reveal: z.number().min(0).max(1).optional(),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
  text: z.string().optional(),
  shape: z.enum(['rect', 'circle', 'ellipse', 'star', 'polygon', 'line']).optional(),
  style: z.record(z.unknown()).optional(),
  fit: z.enum(['cover', 'contain', 'fill']).optional(),
  trimIn: z.number().int().min(0).optional(),
  volume: z.number().min(0).max(1).optional(),
});

export type UpdateLayerProps = z.infer<typeof UpdateLayerPropsSchema>;

export const AlignmentSchema = z.enum(['left', 'center', 'right', 'top', 'middle', 'bottom']);
export type Alignment = z.infer<typeof AlignmentSchema>;

export const BaseCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('add_layer'),
    sceneId: z.string().min(1),
    layerType: z.enum(['text', 'shape', 'image', 'video', 'audio', 'group']),
    props: NewLayerPropsSchema.default({}),
    index: z.number().int().min(0).optional(),
  }),
  z.object({
    type: z.literal('update_layer'),
    layerId: z.string().min(1),
    props: UpdateLayerPropsSchema,
  }),
  z.object({
    type: z.literal('delete_layer'),
    layerId: z.string().min(1),
  }),
  z.object({
    type: z.literal('duplicate_layer'),
    layerId: z.string().min(1),
    newLayerId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('reorder_layer'),
    sceneId: z.string().min(1),
    layerId: z.string().min(1),
    toIndex: z.number().int().min(0),
  }),
  z.object({
    type: z.literal('align_layers'),
    sceneId: z.string().min(1),
    layerIds: z.array(z.string().min(1)).min(1),
    alignment: AlignmentSchema,
    toCanvas: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('group_layers'),
    sceneId: z.string().min(1),
    layerIds: z.array(z.string().min(1)).min(2),
    groupId: z.string().min(1).optional(),
    name: z.string().optional(),
  }),
  z.object({
    type: z.literal('ungroup_layer'),
    sceneId: z.string().min(1),
    groupId: z.string().min(1),
  }),
  z.object({
    type: z.literal('set_keyframes'),
    layerId: z.string().min(1),
    property: AnimatablePropertySchema,
    keys: z.array(KeyframeSchema),
  }),
  z.object({
    type: z.literal('clear_keyframes'),
    layerId: z.string().min(1),
    property: AnimatablePropertySchema.optional(),
  }),
  z.object({
    type: z.literal('apply_preset'),
    layerId: z.string().min(1),
    preset: PresetNameSchema,
    options: PresetOptionsSchema.optional(),
  }),
  z.object({
    type: z.literal('split_clip'),
    layerId: z.string().min(1),
    frame: z.number().int().min(1),
    secondLayerId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('shift_clip'),
    layerId: z.string().min(1),
    deltaFrames: z.number().int(),
  }),
  z.object({
    type: z.literal('add_scene'),
    name: z.string().min(1),
    duration: z.number().int().min(1).default(150),
    afterSceneId: z.string().min(1).optional(),
    sceneId: z.string().min(1).optional(),
    background: z.string().optional(),
  }),
  z.object({
    type: z.literal('update_scene'),
    sceneId: z.string().min(1),
    props: z.object({
      name: z.string().min(1).optional(),
      duration: z.number().int().min(1).optional(),
      background: z.string().optional(),
    }),
  }),
  z.object({
    type: z.literal('delete_scene'),
    sceneId: z.string().min(1),
  }),
  z.object({
    type: z.literal('add_asset'),
    asset: AssetSchema,
  }),
  z.object({
    type: z.literal('update_project'),
    props: z.object({
      name: z.string().min(1).optional(),
      fps: z.number().int().min(1).max(120).optional(),
      size: ProjectSizeSchema.optional(),
    }),
  }),
]);

export type BaseCommand = z.infer<typeof BaseCommandSchema>;

export type Command =
  | BaseCommand
  | {
      type: 'batch';
      label?: string;
      commands: Command[];
    };

export const CommandSchema: z.ZodType<Command, z.ZodTypeDef, unknown> = z.lazy(() =>
  z.union([
    BaseCommandSchema,
    z.object({
      type: z.literal('batch'),
      label: z.string().optional(),
      commands: z.array(CommandSchema).min(1),
    }),
  ]),
);

export interface CommandSuccess {
  ok: true;
  project: Project;
  patches: Patch[];
  inversePatches: Patch[];
  createdIds: string[];
  summary: string;
}

export interface CommandFailure {
  ok: false;
  error: string;
}

export type CommandResult = CommandSuccess | CommandFailure;

function cloneLayerWithFreshIds(layer: Layer, explicitId?: string): Layer {
  const plain = isDraft(layer) ? current(layer) : layer;
  const newId = explicitId ?? createId(plain.type);
  if (plain.type === 'group') {
    return {
      ...structuredClone(plain),
      id: newId,
      name: plain.name ? `${plain.name} Copy` : 'Group Copy',
      children: plain.children.map((child) => cloneLayerWithFreshIds(child)),
    };
  }
  return {
    ...structuredClone(plain),
    id: newId,
    name: plain.name ? `${plain.name} Copy` : undefined,
  };
}

function buildLayerFromProps(
  layerType: 'text' | 'shape' | 'image' | 'video' | 'audio' | 'group',
  props: NewLayerProps,
  scene: Scene,
  project: Project,
): Layer {
  const id = props.id ?? createId(layerType);
  const start = props.start ?? 0;
  const end = Math.max(start + 1, props.end ?? scene.duration);
  const centerX = Math.round(project.size.w / 2);
  const centerY = Math.round(project.size.h / 2);

  const base = {
    id,
    name: props.name,
    start,
    end,
    x: props.x ?? Math.max(40, centerX - 160),
    y: props.y ?? Math.max(40, centerY - 60),
    width: props.width,
    height: props.height,
    scale: props.scale ?? 1,
    rotation: props.rotation ?? 0,
    opacity: props.opacity ?? 1,
    reveal: props.reveal,
    visible: props.visible ?? true,
    locked: props.locked ?? false,
    keyframes: props.keyframes,
  };

  switch (layerType) {
    case 'text': {
      const style = TextStyleSchema.parse({
        font: 'Inter',
        size: 64,
        color: '#ffffff',
        ...(props.style ?? {}),
      });
      return {
        ...base,
        type: 'text',
        text: props.text ?? 'Double-click to edit',
        style,
      };
    }
    case 'shape': {
      const style = ShapeStyleSchema.parse({
        fill: '#3b82f6',
        cornerRadius: props.shape === 'rect' || !props.shape ? 16 : 0,
        ...(props.style ?? {}),
      });
      return {
        ...base,
        type: 'shape',
        shape: props.shape ?? 'rect',
        width: props.width ?? 280,
        height: props.height ?? 180,
        style,
      };
    }
    case 'image': {
      if (!props.assetId) {
        throw new Error('Image layer requires props.assetId');
      }
      const asset = project.assets[props.assetId];
      if (!asset) {
        throw new Error(`Asset not found: ${props.assetId}`);
      }
      if (asset.type !== 'image') {
        throw new Error(`Asset "${props.assetId}" is type "${asset.type}", expected "image"`);
      }
      return {
        ...base,
        type: 'image',
        assetId: props.assetId,
        width: props.width ?? 480,
        height: props.height ?? 320,
        fit: props.fit ?? 'contain',
      };
    }
    case 'video': {
      if (!props.assetId) {
        throw new Error('Video layer requires props.assetId');
      }
      const asset = project.assets[props.assetId];
      if (!asset) {
        throw new Error(`Asset not found: ${props.assetId}`);
      }
      if (asset.type !== 'video') {
        throw new Error(`Asset "${props.assetId}" is type "${asset.type}", expected "video"`);
      }
      return {
        ...base,
        type: 'video',
        assetId: props.assetId,
        width: props.width ?? 640,
        height: props.height ?? 360,
        trimIn: props.trimIn ?? 0,
        volume: props.volume ?? 1,
      };
    }
    case 'audio': {
      if (!props.assetId) {
        throw new Error('Audio layer requires props.assetId');
      }
      const asset = project.assets[props.assetId];
      if (!asset) {
        throw new Error(`Asset not found: ${props.assetId}`);
      }
      if (asset.type !== 'audio') {
        throw new Error(`Asset "${props.assetId}" is type "${asset.type}", expected "audio"`);
      }
      return {
        ...base,
        type: 'audio',
        assetId: props.assetId,
        trimIn: props.trimIn ?? 0,
        volume: props.volume ?? 1,
      };
    }
    case 'group': {
      return {
        ...base,
        type: 'group',
        children: props.children ?? [],
      };
    }
  }
}

function offsetPositionKeyframes(
  keyframes: Layer['keyframes'],
  dx: number,
  dy: number,
  scaleFactor = 1,
): Layer['keyframes'] {
  if (!keyframes) return undefined;
  const next = { ...keyframes };
  if (next.x) {
    next.x = next.x.map((k: Keyframe) => ({ ...k, v: Math.round(k.v * scaleFactor + dx) }));
  }
  if (next.y) {
    next.y = next.y.map((k: Keyframe) => ({ ...k, v: Math.round(k.v * scaleFactor + dy) }));
  }
  return next;
}

function shiftLayerKeyframesTime(keyframes: Layer['keyframes'], deltaFrames: number): Layer['keyframes'] {
  if (!keyframes || deltaFrames === 0) return keyframes;
  const next: NonNullable<Layer['keyframes']> = {};
  for (const [prop, keys] of Object.entries(keyframes)) {
    if (keys) {
      next[prop as keyof NonNullable<Layer['keyframes']>] = keys.map((k) => ({
        ...k,
        f: Math.max(0, k.f + deltaFrames),
      }));
    }
  }
  return next;
}

function applySingleCommand(draft: Project, cmd: Command, createdIds: string[], summaries: string[]): void {
  switch (cmd.type) {
    case 'batch': {
      for (const sub of cmd.commands) {
        applySingleCommand(draft, sub, createdIds, summaries);
      }
      if (cmd.label) {
        summaries.push(cmd.label);
      }
      return;
    }

    case 'add_layer': {
      const scene = draft.scenes.find((s) => s.id === cmd.sceneId);
      if (!scene) throw new Error(`Scene not found: ${cmd.sceneId}`);
      if (cmd.props.id && findLayerInProject(draft, cmd.props.id)) {
        throw new Error(`Layer ID already exists: ${cmd.props.id}`);
      }
      const layer = buildLayerFromProps(cmd.layerType, cmd.props, scene, draft);
      if (cmd.index !== undefined && cmd.index <= scene.layers.length) {
        scene.layers.splice(cmd.index, 0, layer);
      } else {
        scene.layers.push(layer);
      }
      createdIds.push(layer.id);
      summaries.push(`Added ${layer.type} layer "${layer.name ?? layer.id}"`);
      return;
    }

    case 'update_layer': {
      const found = findLayerInProject(draft, cmd.layerId);
      if (!found) throw new Error(`Layer not found: ${cmd.layerId}`);
      const { layer } = found;
      const { style, ...rest } = cmd.props;

      Object.assign(layer, rest);
      if (layer.end <= layer.start) {
        layer.end = layer.start + 1;
      }
      if (style) {
        if (layer.type === 'text') {
          layer.style = TextStyleSchema.parse({ ...layer.style, ...style });
        } else if (layer.type === 'shape') {
          layer.style = ShapeStyleSchema.parse({ ...layer.style, ...style });
        }
      }
      summaries.push(`Updated layer "${layer.name ?? layer.id}"`);
      return;
    }

    case 'delete_layer': {
      const found = findLayerInProject(draft, cmd.layerId);
      if (!found) throw new Error(`Layer not found: ${cmd.layerId}`);
      found.parentList.splice(found.index, 1);
      summaries.push(`Deleted layer "${found.layer.name ?? cmd.layerId}"`);
      return;
    }

    case 'duplicate_layer': {
      const found = findLayerInProject(draft, cmd.layerId);
      if (!found) throw new Error(`Layer not found: ${cmd.layerId}`);
      const copy = cloneLayerWithFreshIds(found.layer, cmd.newLayerId);
      copy.x += 24;
      copy.y += 24;
      found.parentList.splice(found.index + 1, 0, copy);
      createdIds.push(copy.id);
      summaries.push(`Duplicated layer "${found.layer.name ?? cmd.layerId}"`);
      return;
    }

    case 'reorder_layer': {
      const scene = draft.scenes.find((s) => s.id === cmd.sceneId);
      if (!scene) throw new Error(`Scene not found: ${cmd.sceneId}`);
      const idx = scene.layers.findIndex((l) => l.id === cmd.layerId);
      if (idx === -1) throw new Error(`Top-level layer not found in scene ${cmd.sceneId}: ${cmd.layerId}`);
      const [item] = scene.layers.splice(idx, 1);
      const bounded = Math.max(0, Math.min(scene.layers.length, cmd.toIndex));
      scene.layers.splice(bounded, 0, item);
      summaries.push(`Reordered layer "${item.name ?? item.id}"`);
      return;
    }

    case 'align_layers': {
      const scene = draft.scenes.find((s) => s.id === cmd.sceneId);
      if (!scene) throw new Error(`Scene not found: ${cmd.sceneId}`);

      const targets = cmd.layerIds
        .map((id) => findLayerInList(scene.layers, id)?.layer)
        .filter((l): l is Layer => Boolean(l));
      if (targets.length === 0) {
        throw new Error('No matching layers found to align');
      }

      const alignToCanvas = cmd.toCanvas ?? targets.length === 1;
      let refMinX = 0;
      let refMinY = 0;
      let refMaxX = draft.size.w;
      let refMaxY = draft.size.h;

      if (!alignToCanvas) {
        refMinX = Infinity;
        refMinY = Infinity;
        refMaxX = -Infinity;
        refMaxY = -Infinity;
        for (const t of targets) {
          const b = getLayerBounds(t);
          refMinX = Math.min(refMinX, t.x);
          refMinY = Math.min(refMinY, t.y);
          refMaxX = Math.max(refMaxX, t.x + b.width * t.scale);
          refMaxY = Math.max(refMaxY, t.y + b.height * t.scale);
        }
      }

      const refCenterX = (refMinX + refMaxX) / 2;
      const refCenterY = (refMinY + refMaxY) / 2;

      for (const layer of targets) {
        const b = getLayerBounds(layer);
        const w = b.width * layer.scale;
        const h = b.height * layer.scale;
        switch (cmd.alignment) {
          case 'left':
            layer.x = Math.round(refMinX);
            break;
          case 'center':
            layer.x = Math.round(refCenterX - w / 2);
            break;
          case 'right':
            layer.x = Math.round(refMaxX - w);
            break;
          case 'top':
            layer.y = Math.round(refMinY);
            break;
          case 'middle':
            layer.y = Math.round(refCenterY - h / 2);
            break;
          case 'bottom':
            layer.y = Math.round(refMaxY - h);
            break;
        }
      }
      summaries.push(`Aligned ${targets.length} layer(s) (${cmd.alignment})`);
      return;
    }

    case 'group_layers': {
      const scene = draft.scenes.find((s) => s.id === cmd.sceneId);
      if (!scene) throw new Error(`Scene not found: ${cmd.sceneId}`);
      const selected: Layer[] = [];
      const indices: number[] = [];
      for (const id of cmd.layerIds) {
        const idx = scene.layers.findIndex((l) => l.id === id);
        if (idx === -1) throw new Error(`Top-level layer not found in scene ${cmd.sceneId}: ${id}`);
        indices.push(idx);
      }
      const insertAt = Math.min(...indices);
      const idSet = new Set(cmd.layerIds);
      const remaining: Layer[] = [];
      for (const l of scene.layers) {
        if (idSet.has(l.id)) {
          selected.push(l);
        } else {
          remaining.push(l);
        }
      }

      let minX = Infinity;
      let minY = Infinity;
      let minStart = Infinity;
      let maxEnd = 1;
      for (const l of selected) {
        minX = Math.min(minX, l.x);
        minY = Math.min(minY, l.y);
        minStart = Math.min(minStart, l.start);
        maxEnd = Math.max(maxEnd, l.end);
      }

      const groupChildren = selected.map((l) => {
        const plain = isDraft(l) ? current(l) : l;
        return {
          ...structuredClone(plain),
          x: plain.x - minX,
          y: plain.y - minY,
          keyframes: offsetPositionKeyframes(plain.keyframes, -minX, -minY, 1),
        };
      });

      const groupId = cmd.groupId ?? createId('group');
      const group: GroupLayer = {
        id: groupId,
        name: cmd.name ?? 'Group',
        type: 'group',
        start: Number.isFinite(minStart) ? minStart : 0,
        end: Math.max(1, maxEnd),
        x: Number.isFinite(minX) ? minX : 0,
        y: Number.isFinite(minY) ? minY : 0,
        scale: 1,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        children: groupChildren,
      };
      remaining.splice(Math.min(insertAt, remaining.length), 0, group);
      scene.layers = remaining;
      createdIds.push(groupId);
      summaries.push(`Grouped ${selected.length} layers into "${group.name}"`);
      return;
    }

    case 'ungroup_layer': {
      const scene = draft.scenes.find((s) => s.id === cmd.sceneId);
      if (!scene) throw new Error(`Scene not found: ${cmd.sceneId}`);
      const idx = scene.layers.findIndex((l) => l.id === cmd.groupId && l.type === 'group');
      if (idx === -1) throw new Error(`Group not found: ${cmd.groupId}`);
      const group = scene.layers[idx] as GroupLayer;
      const rad = (group.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const restored = group.children.map((child) => {
        const plain = isDraft(child) ? current(child) : child;
        const sx = plain.x * group.scale;
        const sy = plain.y * group.scale;
        const nextX = Math.round(group.x + sx * cos - sy * sin);
        const nextY = Math.round(group.y + sx * sin + sy * cos);
        return {
          ...structuredClone(plain),
          x: nextX,
          y: nextY,
          scale: Number((plain.scale * group.scale).toFixed(3)),
          rotation: plain.rotation + group.rotation,
          opacity: Number((plain.opacity * group.opacity).toFixed(3)),
          keyframes:
            group.rotation === 0
              ? offsetPositionKeyframes(plain.keyframes, group.x, group.y, group.scale)
              : plain.keyframes,
        };
      });
      scene.layers.splice(idx, 1, ...restored);
      summaries.push(`Ungrouped "${group.name ?? group.id}"`);
      return;
    }

    case 'set_keyframes': {
      const found = findLayerInProject(draft, cmd.layerId);
      if (!found) throw new Error(`Layer not found: ${cmd.layerId}`);
      const { layer } = found;
      if (!layer.keyframes) {
        layer.keyframes = {};
      }
      if (cmd.keys.length === 0) {
        delete layer.keyframes[cmd.property];
      } else {
        layer.keyframes[cmd.property] = sortKeyframes(cmd.keys);
      }
      summaries.push(`Set ${cmd.keys.length} keyframe(s) on "${layer.name ?? layer.id}".${cmd.property}`);
      return;
    }

    case 'clear_keyframes': {
      const found = findLayerInProject(draft, cmd.layerId);
      if (!found) throw new Error(`Layer not found: ${cmd.layerId}`);
      const { layer } = found;
      if (layer.keyframes) {
        if (cmd.property) {
          delete layer.keyframes[cmd.property];
          summaries.push(`Cleared "${cmd.property}" keyframes on "${layer.name ?? layer.id}"`);
        } else {
          delete layer.keyframes;
          summaries.push(`Cleared all keyframes on "${layer.name ?? layer.id}"`);
        }
      } else {
        summaries.push(`No keyframes to clear on "${layer.name ?? layer.id}"`);
      }
      return;
    }

    case 'apply_preset': {
      const found = findLayerInProject(draft, cmd.layerId);
      if (!found) throw new Error(`Layer not found: ${cmd.layerId}`);
      const { layer } = found;
      const presetMap = buildPresetKeyframes(layer, cmd.preset, {
        ...cmd.options,
        canvasSize: cmd.options?.canvasSize ?? draft.size,
      });
      layer.keyframes = {
        ...(layer.keyframes ?? {}),
        ...presetMap,
      };
      summaries.push(`Applied "${cmd.preset}" preset to "${layer.name ?? layer.id}"`);
      return;
    }

    case 'split_clip': {
      const found = findLayerInProject(draft, cmd.layerId);
      if (!found) throw new Error(`Layer not found: ${cmd.layerId}`);
      const { layer, parentList, index } = found;
      if (cmd.frame <= layer.start || cmd.frame >= layer.end) {
        throw new Error(
          `Split frame ${cmd.frame} must be strictly between layer start (${layer.start}) and end (${layer.end})`,
        );
      }

      const originalEnd = layer.end;
      const splitOffset = cmd.frame - layer.start;
      layer.end = cmd.frame;

      const rightHalf = cloneLayerWithFreshIds(layer, cmd.secondLayerId);
      rightHalf.name = layer.name ? `${layer.name} (Part 2)` : undefined;
      rightHalf.start = cmd.frame;
      rightHalf.end = originalEnd;
      if (
        (layer.type === 'video' || layer.type === 'audio') &&
        (rightHalf.type === 'video' || rightHalf.type === 'audio')
      ) {
        rightHalf.trimIn = layer.trimIn + splitOffset;
      }

      parentList.splice(index + 1, 0, rightHalf);
      createdIds.push(rightHalf.id);
      summaries.push(`Split "${layer.name ?? layer.id}" at frame ${cmd.frame}`);
      return;
    }

    case 'shift_clip': {
      const found = findLayerInProject(draft, cmd.layerId);
      if (!found) throw new Error(`Layer not found: ${cmd.layerId}`);
      const { layer, scene } = found;
      const clipLength = layer.end - layer.start;
      const maxStart = Math.max(0, scene.duration - clipLength);
      const clampedStart = Math.max(0, Math.min(maxStart, layer.start + cmd.deltaFrames));
      const actualDelta = clampedStart - layer.start;
      if (actualDelta !== 0) {
        layer.start = clampedStart;
        layer.end = clampedStart + clipLength;
        layer.keyframes = shiftLayerKeyframesTime(layer.keyframes, actualDelta);
      }
      summaries.push(`Shifted "${layer.name ?? layer.id}" by ${actualDelta} frame(s)`);
      return;
    }

    case 'add_scene': {
      const id = cmd.sceneId ?? createId('scene');
      if (draft.scenes.some((s) => s.id === id)) {
        throw new Error(`Scene ID already exists: ${id}`);
      }
      const newScene: Scene = {
        id,
        name: cmd.name,
        duration: cmd.duration,
        background: cmd.background ?? '#0f172a',
        layers: [],
      };
      if (cmd.afterSceneId) {
        const afterIdx = draft.scenes.findIndex((s) => s.id === cmd.afterSceneId);
        if (afterIdx === -1) throw new Error(`afterSceneId not found: ${cmd.afterSceneId}`);
        draft.scenes.splice(afterIdx + 1, 0, newScene);
      } else {
        draft.scenes.push(newScene);
      }
      createdIds.push(id);
      summaries.push(`Added scene "${cmd.name}" (${cmd.duration} frames)`);
      return;
    }

    case 'update_scene': {
      const scene = draft.scenes.find((s) => s.id === cmd.sceneId);
      if (!scene) throw new Error(`Scene not found: ${cmd.sceneId}`);
      Object.assign(scene, cmd.props);
      summaries.push(`Updated scene "${scene.name}"`);
      return;
    }

    case 'delete_scene': {
      if (draft.scenes.length <= 1) {
        throw new Error('Cannot delete the only remaining scene');
      }
      const idx = draft.scenes.findIndex((s) => s.id === cmd.sceneId);
      if (idx === -1) throw new Error(`Scene not found: ${cmd.sceneId}`);
      const [removed] = draft.scenes.splice(idx, 1);
      summaries.push(`Deleted scene "${removed.name}"`);
      return;
    }

    case 'add_asset': {
      draft.assets[cmd.asset.id] = cmd.asset;
      createdIds.push(cmd.asset.id);
      summaries.push(`Added asset "${cmd.asset.name}"`);
      return;
    }

    case 'update_project': {
      if (cmd.props.name !== undefined) draft.name = cmd.props.name;
      if (cmd.props.fps !== undefined) draft.fps = cmd.props.fps;
      if (cmd.props.size !== undefined) draft.size = cmd.props.size;
      summaries.push('Updated project settings');
      return;
    }
  }
}

export function executeCommand(project: Project, rawCommand: unknown): CommandResult {
  const parsed = CommandSchema.safeParse(rawCommand);
  if (!parsed.success) {
    const issueMsg = parsed.error.issues
      .map((i) => `${i.path.join('.') || 'command'}: ${i.message}`)
      .join('; ');
    return { ok: false, error: `Invalid command: ${issueMsg}` };
  }

  const createdIds: string[] = [];
  const summaries: string[] = [];

  try {
    const [nextProject, patches, inversePatches] = produceWithPatches(project, (draft) => {
      applySingleCommand(draft, parsed.data, createdIds, summaries);
      draft.revision = (draft.revision ?? 1) + 1;
      const invariantErrors = validateProjectInvariants(draft);
      if (invariantErrors.length > 0) {
        throw new Error(invariantErrors[0]);
      }
    });

    return {
      ok: true,
      project: nextProject,
      patches,
      inversePatches,
      createdIds,
      summary: summaries.join('; '),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
