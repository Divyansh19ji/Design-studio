import { describe, expect, it } from 'vitest';
import {
  computeAudioGain,
  computeMediaSourceFrame,
  formatTimecode,
  frameToSeconds,
  secondsToFrame,
} from './audio.js';

describe('@studio/core audio and timing helpers', () => {
  it('converts between frames, seconds, and MM:SS:FF timecodes', () => {
    expect(frameToSeconds(90, 30)).toBe(3);
    expect(secondsToFrame(2.5, 30)).toBe(75);
    expect(formatTimecode(0, 30)).toBe('00:00:00');
    expect(formatTimecode(1845, 30)).toBe('01:01:15');
  });

  it('computes trimmed media source frames and active audio gain', () => {
    const clip = { start: 30, end: 120, trimIn: 15, volume: 0.75, visible: true };
    expect(computeMediaSourceFrame(clip, 10)).toBeNull();
    expect(computeMediaSourceFrame(clip, 30)).toBe(15);
    expect(computeMediaSourceFrame(clip, 60)).toBe(45);
    expect(computeMediaSourceFrame(clip, 120)).toBeNull();

    expect(computeAudioGain(clip, 10)).toBe(0);
    expect(computeAudioGain(clip, 45)).toBe(0.75);
    expect(computeAudioGain({ ...clip, visible: false }, 45)).toBe(0);
  });
});
