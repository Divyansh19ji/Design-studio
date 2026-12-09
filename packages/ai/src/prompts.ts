import type { Project } from '@studio/core';

export const STARTER_SYSTEM_PROMPT = `You are an assistant inside a design and video editor.
Change the project only by calling the provided tools.
Read the scene before editing it. Use existing layer IDs.
Time is in frames; the project fps is given in context.
"This" or "it" means the selected layer.
Keep text inside a 5% safe margin.
Ask before deleting many layers or replacing a scene.
After editing, say briefly what changed.`;

export interface ChatContextInput {
  project: Project;
  activeSceneId: string;
  selectedLayerIds: string[];
  currentFrame: number;
}

export function buildChatContextPrompt(ctx: ChatContextInput): string {
  const safeX = Math.round(ctx.project.size.w * 0.05);
  const safeY = Math.round(ctx.project.size.h * 0.05);
  const safeW = ctx.project.size.w - safeX * 2;
  const safeH = ctx.project.size.h - safeY * 2;

  const sceneSummaries = ctx.project.scenes.map((s) => ({
    id: s.id,
    name: s.name,
    durationFrames: s.duration,
    layerCount: s.layers.length,
  }));

  return [
    `Project Context:`,
    `- Project: "${ctx.project.name}" (fps=${ctx.project.fps}, size=${ctx.project.size.w}x${ctx.project.size.h})`,
    `- 5% Safe Margin Rect: x=${safeX}..${safeX + safeW}, y=${safeY}..${safeY + safeH} (${safeW}x${safeH})`,
    `- Active Scene ID: ${ctx.activeSceneId}`,
    `- Current Frame: ${ctx.currentFrame}`,
    `- Selected Layer IDs: ${ctx.selectedLayerIds.length > 0 ? ctx.selectedLayerIds.join(', ') : 'none'}`,
    `- Scenes Summary: ${JSON.stringify(sceneSummaries)}`,
    ``,
    `When you finish editing, call render_preview(sceneId, frame) if visual layout/text placement changed so you can verify there are no overlaps or off-screen text (max 2 preview checks).`,
  ].join('\n');
}
