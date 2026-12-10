import {
  AlignmentSchema,
  AnimatablePropertySchema,
  auditSceneLayout,
  executeCommand,
  KeyframeSchema,
  NewLayerPropsSchema,
  PresetNameSchema,
  PresetOptionsSchema,
  UpdateLayerPropsSchema,
  type Command,
  type Layer,
  type Project,
} from '@studio/core';
import type { Patch } from 'immer';
import { z } from 'zod';

export interface StudioToolDefinition {
  name: string;
  description: string;
  parametersSchema: z.ZodTypeAny;
  jsonSchema: Record<string, unknown>;
}

export const TOOL_ARG_SCHEMAS = {
  get_project_summary: z.object({}).strict(),
  get_scene: z.object({
    sceneId: z.string().min(1),
  }),
  add_layer: z.object({
    sceneId: z.string().min(1),
    type: z.enum(['text', 'shape', 'image', 'video', 'audio', 'group']),
    props: NewLayerPropsSchema.default({}),
  }),
  update_layer: z.object({
    layerId: z.string().min(1),
    props: UpdateLayerPropsSchema,
  }),
  delete_layer: z.object({
    layerId: z.string().min(1),
  }),
  set_keyframes: z.object({
    layerId: z.string().min(1),
    property: AnimatablePropertySchema,
    keys: z.array(KeyframeSchema),
  }),
  clear_keyframes: z.object({
    layerId: z.string().min(1),
    property: AnimatablePropertySchema.optional(),
  }),
  apply_preset: z.object({
    layerId: z.string().min(1),
    preset: PresetNameSchema,
    options: PresetOptionsSchema.optional(),
  }),
  split_clip: z.object({
    layerId: z.string().min(1),
    frame: z.number().int().min(1),
  }),
  add_scene: z.object({
    name: z.string().min(1),
    duration: z.number().int().min(1).default(150),
    after: z.string().min(1).optional(),
  }),
  search_assets: z.object({
    query: z.string().default(''),
  }),
  align_layers: z.object({
    sceneId: z.string().min(1),
    layerIds: z.array(z.string().min(1)).min(1),
    alignment: AlignmentSchema,
    toCanvas: z.boolean().optional(),
  }),
  render_preview: z.object({
    sceneId: z.string().min(1),
    frame: z.number().int().min(0),
  }),
  audit_scene_layout: z.object({
    sceneId: z.string().min(1),
    frame: z.number().int().min(0).default(0),
  }),
} as const;

