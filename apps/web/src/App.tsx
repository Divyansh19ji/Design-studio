import { findLayerInProject } from '@studio/core';
import { AlertCircle, X } from 'lucide-react';
import { useEffect } from 'react';
import { CanvasStage } from './components/CanvasStage';
import { LeftPanel } from './components/LeftPanel';
import { RightPanel } from './components/RightPanel';
import { TimelinePanel } from './components/TimelinePanel';
import { TopBar } from './components/TopBar';
import { useStudioStore } from './store/studioStore';

export function App() {
  const init = useStudioStore((s) => s.init);
  const lastError = useStudioStore((s) => s.lastError);
  const clearError = useStudioStore((s) => s.clearError);

  useEffect(() => {
    void init();
  }, [init]);

  // Global editor keyboard shortcuts (Section 6)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const state = useStudioStore.getState();

      // Ctrl/Cmd + Z / Ctrl+Shift+Z / Ctrl+Y
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (isEditingText) return;
        e.preventDefault();
        if (e.shiftKey) {
          state.redo();
        } else {
          state.undo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (isEditingText) return;
        e.preventDefault();
        state.redo();
        return;
      }

      if (isEditingText) return;

      // Space -> Play / Pause
      if (e.code === 'Space') {
        e.preventDefault();
        state.setIsPlaying(!state.isPlaying);
        return;
      }

      // Ctrl+D -> Duplicate
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (state.selectedLayerIds.length === 1) {
          e.preventDefault();
          state.dispatchCommand({ type: 'duplicate_layer', layerId: state.selectedLayerIds[0] });
        }
        return;
      }

      // S -> Split selected clip at playhead
      if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        if (state.selectedLayerIds.length === 1) {
          e.preventDefault();
          state.dispatchCommand({
            type: 'split_clip',
            layerId: state.selectedLayerIds[0],
            frame: state.currentFrame,
          });
        }
        return;
      }

      // Delete / Backspace -> Delete selected layer(s)
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.selectedLayerIds.length > 0) {
          e.preventDefault();
          for (const id of state.selectedLayerIds) {
            state.dispatchCommand({ type: 'delete_layer', layerId: id });
          }
        }
        return;
      }

      // Arrow keys -> Nudge selected layer
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        const primaryId = state.selectedLayerIds[0];
        if (!primaryId) return;
        const found = findLayerInProject(state.project, primaryId);
        if (!found) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        state.dispatchCommand({
          type: 'update_layer',
          layerId: primaryId,
          props: {
            x: found.layer.x + dx,
            y: found.layer.y + dy,
          },
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <TopBar />

      {lastError && (
        <div className="bg-red-950/90 border-b border-red-800 px-3 py-1.5 flex items-center justify-between text-xs text-red-200 shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-red-400" />
            <span>{lastError}</span>
          </div>
          <button type="button" onClick={clearError} className="p-0.5 hover:bg-red-900 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftPanel />
        <CanvasStage />
        <RightPanel />
      </div>

      <TimelinePanel />
    </div>
  );
}

export default App;
