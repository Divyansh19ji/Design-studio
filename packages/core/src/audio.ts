import type { AudioLayer, VideoLayer } from './schema.js';

export function frameToSeconds(frame: number, fps: number): number {
  if (fps <= 0) return 0;
  return Math.max(0, frame) / fps;
}

export function secondsToFrame(seconds: number, fps: number): number {
  if (fps <= 0) return 0;
  return Math.max(0, Math.round(seconds * fps));
}

export function formatTimecode(frame: number, fps: number): string {
  const safeFps = Math.max(1, Math.round(fps));
  const safeFrame = Math.max(0, Math.round(frame));
  const totalSeconds = Math.floor(safeFrame / safeFps);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const remFrames = safeFrame % safeFps;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(remFrames).padStart(2, '0')}`;
}

export function computeMediaSourceFrame(layer: Pick<VideoLayer | AudioLayer, 'start' | 'end' | 'trimIn'>, sceneFrame: number): number | null {
  if (sceneFrame < layer.start || sceneFrame >= layer.end) {
    return null;
  }
  return layer.trimIn + (sceneFrame - layer.start);
}

export function computeAudioGain(layer: Pick<VideoLayer | AudioLayer, 'start' | 'end' | 'volume' | 'visible'>, sceneFrame: number): number {
  if (!layer.visible || sceneFrame < layer.start || sceneFrame >= layer.end) {
    return 0;
  }
  return Math.max(0, Math.min(1, layer.volume));
}