export const STUDIO_TOOLS: StudioToolDefinition[] = [
  {
    name: 'get_project_summary',
    description: 'Get the project size, fps, and scene list with durations and layer counts.',
    parametersSchema: TOOL_ARG_SCHEMAS.get_project_summary,
    jsonSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_scene',
    description: 'Inspect all layers of one scene by sceneId before editing.',
    parametersSchema: TOOL_ARG_SCHEMAS.get_scene,
    jsonSchema: {
      type: 'object',
      properties: {
        sceneId: { type: 'string', description: 'Scene ID (e.g., s1)' },
      },
      required: ['sceneId'],
    },
  },
  {
    name: 'add_layer',
    description: 'Create a text, shape, image, video, audio, or group layer in a scene.',
    parametersSchema: TOOL_ARG_SCHEMAS.add_layer,
    jsonSchema: {
      type: 'object',
      properties: {
        sceneId: { type: 'string' },
        type: { type: 'string', enum: ['text', 'shape', 'image', 'video', 'audio', 'group'] },
        props: {
          type: 'object',
          description:
            'Layer properties: name, x, y, width, height, start, end, scale, rotation, opacity, text, shape, assetId, style (font, size, color, align, fill, stroke, cornerRadius).',
        },
      },
      required: ['sceneId', 'type', 'props'],
    },
  },
  {
    name: 'update_layer',
    description: 'Move, resize, restyle, retime, or rename an existing layer.',
    parametersSchema: TOOL_ARG_SCHEMAS.update_layer,
    jsonSchema: {
      type: 'object',
      properties: {
        layerId: { type: 'string' },
        props: {
          type: 'object',
          description: 'Partial layer properties to update (x, y, width, height, scale, rotation, opacity, text, style, start, end, visible).',
        },
      },
      required: ['layerId', 'props'],
    },
  },
  {
    name: 'delete_layer',
    description: 'Remove a layer by layerId.',
    parametersSchema: TOOL_ARG_SCHEMAS.delete_layer,
    jsonSchema: {
      type: 'object',
      properties: {
        layerId: { type: 'string' },
      },
      required: ['layerId'],
    },
  },
  {
    name: 'set_keyframes',
    description: 'Animate a layer property with frame-based keyframes and optional easing.',
    parametersSchema: TOOL_ARG_SCHEMAS.set_keyframes,
    jsonSchema: {
      type: 'object',
      properties: {
        layerId: { type: 'string' },
        property: {
          type: 'string',
          enum: ['x', 'y', 'scale', 'rotation', 'opacity', 'width', 'height', 'reveal'],
        },
        keys: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              f: { type: 'integer', description: 'Frame number (integer)' },
              v: { type: 'number', description: 'Value at frame f' },
              ease: {
                type: 'string',
                enum: [
                  'linear',
                  'inQuad',
                  'outQuad',
                  'inOutQuad',
                  'inCubic',
                  'outCubic',
                  'inOutCubic',
                  'outBack',
                  'inOutSine',
                ],
              },
            },
            required: ['f', 'v'],
          },
        },
      },
      required: ['layerId', 'property', 'keys'],
    },
  },
  {
    name: 'apply_preset',
    description: 'Apply an animation preset (fade, slide, pop, typewriter) to a layer.',
    parametersSchema: TOOL_ARG_SCHEMAS.apply_preset,
    jsonSchema: {
      type: 'object',
      properties: {
        layerId: { type: 'string' },
        preset: { type: 'string', enum: ['fade', 'slide', 'pop', 'typewriter'] },
        options: {
          type: 'object',
          properties: {
            direction: { type: 'string', enum: ['left', 'right', 'up', 'down'] },
            durationFrames: { type: 'integer' },
            startFrame: { type: 'integer' },
          },
        },
      },
      required: ['layerId', 'preset'],
    },
  },
  {
    name: 'split_clip',
    description: 'Split a layer/clip into two at the specified frame.',
    parametersSchema: TOOL_ARG_SCHEMAS.split_clip,
    jsonSchema: {
      type: 'object',
      properties: {
        layerId: { type: 'string' },
        frame: { type: 'integer' },
      },
      required: ['layerId', 'frame'],
    },
  },
  {
    name: 'add_scene',
    description: 'Add a new scene to build multi-scene videos or designs.',
    parametersSchema: TOOL_ARG_SCHEMAS.add_scene,
    jsonSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        duration: { type: 'integer' },
        after: { type: 'string', description: 'Optional sceneId to insert after' },
      },
      required: ['name', 'duration'],
    },
  },
  {
    name: 'search_assets',
    description: 'Search uploaded/available media assets by name or type.',
    parametersSchema: TOOL_ARG_SCHEMAS.search_assets,
    jsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
      },
    },
  },
  {
    name: 'align_layers',
    description: 'Align one or more layers horizontally (left, center, right) or vertically (top, middle, bottom) to the canvas or selection bounds.',
    parametersSchema: TOOL_ARG_SCHEMAS.align_layers,
    jsonSchema: {
      type: 'object',
      properties: {
        sceneId: { type: 'string' },
        layerIds: { type: 'array', items: { type: 'string' } },
        alignment: { type: 'string', enum: ['left', 'center', 'right', 'top', 'middle', 'bottom'] },
        toCanvas: { type: 'boolean' },
      },
      required: ['sceneId', 'layerIds', 'alignment'],
    },
  },
  {
    name: 'render_preview',
    description: 'Render a preview image of a scene at a given frame so you can visually inspect your work.',
    parametersSchema: TOOL_ARG_SCHEMAS.render_preview,
    jsonSchema: {
      type: 'object',
      properties: {
        sceneId: { type: 'string' },
        frame: { type: 'integer' },
      },
      required: ['sceneId', 'frame'],
    },
  },
  {
    name: 'clear_keyframes',
    description: 'Clear keyframes for a specific property or all properties on a layer.',
    parametersSchema: TOOL_ARG_SCHEMAS.clear_keyframes,
    jsonSchema: {
      type: 'object',
      properties: {
        layerId: { type: 'string' },
        property: {
          type: 'string',
          enum: ['x', 'y', 'scale', 'rotation', 'opacity', 'width', 'height', 'reveal'],
        },
      },
      required: ['layerId'],
    },
  },
  {
    name: 'audit_scene_layout',
    description: 'Check a scene at a given frame for off-canvas layers or text outside the 5% safe margin.',
    parametersSchema: TOOL_ARG_SCHEMAS.audit_scene_layout,
    jsonSchema: {
      type: 'object',
      properties: {
        sceneId: { type: 'string' },
        frame: { type: 'integer' },
      },
      required: ['sceneId'],
    },
  },
];

