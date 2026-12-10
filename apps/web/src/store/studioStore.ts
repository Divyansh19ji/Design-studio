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
  instantiateTemplate,
  pushHistoryEntry,
  redoHistory,
  undoHistory,
  upgradeProject,
  type Command,
  type HistoryState,
  type Project,
} from '@studio/core';
import type { Patch } from 'immer';
import { create } from 'zustand';
import { loadAutosaveProject, saveAutosaveProject } from '../lib/persistence';
import { renderSceneSnapshot } from '../lib/renderSnapshot';

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolTrace?: ToolTraceEntry[];
  previews?: Array<{ sceneId: string; frame: number; imageDataUrl?: string }>;
  historyEntryId?: string;
  timestamp: number;
}

export interface ProviderStatus {
  configured: boolean;
  defaultModel: string;
  baseUrl?: string;
}

export interface CanvasCaptureController {
  exportImageDataUrl: (mimeType: 'image/png' | 'image/jpeg', quality?: number) => string | undefined;
}

const MAX_OFFLINE_ASSET_BYTES = 2 * 1024 * 1024; // 2 MB cap for Data URL offline fallback

const WELCOME_MESSAGE: ChatMessageItem = {
  id: 'welcome_msg',
  role: 'assistant',
  content:
    'Hi! I can design layouts, edit selected layers, apply motion presets (fade, slide, pop, typewriter), and split clips. Select a layer or ask me anything—every message applies as a single undoable step.',
  timestamp: 0,
};

interface StudioState {
  project: Project;
  storeRevision: number;
  hasServerSave: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  saveError: string | null;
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
  chatByProjectId: Record<string, ChatMessageItem[]>;
  chatMessages: ChatMessageItem[];
  provider: LLMProvider;
  model: string;
  providerStatus: Partial<Record<LLMProvider, ProviderStatus>>;
  isChatLoading: boolean;
  activeChatAbort: AbortController | null;
  lastError: string | null;
  canvasController: CanvasCaptureController | null;

  init: () => Promise<void>;
  setCanvasController: (ctrl: CanvasCaptureController | null) => void;
  dispatchCommand: (cmd: Command, customLabel?: string) => boolean;
  commitPatches: (nextProject: Project, patches: Patch[], inversePatches: Patch[], label: string) => string | undefined;
  undo: () => void;
  undoHistoryEntry: (entryId: string) => boolean;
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
  loadProject: (project: Project, options?: { fromServer?: boolean }) => void;
  loadTemplate: (templateId: string) => void;
  newBlankProject: () => void;
  saveProjectToServer: () => Promise<{ ok: boolean; message: string }>;
  uploadAssetFile: (file: File) => Promise<void>;
  sendChatMessage: (text: string) => Promise<void>;
  cancelChatTurn: () => void;
}

const initialProject = instantiateTemplate('tpl_launch_intro') ?? createEmptyProject('AI Design Studio');

function createBrowserProxyAdapter(provider: LLMProvider, model: string): LLMAdapter {
  return {
    provider,
    model,
    async generate(messages: AdapterMessage[], _tools, options): Promise<AdapterResponse> {
      try {
        const res = await fetch('/api/llm/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider, model, messages }),
          signal: options?.signal,
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || `LLM proxy error (${res.status})`);
        }
        const data = (await res.json()) as { response: AdapterResponse };
        return data.response;
      } catch (err) {
        if (options?.signal?.aborted) {
          throw err;
        }
        // Only fall back to in-browser local planner when provider is 'local' and fetch failed due to offline API
        if (provider === 'local' && err instanceof TypeError) {
          const localAdapter = createLLMAdapter({ provider: 'local', model });
          return localAdapter.generate(messages, [], options);
        }
        throw err;
      }
    },
  };
}

function persistLocalAsync(project: Project, set: (partial: Partial<StudioState>) => void, get: () => StudioState) {
  const targetRev = get().storeRevision;
  const targetId = project.id;
  void saveAutosaveProject(project).then((res) => {
    const cur = get();
    if (cur.project.id !== targetId || cur.storeRevision !== targetRev) return;
    if (res.ok) {
      set({ saveStatus: 'saved', saveError: null });
    } else {
      set({ saveStatus: 'error', saveError: res.error ?? 'Local autosave failed' });
    }
  });
}

