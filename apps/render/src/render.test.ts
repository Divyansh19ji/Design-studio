import { STUDIO_TEMPLATES } from '@studio/core';
import { describe, expect, it } from 'vitest';
import { buildFfmpegEncodeArgs, buildRenderPlan } from './index.js';

describe('@studio/render planner', () => {
  it('splits scene durations into deterministic frame chunks', () => {
    const project = structuredClone(STUDIO_TEMPLATES[0].project);
    const plan = buildRenderPlan(project, 60);
    expect(plan.totalFrames).toBe(150);
    expect(plan.durationSeconds).toBe(5);
    expect(plan.chunks).toEqual([
      { chunkIndex: 0, sceneId: 's1', startFrame: 0, endFrameExclusive: 60, frameCount: 60 },
      { chunkIndex: 1, sceneId: 's1', startFrame: 60, endFrameExclusive: 120, frameCount: 60 },
      { chunkIndex: 2, sceneId: 's1', startFrame: 120, endFrameExclusive: 150, frameCount: 30 },
    ]);
  });

  it('rejects non-finite or non-positive chunk sizes', () => {
    const project = structuredClone(STUDIO_TEMPLATES[0].project);
    expect(() => buildRenderPlan(project, 0)).toThrow();
    expect(() => buildRenderPlan(project, Number.NaN)).toThrow();
    expect(() => buildRenderPlan(project, Number.POSITIVE_INFINITY)).toThrow();
  });

  it('builds valid FFmpeg encoding arguments with even-dimension padding for H.264', () => {
    const args = buildFfmpegEncodeArgs({
      inputPattern: 'frames/%06d.png',
      outputPath: 'out.mp4',
      fps: 30,
      width: 1081,
      height: 1921,
    });
    expect(args).toContain('-framerate');
    expect(args).toContain('libx264');
    expect(args).toContain('scale=1081:1921:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2');
    expect(args[args.length - 1]).toBe('out.mp4');
  });
});