export interface ToolCallInput {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolExecutionOutput {
  toolCallId: string;
  name: string;
  ok: boolean;
  result: unknown;
  imageDataUrl?: string;
  mutatingCommand?: Command;
  nextProject?: Project;
  patches?: Patch[];
  inversePatches?: Patch[];
  createdIds?: string[];
}

export type RenderPreviewHook = (
  project: Project,
  sceneId: string,
  frame: number,
) => Promise<{ imageDataUrl?: string; summary: string }>;

function summarizeLayer(layer: Layer): Record<string, unknown> {
  const base: Record<string, unknown> = {
    id: layer.id,
    name: layer.name,
    type: layer.type,
    start: layer.start,
    end: layer.end,
    x: layer.x,
    y: layer.y,
    width: layer.width,
    height: layer.height,
    scale: layer.scale,
    rotation: layer.rotation,
    opacity: layer.opacity,
    visible: layer.visible,
    keyframes: layer.keyframes ? Object.keys(layer.keyframes) : [],
  };
  if (layer.type === 'text') {
    base.text = layer.text;
    base.style = layer.style;
  } else if (layer.type === 'shape') {
    base.shape = layer.shape;
    base.style = layer.style;
  } else if (layer.type === 'image' || layer.type === 'video' || layer.type === 'audio') {
    base.assetId = layer.assetId;
  } else if (layer.type === 'group') {
    base.children = layer.children.map(summarizeLayer);
  }
  return base;
}

export async function executeStudioToolCall(
  project: Project,
  toolCall: ToolCallInput,
  hooks?: { renderPreview?: RenderPreviewHook },
): Promise<ToolExecutionOutput> {
  const schema = TOOL_ARG_SCHEMAS[toolCall.name as keyof typeof TOOL_ARG_SCHEMAS];
  if (!schema) {
    return {
      toolCallId: toolCall.id,
      name: toolCall.name,
      ok: false,
      result: { error: `Unknown tool: ${toolCall.name}` },
    };
  }

  const parsed = schema.safeParse(toolCall.args ?? {});
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'args'}: ${i.message}`).join('; ');
    return {
      toolCallId: toolCall.id,
      name: toolCall.name,
      ok: false,
      result: { error: `Validation failed: ${msg}` },
    };
  }

  const args = parsed.data as Record<string, unknown>;

  switch (toolCall.name) {
    case 'get_project_summary': {
      return {
        toolCallId: toolCall.id,
        name: toolCall.name,
        ok: true,
        result: {
          name: project.name,
          fps: project.fps,
          size: project.size,
          assetCount: Object.keys(project.assets).length,
          scenes: project.scenes.map((s) => ({
            id: s.id,
            name: s.name,
            duration: s.duration,
            background: s.background,
            layerCount: s.layers.length,
          })),
        },
      };
    }

    case 'get_scene': {
      const scene = project.scenes.find((s) => s.id === args.sceneId);
      if (!scene) {
        return {
          toolCallId: toolCall.id,
          name: toolCall.name,
          ok: false,
          result: { error: `Scene not found: ${args.sceneId}` },
        };
      }
      return {
        toolCallId: toolCall.id,
        name: toolCall.name,
        ok: true,
        result: {
          id: scene.id,
          name: scene.name,
          duration: scene.duration,
          background: scene.background,
          layers: scene.layers.map(summarizeLayer),
        },
      };
    }

    case 'search_assets': {
      const q = String(args.query ?? '').trim().toLowerCase();
      const assets = Object.values(project.assets).filter(
        (a) =>
          !q ||
          a.name.toLowerCase().includes(q) ||
          a.type.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q),
      );
      return {
        toolCallId: toolCall.id,
        name: toolCall.name,
        ok: true,
        result: {
          assets: assets.map((a) => ({
            id: a.id,
            name: a.name,
            type: a.type,
            width: a.width,
            height: a.height,
            frames: a.frames,
          })),
        },
      };
    }

    case 'render_preview': {
      const sceneId = String(args.sceneId);
      const frame = Number(args.frame);
      const scene = project.scenes.find((s) => s.id === sceneId);
      if (!scene) {
        return {
          toolCallId: toolCall.id,
          name: toolCall.name,
          ok: false,
          result: { error: `Scene not found: ${sceneId}` },
        };
      }
      if (hooks?.renderPreview) {
        try {
          const preview = await hooks.renderPreview(project, sceneId, frame);
          if (!preview.imageDataUrl) {
            return {
              toolCallId: toolCall.id,
              name: toolCall.name,
              ok: false,
              result: { error: 'Preview capture returned no image.' },
            };
          }
          return {
            toolCallId: toolCall.id,
            name: toolCall.name,
            ok: true,
            imageDataUrl: preview.imageDataUrl,
            result: {
              sceneId,
              frame,
              summary: preview.summary,
              hasImage: true,
            },
          };
        } catch (err) {
          return {
            toolCallId: toolCall.id,
            name: toolCall.name,
            ok: false,
            result: {
              error: err instanceof Error ? err.message : 'Preview capture failed',
            },
          };
        }
      }
      return {
        toolCallId: toolCall.id,
        name: toolCall.name,
        ok: true,
        result: {
          sceneId,
          frame,
          summary: `Scene "${scene.name}" (${project.size.w}x${project.size.h}) at frame ${frame} has ${scene.layers.length} layer(s).`,
        },
      };
    }

    case 'audit_scene_layout': {
      const sceneId = String(args.sceneId);
      const frame = Number(args.frame ?? 0);
      try {
        const audit = auditSceneLayout(project, sceneId, frame);
        return {
          toolCallId: toolCall.id,
          name: toolCall.name,
          ok: true,
          result: audit,
        };
      } catch (err) {
        return {
          toolCallId: toolCall.id,
          name: toolCall.name,
          ok: false,
          result: { error: err instanceof Error ? err.message : String(err) },
        };
      }
    }

    default: {
      const command = mapToolToCommand(toolCall.name, args);
      if (!command) {
        return {
          toolCallId: toolCall.id,
          name: toolCall.name,
          ok: false,
          result: { error: `Could not map tool ${toolCall.name} to command` },
        };
      }
      const res = executeCommand(project, command);
      if (!res.ok) {
        return {
          toolCallId: toolCall.id,
          name: toolCall.name,
          ok: false,
          result: { error: res.error },
        };
      }
      return {
        toolCallId: toolCall.id,
        name: toolCall.name,
        ok: true,
        result: {
          summary: res.summary,
          createdIds: res.createdIds,
        },
        mutatingCommand: command,
        nextProject: res.project,
        patches: res.patches,
        inversePatches: res.inversePatches,
        createdIds: res.createdIds,
      };
    }
  }
}

function mapToolToCommand(name: string, args: Record<string, unknown>): Command | null {
  switch (name) {
    case 'add_layer':
      return {
        type: 'add_layer',
        sceneId: String(args.sceneId),
        layerType: args.type as 'text' | 'shape' | 'image' | 'video' | 'audio' | 'group',
        props: (args.props ?? {}) as Record<string, unknown>,
      };
    case 'update_layer':
      return {
        type: 'update_layer',
        layerId: String(args.layerId),
        props: (args.props ?? {}) as Record<string, unknown>,
      };
    case 'delete_layer':
      return {
        type: 'delete_layer',
        layerId: String(args.layerId),
      };
    case 'set_keyframes':
      return {
        type: 'set_keyframes',
        layerId: String(args.layerId),
        property: args.property as 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'width' | 'height' | 'reveal',
        keys: args.keys as Array<{ f: number; v: number }>,
      };
    case 'clear_keyframes':
      return {
        type: 'clear_keyframes',
        layerId: String(args.layerId),
        property: args.property as
          | 'x'
          | 'y'
          | 'scale'
          | 'rotation'
          | 'opacity'
          | 'width'
          | 'height'
          | 'reveal'
          | undefined,
      };
    case 'apply_preset':
      return {
        type: 'apply_preset',
        layerId: String(args.layerId),
        preset: args.preset as 'fade' | 'slide' | 'pop' | 'typewriter',
        options: args.options as Record<string, unknown> | undefined,
      };
    case 'split_clip':
      return {
        type: 'split_clip',
        layerId: String(args.layerId),
        frame: Number(args.frame),
      };
    case 'add_scene':
      return {
        type: 'add_scene',
        name: String(args.name),
        duration: Number(args.duration),
        afterSceneId: args.after ? String(args.after) : undefined,
      };
    case 'align_layers':
      return {
        type: 'align_layers',
        sceneId: String(args.sceneId),
        layerIds: args.layerIds as string[],
        alignment: args.alignment as 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom',
        toCanvas: args.toCanvas as boolean | undefined,
      };
    default:
      return null;
  }
}
