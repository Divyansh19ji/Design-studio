import {
  createLLMAdapter,
  DEFAULT_MODELS,
  runAgentTurn,
  type AdapterMessage,
  type AdapterResponse,
  type LLMAdapter,
  type LLMProvider,
  type ToolTraceEntry,
} from '@studio/ai';
import {
  createEmptyProject,
  createHistoryState,
  executeCommand,
  pushHistoryEntry,
  redoHistory,
  STUDIO_TEMPLATES,
  undoHistory,
  type Command,
  type HistoryState,
  type Project,
} from '@studio/core';
import type { Patch } from 'immer';
import { create } from 'zustand';
import { loadAutosaveProject, saveAutosaveProject } from '../lib/persistence';

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolTrace?: ToolTraceEntry[];
  previews?: Array<{ sceneId: string; frame: number; imageDataUrl?: string }>;
  canUndoTurn?: boolean;
  timestamp: number;
}

export interface ProviderStatus {
  configured: boolean;
  defaultModel: string;
  baseUrl?: string;
}

export interface CanvasCaptureController {
  capturePreviewDataUrl: (sceneId: string, frame: number) => Promise<string | undefined>;
  exportImageDataUrl: (mimeType: 'image/png' | 'image/jpeg', quality?: number) => string | undefined;
}

interface StudioState {
  project: Project;
  history: HistoryState;
  activeSceneId: string;
  selectedLayerIds: string[];
  currentFrame: number;
  isPlaying: boolean;
  loopPlayback: boolean;
  zoom: number | 'fit';
  showSafeMargins: boolean;
  snapEnabled: boolean;
  rightTab: 'properties' | 'chat';
  leftTab: 'create' | 'layers' | 'templates';
  chatMessages: ChatMessageItem[];
  provider: LLMProvider;
  model: string;
  providerStatus: Partial<Record<LLMProvider, ProviderStatus>>;
  isChatLoading: boolean;
  lastError: string | null;
  canvasController: CanvasCaptureController | null;