export const useStudioStore = create<StudioState>((set, get) => ({
  project: initialProject,
  storeRevision: 1,
  hasServerSave: false,
  saveStatus: 'idle',
  saveError: null,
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
  chatByProjectId: {},
  chatMessages: [{ ...WELCOME_MESSAGE, timestamp: Date.now() }],
  provider: 'local',
  model: DEFAULT_MODELS.local,
  providerStatus: {},
  isChatLoading: false,
  activeChatAbort: null,
  lastError: null,
  canvasController: null,

  init: async () => {
    const loaded = await loadAutosaveProject();
    if (loaded.ok && loaded.value) {
      const saved = loaded.value;
      set({
        project: saved,
        storeRevision: get().storeRevision + 1,
        hasServerSave: false,
        saveStatus: 'saved',
        saveError: null,
        history: createHistoryState(),
        activeSceneId: saved.scenes[0]?.id ?? 's1',
        selectedLayerIds: [],
        currentFrame: 0,
      });
    } else if (!loaded.ok && loaded.error) {
      set({ saveStatus: 'error', saveError: loaded.error });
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
      storeRevision: state.storeRevision + 1,
      saveStatus: 'saving',
      history: nextHistory,
      activeSceneId: nextActiveSceneId,
      selectedLayerIds: nextSelection,
      lastError: null,
    });
    persistLocalAsync(res.project, set, get);
    return true;
  },

  commitPatches: (nextProject, patches, inversePatches, label) => {
    const state = get();
    const nextHistory = pushHistoryEntry(state.history, {
      label,
      patches,
      inversePatches,
    });
    const entryId = nextHistory.past[nextHistory.past.length - 1]?.id;
    set({
      project: nextProject,
      storeRevision: state.storeRevision + 1,
      saveStatus: 'saving',
      history: nextHistory,
      lastError: null,
    });
    persistLocalAsync(nextProject, set, get);
    return entryId;
  },

  undo: () => {
    const state = get();
    const res = undoHistory(state.project, state.history);
    if (res.project === state.project) return;
    const activeSceneExists = res.project.scenes.some((s) => s.id === state.activeSceneId);
    set({
      project: res.project,
      storeRevision: state.storeRevision + 1,
      saveStatus: 'saving',
      history: res.history,
      activeSceneId: activeSceneExists ? state.activeSceneId : res.project.scenes[0]?.id ?? 's1',
      selectedLayerIds: [],
    });
    persistLocalAsync(res.project, set, get);
  },

  undoHistoryEntry: (entryId) => {
    const state = get();
    const top = state.history.past[state.history.past.length - 1];
    if (!top || top.id !== entryId) {
      set({
        lastError: 'Cannot undo this AI edit directly because newer edits were made after it. Use Ctrl+Z to step backward.',
      });
      return false;
    }
    state.undo();
    return true;
  },

  redo: () => {
    const state = get();
    const res = redoHistory(state.project, state.history);
    if (res.project === state.project) return;
    const activeSceneExists = res.project.scenes.some((s) => s.id === state.activeSceneId);
    set({
      project: res.project,
      storeRevision: state.storeRevision + 1,
      saveStatus: 'saving',
      history: res.history,
      activeSceneId: activeSceneExists ? state.activeSceneId : res.project.scenes[0]?.id ?? 's1',
    });
    persistLocalAsync(res.project, set, get);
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

  loadProject: (project, options) => {
    const state = get();
    state.activeChatAbort?.abort(new Error('Project switched'));
    const nextChatsByProject = {
      ...state.chatByProjectId,
      [state.project.id]: state.chatMessages,
    };
    const restoredChat = nextChatsByProject[project.id] ?? [{ ...WELCOME_MESSAGE, timestamp: Date.now() }];

    set({
      project,
      storeRevision: state.storeRevision + 1,
      hasServerSave: Boolean(options?.fromServer),
      saveStatus: 'saving',
      saveError: null,
      history: createHistoryState(),
      activeSceneId: project.scenes[0]?.id ?? 's1',
      selectedLayerIds: [],
      currentFrame: 0,
      isPlaying: false,
      isChatLoading: false,
      activeChatAbort: null,
      chatByProjectId: nextChatsByProject,
      chatMessages: restoredChat,
      lastError: null,
    });
    persistLocalAsync(project, set, get);
  },

  loadTemplate: (templateId) => {
    const instantiated = instantiateTemplate(templateId);
    if (!instantiated) return;
    get().loadProject(instantiated, { fromServer: false });
  },

  newBlankProject: () => {
    get().loadProject(createEmptyProject('Untitled Studio Project'), { fromServer: false });
  },

  saveProjectToServer: async () => {
    const state = get();
    const targetId = state.project.id;
    const isUpdate = state.hasServerSave;
    const url = isUpdate ? `/api/projects/${targetId}` : '/api/projects';
    const method = isUpdate ? 'PUT' : 'POST';
    const body = isUpdate
      ? JSON.stringify({ project: state.project, expectedRevision: state.project.revision })
      : JSON.stringify({ project: state.project });

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body,
      });

      const payload = (await res.json().catch(() => ({}))) as {
        project?: unknown;
        code?: string;
        error?: string;
      };

      if (!res.ok) {
        if (res.status === 409 && payload.code === 'PROJECT_EXISTS') {
          // Mint a new ID or notify user
          return { ok: false, message: payload.error || 'Project ID already exists on server.' };
        }
        return { ok: false, message: payload.error || `Server rejected save (HTTP ${res.status})` };
      }

      if (payload.project) {
        const saved = upgradeProject(payload.project);
        const cur = get();
        if (cur.project.id === targetId) {
          set({
            project: { ...cur.project, revision: saved.revision },
            hasServerSave: true,
          });
        }
      } else {
        set({ hasServerSave: true });
      }
      return { ok: true, message: 'Saved to server!' };
    } catch {
      const localRes = await saveAutosaveProject(get().project);
      if (localRes.ok) {
        return { ok: true, message: 'API offline (saved locally in IndexedDB)' };
      }
      return { ok: false, message: `API offline and local save failed: ${localRes.error}` };
    }
  },

  uploadAssetFile: async (file) => {
    const state = get();
    const targetProjectId = state.project.id;

    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/uploads', { method: 'POST', body: form });
      if (res.ok) {
        const data = (await res.json()) as {
          asset: { id: string; type: 'image' | 'video' | 'audio'; name: string; url: string; mimeType?: string };
        };
        if (get().project.id !== targetProjectId) return;
        get().dispatchCommand({ type: 'add_asset', asset: data.asset }, `Upload ${data.asset.name}`);
        return;
      }

      // Do NOT fall back to Data URL when server explicitly rejects invalid/oversized media
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      if (get().project.id === targetProjectId) {
        set({ lastError: errBody.error || `Upload failed (HTTP ${res.status})` });
      }
      return;
    } catch {
      // Genuine connectivity failure: allow bounded offline Data URL fallback
    }

    if (file.size > MAX_OFFLINE_ASSET_BYTES) {
      if (get().project.id === targetProjectId) {
        set({ lastError: 'Offline asset fallback is limited to 2MB when API server is unreachable.' });
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (get().project.id !== targetProjectId) return;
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

  cancelChatTurn: () => {
    const state = get();
    state.activeChatAbort?.abort(new Error('Cancelled by user'));
    set({ isChatLoading: false, activeChatAbort: null });
  },

  sendChatMessage: async (text) => {
    const trimmed = text.trim();
    if (!trimmed || get().isChatLoading) return;

    const state = get();
    const startProjectId = state.project.id;
    const startStoreRev = state.storeRevision;
    const abortController = new AbortController();

    const userMsg: ChatMessageItem = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    };

    set({
      chatMessages: [...state.chatMessages, userMsg],
      isChatLoading: true,
      activeChatAbort: abortController,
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
        signal: abortController.signal,
        renderPreview: async (stagedProject, sceneId, frame) => {
          const img = await renderSceneSnapshot(stagedProject, sceneId, frame);
          return {
            imageDataUrl: img,
            summary: `Rendered offscreen preview of staged scene ${sceneId} at frame ${frame}.`,
          };
        },
      });

      const latest = get();
      if (latest.project.id !== startProjectId) {
        return;
      }

      if (turn.commandsApplied.length > 0 && latest.storeRevision !== startStoreRev) {
        const conflictMsg: ChatMessageItem = {
          id: `msg_${Date.now()}_conflict`,
          role: 'assistant',
          content:
            'Your project was edited manually while the AI turn was running, so these AI changes were not applied to avoid overwriting your work. Please re-send your prompt if you still want them applied.',
          timestamp: Date.now(),
        };
        set((s) => ({
          chatMessages: [...s.chatMessages, conflictMsg],
          isChatLoading: false,
          activeChatAbort: null,
        }));
        return;
      }

      const mutated = turn.commandsApplied.length > 0 && turn.patches.length > 0;
      let entryId: string | undefined;
      if (mutated) {
        entryId = get().commitPatches(turn.project, turn.patches, turn.inversePatches, `AI: ${trimmed.slice(0, 42)}`);
      }

      const assistantMsg: ChatMessageItem = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        content: turn.assistantMessage,
        toolTrace: turn.toolTrace,
        previews: turn.previews,
        historyEntryId: entryId,
        timestamp: Date.now(),
      };

      set((s) => ({
        chatMessages: [...s.chatMessages, assistantMsg],
        isChatLoading: false,
        activeChatAbort: null,
      }));
    } catch (err) {
      const latest = get();
      if (latest.project.id !== startProjectId) {
        return;
      }
      const errMsg = abortController.signal.aborted
        ? 'AI request cancelled.'
        : err instanceof Error
          ? err.message
          : 'Failed to run AI assistant';

      const assistantErr: ChatMessageItem = {
        id: `msg_${Date.now()}_err`,
        role: 'assistant',
        content: abortController.signal.aborted ? errMsg : `Error: ${errMsg}`,
        timestamp: Date.now(),
      };
      set((s) => ({
        chatMessages: [...s.chatMessages, assistantErr],
        isChatLoading: false,
        activeChatAbort: null,
        lastError: abortController.signal.aborted ? null : errMsg,
      }));
    }
  },
}));
