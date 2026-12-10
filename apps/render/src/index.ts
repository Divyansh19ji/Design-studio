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
  if (!Number.isFinite(chunkSizeFrames) || chunkSizeFrames < 1) {
    throw new Error(`Invalid chunkSizeFrames: ${chunkSizeFrames}. Expected a finite number >= 1.`);
  }
  if (!Number.isFinite(project.fps) || project.fps < 1) {
    throw new Error(`Invalid project fps: ${project.fps}.`);
  }
  if (project.size.w < 2 || project.size.h < 2) {
    throw new Error(`Invalid project dimensions: ${project.size.w}x${project.size.h}.`);
  }

  const safeChunkSize = Math.round(chunkSizeFrames);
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
  if (!Number.isFinite(options.fps) || options.fps < 1) {
    throw new Error(`Invalid fps: ${options.fps}`);
  }
  if (!Number.isFinite(options.width) || !Number.isFinite(options.height) || options.width < 2 || options.height < 2) {
    throw new Error(`Invalid dimensions: ${options.width}x${options.height}`);
  }
  const w = Math.round(options.width);
  const h = Math.round(options.height);
  const crf = Math.max(0, Math.min(51, Math.round(options.crf ?? 18)));

  // Pad odd dimensions to even for libx264 yuv420p compatibility
  const vf = `scale=${w}:${h}:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2`;

  return [
    '-y',
    '-framerate',
    String(Math.round(options.fps)),
    '-i',
    options.inputPattern,
    '-vf',
    vf,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    String(crf),
    options.outputPath,
  ];
}