  init: () => Promise<void>;
  setCanvasController: (ctrl: CanvasCaptureController | null) => void;
  dispatchCommand: (cmd: Command, customLabel?: string) => boolean;
  commitPatches: (nextProject: Project, patches: Patch[], inversePatches: Patch[], label: string) => void;
  undo: () => void;
  redo: () => void;
  setActiveScene: (sceneId: string) => void;
  setSelectedLayers: (layerIds: string[]) => void;
  toggleLayerSelection: (layerId: string) => void;
  setCurrentFrame: (frame: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setLoopPlayback: (loop: boolean) => void;
  setZoom: (zoom: number | 'fit') => void;
  setShowSafeMargins: (show: boolean) => void;
  setSnapEnabled: (snap: boolean) => void;
  setRightTab: (tab: 'properties' | 'chat') => void;
  setLeftTab: (tab: 'create' | 'layers' | 'templates') => void;
  setProvider: (provider: LLMProvider) => void;
  setModel: (model: string) => void;
  clearError: () => void;
  loadProject: (project: Project) => void;
  loadTemplate: (templateId: string) => void;
  newBlankProject: () => void;
  uploadAssetFile: (file: File) => Promise<void>;
  sendChatMessage: (text: string) => Promise<void>;
}

const initialProject = structuredClone(STUDIO_TEMPLATES[0].project);

function createBrowserProxyAdapter(provider: LLMProvider, model: string): LLMAdapter {
  return {
    provider,
    model,
    async generate(messages: AdapterMessage[]): Promise<AdapterResponse> {
      try {
        const res = await fetch('/api/llm/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider, model, messages }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || `LLM proxy error (${res.status})`);
        }
        const data = (await res.json()) as { response: AdapterResponse };
        return data.response;
      } catch (err) {
        if (provider === 'local') {
          // Graceful client-only fallback if API server is not running
          const localAdapter = createLLMAdapter({ provider: 'local', model });
          return localAdapter.generate(messages, []);
        }
        throw err;
      }
    },
  };
}

export const useStudioStore = create<StudioState>((set, get) => ({
  project: initialProject,
  history: createHistoryState(),
  activeSceneId: initialProject.scenes[0].id,
  selectedLayerIds: initialProject.scenes[0].layers[3] ? [initialProject.scenes[0].layers[3].id] : [],
  currentFrame: 35,
  isPlaying: false,
  loopPlayback: true,
  zoom: 'fit',
  showSafeMargins: true,
  snapEnabled: true,
  rightTab: 'properties',
  leftTab: 'create',
  chatMessages: [
    {
      id: 'welcome_msg',
      role: 'assistant',
      content:
        'Hi! I can design layouts, edit selected layers, apply motion presets (fade, slide, pop, typewriter), and split clips. Select a layer or ask me anything—every message applies as a single undoable step.',
      timestamp: Date.now(),
    },
  ],
  provider: 'local',
  model: DEFAULT_MODELS.local,
  providerStatus: {},
  isChatLoading: false,
  lastError: null,
  canvasController: null,

  init: async () => {
    const saved = await loadAutosaveProject();
    if (saved) {
      set({
        project: saved,
        history: createHistoryState(),
        activeSceneId: saved.scenes[0]?.id ?? 's1',
        selectedLayerIds: [],
        currentFrame: 0,
      });
    }
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = (await res.json()) as { providers?: Partial<Record<LLMProvider, ProviderStatus>> };
        if (data.providers) {
          set({ providerStatus: data.providers });
        }
      }
    } catch {
      // Running standalone without API server is fine for local mode
    }
  },

  setCanvasController: (ctrl) => set({ canvasController: ctrl }),

  dispatchCommand: (cmd, customLabel) => {
    const state = get();
    const res = executeCommand(state.project, cmd);
    if (!res.ok) {
      set({ lastError: res.error });
      return false;
    }

    const nextHistory = pushHistoryEntry(state.history, {
      label: customLabel ?? res.summary,
      patches: res.patches,
      inversePatches: res.inversePatches,
    });

    let nextActiveSceneId = state.activeSceneId;
    if (!res.project.scenes.some((s) => s.id === nextActiveSceneId)) {
      nextActiveSceneId = res.project.scenes[0]?.id ?? 's1';
    }
    if (cmd.type === 'add_scene' && res.createdIds[0]) {
      nextActiveSceneId = res.createdIds[0];
    }

    let nextSelection = state.selectedLayerIds;
    if (
      (cmd.type === 'add_layer' || cmd.type === 'duplicate_layer' || cmd.type === 'group_layers') &&
      res.createdIds.length > 0
    ) {
      nextSelection = [res.createdIds[0]];
    } else if (cmd.type === 'delete_layer') {
      nextSelection = state.selectedLayerIds.filter((id) => id !== cmd.layerId);
    } else if (cmd.type === 'ungroup_layer') {
      nextSelection = [];
    }

    set({
      project: res.project,
      history: nextHistory,
      activeSceneId: nextActiveSceneId,
      selectedLayerIds: nextSelection,
      lastError: null,
    });
    void saveAutosaveProject(res.project);
    return true;
  },

  commitPatches: (nextProject, patches, inversePatches, label) => {
    const state = get();
    const nextHistory = pushHistoryEntry(state.history, {
      label,
      patches,
      inversePatches,
    });
    set({
      project: nextProject,
      history: nextHistory,
      lastError: null,
    });
    void saveAutosaveProject(nextProject);
  },

  undo: () => {
    const state = get();
    const res = undoHistory(state.project, state.history);
    const activeSceneExists = res.project.scenes.some((s) => s.id === state.activeSceneId);
    set({
      project: res.project,
      history: res.history,
      activeSceneId: activeSceneExists ? state.activeSceneId : res.project.scenes[0]?.id ?? 's1',
      selectedLayerIds: [],
    });
    void saveAutosaveProject(res.project);
  },

  redo: () => {
    const state = get();
    const res = redoHistory(state.project, state.history);
    const activeSceneExists = res.project.scenes.some((s) => s.id === state.activeSceneId);
    set({
      project: res.project,
      history: res.history,
      activeSceneId: activeSceneExists ? state.activeSceneId : res.project.scenes[0]?.id ?? 's1',
    });
    void saveAutosaveProject(res.project);
  },

  setActiveScene: (sceneId) => {
    set({ activeSceneId: sceneId, selectedLayerIds: [], currentFrame: 0, isPlaying: false });
  },

  setSelectedLayers: (layerIds) => set({ selectedLayerIds: layerIds }),

  toggleLayerSelection: (layerId) => {
    const cur = get().selectedLayerIds;
    if (cur.includes(layerId)) {
      set({ selectedLayerIds: cur.filter((id) => id !== layerId) });
    } else {
      set({ selectedLayerIds: [...cur, layerId] });
    }
  },

  setCurrentFrame: (frame) => {
    const scene = get().project.scenes.find((s) => s.id === get().activeSceneId);
    const maxFrame = Math.max(0, (scene?.duration ?? 150) - 1);
    set({ currentFrame: Math.max(0, Math.min(maxFrame, Math.round(frame))) });
  },

  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setLoopPlayback: (loop) => set({ loopPlayback: loop }),
  setZoom: (zoom) => set({ zoom }),
  setShowSafeMargins: (show) => set({ showSafeMargins: show }),
  setSnapEnabled: (snap) => set({ snapEnabled: snap }),
  setRightTab: (tab) => set({ rightTab: tab }),
  setLeftTab: (tab) => set({ leftTab: tab }),
  setProvider: (provider) => set({ provider, model: DEFAULT_MODELS[provider] }),
  setModel: (model) => set({ model }),
  clearError: () => set({ lastError: null }),

  loadProject: (project) => {
    set({
      project,
      history: createHistoryState(),
      activeSceneId: project.scenes[0]?.id ?? 's1',
      selectedLayerIds: [],
      currentFrame: 0,
      isPlaying: false,
      lastError: null,
    });
    void saveAutosaveProject(project);
  },

  loadTemplate: (templateId) => {
    const tpl = STUDIO_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    get().loadProject(structuredClone(tpl.project));
  },

  newBlankProject: () => {
    get().loadProject(createEmptyProject('Untitled Studio Project'));
  },

  uploadAssetFile: async (file) => {
    const state = get();
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/uploads', { method: 'POST', body: form });
      if (res.ok) {
        const data = (await res.json()) as {
          asset: { id: string; type: 'image' | 'video' | 'audio'; name: string; url: string; mimeType?: string };
        };
        state.dispatchCommand({ type: 'add_asset', asset: data.asset }, `Upload ${data.asset.name}`);
        return;
      }
    } catch {
      // Fallback to local Data URL when API server is offline
    }

    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      if (!url) return;
      const assetType = file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('audio/')
          ? 'audio'
          : 'image';
      const id = `asset_${Date.now().toString(36)}`;
      get().dispatchCommand(
        {
          type: 'add_asset',
          asset: { id, type: assetType, name: file.name, url, mimeType: file.type },
        },
        `Add asset ${file.name}`,
      );
    };
    reader.readAsDataURL(file);
  },

  sendChatMessage: async (text) => {
    const trimmed = text.trim();
    if (!trimmed || get().isChatLoading) return;

    const state = get();
    const userMsg: ChatMessageItem = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    };

    set({
      chatMessages: [...state.chatMessages, userMsg],
      isChatLoading: true,
      lastError: null,
      rightTab: 'chat',
    });

    try {
      const adapter = createBrowserProxyAdapter(state.provider, state.model);
      const historyForModel = state.chatMessages
        .filter((m) => m.id !== 'welcome_msg')
        .map((m) => ({ role: m.role, content: m.content }));

      const turn = await runAgentTurn({
        adapter,
        project: state.project,
        activeSceneId: state.activeSceneId,
        selectedLayerIds: state.selectedLayerIds,
        currentFrame: state.currentFrame,
        userMessage: trimmed,
        history: historyForModel,
        renderPreview: async (_proj, sceneId, frame) => {
          const ctrl = get().canvasController;
          const img = ctrl ? await ctrl.capturePreviewDataUrl(sceneId, frame) : undefined;
          return {
            imageDataUrl: img,
            summary: `Rendered preview of scene ${sceneId} at frame ${frame}.`,
          };
        },
      });

      const mutated = turn.commandsApplied.length > 0 && turn.patches.length > 0;
      if (mutated) {
        get().commitPatches(turn.project, turn.patches, turn.inversePatches, `AI: ${trimmed.slice(0, 42)}`);
      }

      const assistantMsg: ChatMessageItem = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        content: turn.assistantMessage,
        toolTrace: turn.toolTrace,
        previews: turn.previews,
        canUndoTurn: mutated,
        timestamp: Date.now(),
      };

      set((s) => ({
        chatMessages: [...s.chatMessages, assistantMsg],
        isChatLoading: false,
      }));
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Failed to run AI assistant';
      const assistantErr: ChatMessageItem = {
        id: `msg_${Date.now()}_err`,
        role: 'assistant',
        content: `Error: ${errMsg}`,
        timestamp: Date.now(),
      };
      set((s) => ({
        chatMessages: [...s.chatMessages, assistantErr],
        isChatLoading: false,
        lastError: errMsg,
      }));
    }
  },
}));
