import { frameToSeconds, type Project } from '@studio/core';

export interface RenderChunk {
  chunkIndex: number;
  sceneId: string;
  startFrame: number;
  endFrameExclusive: number;
  frameCount: number;
}

export interface RenderPlan {
  projectId: string;
  fps: number;
  width: number;
  height: number;
  totalFrames: number;
  durationSeconds: number;
  chunks: RenderChunk[];
}

export function buildRenderPlan(project: Project, chunkSizeFrames = 150): RenderPlan {
  const safeChunkSize = Math.max(1, Math.round(chunkSizeFrames));
  const chunks: RenderChunk[] = [];
  let totalFrames = 0;
  let chunkIndex = 0;

  for (const scene of project.scenes) {
    totalFrames += scene.duration;
    for (let f = 0; f < scene.duration; f += safeChunkSize) {
      const end = Math.min(scene.duration, f + safeChunkSize);
      chunks.push({
        chunkIndex: chunkIndex++,
        sceneId: scene.id,
        startFrame: f,
        endFrameExclusive: end,
        frameCount: end - f,
      });
    }
  }

  return {
    projectId: project.id,
    fps: project.fps,
    width: project.size.w,
    height: project.size.h,
    totalFrames,
    durationSeconds: frameToSeconds(totalFrames, project.fps),
    chunks,
  };
}

export function buildFfmpegEncodeArgs(options: {
  inputPattern: string;
  outputPath: string;
  fps: number;
  width: number;
  height: number;
  crf?: number;
}): string[] {
  const crf = options.crf ?? 18;
  return [
    '-y',
    '-framerate',
    String(options.fps),
    '-i',
    options.inputPattern,
    '-vf',
    `scale=${options.width}:${options.height}:flags=lanczos`,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    String(crf),
    options.outputPath,
  ];
}
