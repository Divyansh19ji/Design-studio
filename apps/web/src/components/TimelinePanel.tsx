import type { Layer } from '@studio/core';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Repeat,
  Scissors,
  SkipBack,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useStudioStore } from '../store/studioStore';

function formatTimecode(frame: number, fps: number): string {
  const totalSeconds = Math.floor(frame / fps);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const remFrames = frame % fps;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(remFrames).padStart(2, '0')}`;
}

export function TimelinePanel() {
  const project = useStudioStore((s) => s.project);
  const activeSceneId = useStudioStore((s) => s.activeSceneId);
  const selectedLayerIds = useStudioStore((s) => s.selectedLayerIds);
  const currentFrame = useStudioStore((s) => s.currentFrame);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const loopPlayback = useStudioStore((s) => s.loopPlayback);

  const setCurrentFrame = useStudioStore((s) => s.setCurrentFrame);
  const setIsPlaying = useStudioStore((s) => s.setIsPlaying);
  const setLoopPlayback = useStudioStore((s) => s.setLoopPlayback);
  const setSelectedLayers = useStudioStore((s) => s.setSelectedLayers);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);

  const [pxPerFrame, setPxPerFrame] = useState(5);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const rulerRef = useRef<HTMLDivElement | null>(null);

  const activeScene = project.scenes.find((s) => s.id === activeSceneId) ?? project.scenes[0];
  const duration = activeScene.duration;

  // Frame-accurate playback loop
  useEffect(() => {
    if (!isPlaying) return;
    const frameMs = 1000 / (project.fps * playbackSpeed);
    let rafId = 0;
    let lastTime = performance.now();
    let acc = 0;

    const tick = (now: number) => {
      acc += now - lastTime;
      lastTime = now;

      if (acc >= frameMs) {
        const steps = Math.floor(acc / frameMs);
        acc %= frameMs;
        const state = useStudioStore.getState();
        const scene = state.project.scenes.find((s) => s.id === state.activeSceneId);
        const maxFrame = (scene?.duration ?? 150) - 1;
        let next = state.currentFrame + steps;
        if (next > maxFrame) {
          if (state.loopPlayback) {
            next = 0;
          } else {
            state.setCurrentFrame(maxFrame);
            state.setIsPlaying(false);
            return;
          }
        }
        state.setCurrentFrame(next);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, project.fps, playbackSpeed]);

  const scrubFromClientX = (clientX: number) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, clientX - rect.left);
    setCurrentFrame(Math.round(x / pxPerFrame));
  };

  const handleSplitSelected = () => {
    const targetId = selectedLayerIds[0];
    if (!targetId) return;
    dispatchCommand({ type: 'split_clip', layerId: targetId, frame: currentFrame });
  };

  const collectKeyframeFrames = (layer: Layer): number[] => {
    if (!layer.keyframes) return [];
    const set = new Set<number>();
    for (const keys of Object.values(layer.keyframes)) {
      if (keys) {
        for (const k of keys) set.add(k.f);
      }
    }
    return [...set].sort((a, b) => a - b);
  };

  const trackWidth = Math.max(600, duration * pxPerFrame + 40);

  return (
    <section className="h-56 border-t border-slate-800 bg-slate-900/95 flex flex-col shrink-0">
      {/* Transport Bar */}
      <div className="h-10 border-b border-slate-800 px-3 flex items-center justify-between gap-3 bg-slate-950/60 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setCurrentFrame(0);
            }}
            title="Jump to start"
            className="p-1.5 rounded hover:bg-slate-800 text-slate-300"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCurrentFrame(currentFrame - 1)}
            title="Previous frame"
            className="p-1.5 rounded hover:bg-slate-800 text-slate-300"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying(!isPlaying)}
            title="Play / Pause (Space)"
            className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white flex items-center gap-1 text-xs font-medium"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentFrame(currentFrame + 1)}
            title="Next frame"
            className="p-1.5 rounded hover:bg-slate-800 text-slate-300"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setLoopPlayback(!loopPlayback)}
            title="Toggle loop"
            className={`p-1.5 rounded transition ${
              loopPlayback ? 'bg-sky-500/20 text-sky-300' : 'hover:bg-slate-800 text-slate-400'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          <div className="ml-2 px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-xs text-sky-300">
            {formatTimecode(currentFrame, project.fps)}
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            f{currentFrame} / {duration} @ {project.fps}fps
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <select
            aria-label="Playback speed"
            value={playbackSpeed}
            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
            className="bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-[11px] text-slate-300 outline-none"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={2}>2x</option>
          </select>

          <button
            type="button"
            disabled={selectedLayerIds.length !== 1}
            onClick={handleSplitSelected}
            title="Split selected clip at playhead (S)"
            className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
          >
            <Scissors className="w-3.5 h-3.5" />
            Split (S)
          </button>

          <label className="flex items-center gap-1.5 text-slate-400">
            <span>Duration</span>
            <input
              type="number"
              min={30}
              max={18000}
              value={duration}
              onChange={(e) =>
                dispatchCommand({
                  type: 'update_scene',
                  sceneId: activeScene.id,
                  props: { duration: Math.max(30, Number(e.target.value) || 150) },
                })
              }
              className="w-16 bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-xs text-slate-200 outline-none"
            />
          </label>

          <label className="flex items-center gap-1.5 text-slate-400">
            <span>Zoom</span>
            <input
              type="range"
              min={2}
              max={14}
              value={pxPerFrame}
              onChange={(e) => setPxPerFrame(Number(e.target.value))}
              className="w-20 accent-sky-500"
            />
          </label>
        </div>
      </div>

      {/* Tracks + Ruler */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Track Labels */}
        <div className="w-44 border-r border-slate-800 bg-slate-950/40 shrink-0 overflow-y-auto">
          <div className="h-6 border-b border-slate-800 px-2 flex items-center text-[10px] uppercase tracking-wider text-slate-500">
            Tracks
          </div>
          {[...activeScene.layers].reverse().map((layer) => {
            const isSelected = selectedLayerIds.includes(layer.id);
            return (
              <div
                key={layer.id}
                onClick={() => setSelectedLayers([layer.id])}
                className={`h-8 border-b border-slate-800/70 px-2.5 flex items-center justify-between text-xs cursor-pointer ${
                  isSelected ? 'bg-sky-500/15 text-sky-200' : 'text-slate-300 hover:bg-slate-800/40'
                }`}
              >
                <span className="truncate">{layer.name || (layer.type === 'text' ? layer.text : layer.id)}</span>
                <span className="text-[10px] text-slate-500 uppercase ml-1">{layer.type[0]}</span>
              </div>
            );
          })}
        </div>

        {/* Scrollable Timeline Grid */}
        <div className="flex-1 overflow-auto relative bg-slate-950/30">
          <div style={{ width: trackWidth }} className="relative min-h-full">
            {/* Ruler */}
            <div
              ref={rulerRef}
              onMouseDown={(e) => {
                scrubFromClientX(e.clientX);
                const onMove = (ev: MouseEvent) => scrubFromClientX(ev.clientX);
                const onUp = () => {
                  window.removeEventListener('mousemove', onMove);
                  window.removeEventListener('mouseup', onUp);
                };
                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
              }}
              className="h-6 border-b border-slate-800 bg-slate-900/80 relative cursor-ew-resize select-none"
            >
              {Array.from({ length: Math.ceil(duration / 15) + 1 }, (_, i) => i * 15).map((f) => (
                <div
                  key={f}
                  style={{ left: f * pxPerFrame }}
                  className="absolute top-0 bottom-0 border-l border-slate-700/70 pl-1 text-[10px] font-mono text-slate-500 flex items-center"
                >
                  {f}
                </div>
              ))}
            </div>

            {/* Track Bars */}
            {[...activeScene.layers].reverse().map((layer) => {
              const isSelected = selectedLayerIds.includes(layer.id);
              const leftPx = layer.start * pxPerFrame;
              const widthPx = Math.max(12, (layer.end - layer.start) * pxPerFrame);
              const kfFrames = collectKeyframeFrames(layer);

              return (
                <div key={layer.id} className="h-8 border-b border-slate-800/70 relative flex items-center">
                  {/* Clip bar (draggable horizontally to shift start/end) */}
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setSelectedLayers([layer.id]);
                      const startClientX = e.clientX;
                      const origStart = layer.start;
                      const origEnd = layer.end;
                      const clipLen = origEnd - origStart;
                      let movedFrames = 0;

                      const onMove = (ev: MouseEvent) => {
                        movedFrames = Math.round((ev.clientX - startClientX) / pxPerFrame);
                      };
                      const onUp = () => {
                        window.removeEventListener('mousemove', onMove);
                        window.removeEventListener('mouseup', onUp);
                        if (movedFrames !== 0) {
                          const nextStart = Math.max(0, origStart + movedFrames);
                          const nextEnd = nextStart + clipLen;
                          dispatchCommand(
                            {
                              type: 'update_layer',
                              layerId: layer.id,
                              props: { start: nextStart, end: nextEnd },
                            },
                            `Shift clip "${layer.name ?? layer.id}"`,
                          );
                        }
                      };
                      window.addEventListener('mousemove', onMove);
                      window.addEventListener('mouseup', onUp);
                    }}
                    style={{ left: leftPx, width: widthPx }}
                    className={`absolute h-5 rounded flex items-center px-2 text-[11px] truncate cursor-grab active:cursor-grabbing border transition ${
                      isSelected
                        ? 'bg-sky-600/35 border-sky-400 text-sky-100'
                        : 'bg-indigo-600/25 border-indigo-500/40 text-slate-200 hover:bg-indigo-600/35'
                    }`}
                  >
                    <span className="truncate">{layer.name ?? layer.id}</span>
                  </div>

                  {/* Keyframe diamonds */}
                  {kfFrames.map((kf) => (
                    <button
                      key={kf}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedLayers([layer.id]);
                        setCurrentFrame(kf);
                      }}
                      style={{ left: kf * pxPerFrame - 5 }}
                      title={`Keyframe at frame ${kf}`}
                      className="absolute w-2.5 h-2.5 rotate-45 bg-amber-400 border border-slate-950 z-10 hover:scale-125 transition"
                    />
                  ))}
                </div>
              );
            })}

            {/* Playhead line */}
            <div
              style={{ left: currentFrame * pxPerFrame }}
              className="absolute top-0 bottom-0 w-0.5 bg-rose-500 pointer-events-none z-20"
            >
              <div className="w-2.5 h-2.5 -ml-1 bg-rose-500 rotate-45 -mt-0.5" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
