import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { upgradeProject } from '@studio/core';
import {
  Cloud,
  Download,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  Redo2,
  Save,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useStudioStore } from '../store/studioStore';
import { ShortcutsDialog } from './ShortcutsDialog';

const SIZE_PRESETS = [
  { label: '1920 × 1080 (16:9 HD)', w: 1920, h: 1080 },
  { label: '1080 × 1080 (1:1 Square)', w: 1080, h: 1080 },
  { label: '1080 × 1920 (9:16 Vertical)', w: 1080, h: 1920 },
  { label: '1280 × 720 (720p)', w: 1280, h: 720 },
];

export function TopBar() {
  const project = useStudioStore((s) => s.project);
  const history = useStudioStore((s) => s.history);
  const activeSceneId = useStudioStore((s) => s.activeSceneId);
  const canvasController = useStudioStore((s) => s.canvasController);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const setActiveScene = useStudioStore((s) => s.setActiveScene);
  const loadProject = useStudioStore((s) => s.loadProject);
  const saveProjectToServer = useStudioStore((s) => s.saveProjectToServer);
  const saveStatus = useStudioStore((s) => s.saveStatus);
  const saveError = useStudioStore((s) => s.saveError);

  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [serverProjects, setServerProjects] = useState<
    Array<{ id: string; name: string; updatedAt: string; scenes: number }>
  >([]);
  const [serverStatusMsg, setServerStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeScene = project.scenes.find((s) => s.id === activeSceneId) ?? project.scenes[0];

  const handleExportImage = (mimeType: 'image/png' | 'image/jpeg') => {
    const dataUrl = canvasController?.exportImageDataUrl(mimeType, 0.92);
    if (!dataUrl) return;
    const ext = mimeType === 'image/png' ? 'png' : 'jpg';
    const link = document.createElement('a');
    link.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'design'}.${ext}`;
    link.href = dataUrl;
    link.click();
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project'}.studio.json`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = upgradeProject(JSON.parse(text));
      loadProject(parsed);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Invalid project JSON file');
    }
  };

  const handleSaveToServer = async () => {
    setServerStatusMsg('Saving...');
    const res = await saveProjectToServer();
    setServerStatusMsg(res.message);
    setTimeout(() => setServerStatusMsg(null), res.ok ? 2500 : 4500);
  };

  const handleOpenProjectsModal = async () => {
    setProjectsModalOpen(true);
    try {
      const res = await fetch('/api/projects');
      if (res.ok) {
        const data = (await res.json()) as {
          projects: Array<{ id: string; name: string; updatedAt: string; scenes: number }>;
        };
        setServerProjects(data.projects);
      }
    } catch {
      setServerProjects([]);
    }
  };

  const handleLoadServerProject = async (id: string) => {
    try {
      const res = await fetch(`/api/projects/${id}`);
      if (!res.ok) return;
      const data = (await res.json()) as { project: ReturnType<typeof upgradeProject> };
      loadProject(upgradeProject(data.project), { fromServer: true });
      setProjectsModalOpen(false);
    } catch {
      // ignore
    }
  };

  return (
    <header className="h-12 border-b border-slate-800 bg-slate-900/95 px-3 flex items-center justify-between gap-3 shrink-0">
      {/* Left: Brand + Project Name + Undo/Redo */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 text-sky-400 font-semibold text-sm shrink-0">
          <Sparkles className="w-4 h-4" />
          <span className="hidden sm:inline">AI Design Studio</span>
        </div>
        <div className="h-4 w-px bg-slate-800" />
        <input
          aria-label="Project name"
          className="bg-transparent hover:bg-slate-800/70 focus:bg-slate-800 text-sm font-medium text-slate-100 px-2 py-1 rounded outline-none border border-transparent focus:border-sky-500 w-44 truncate"
          value={project.name}
          onChange={(e) =>
            dispatchCommand({ type: 'update_project', props: { name: e.target.value || 'Untitled' } }, 'Rename project')
          }
        />

        <div className="flex items-center gap-1 ml-1">
          <button
            type="button"
            onClick={undo}
            disabled={history.past.length === 0}
            title={history.past.length > 0 ? `Undo: ${history.past[history.past.length - 1].label} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
            className="p-1.5 rounded hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none text-slate-300"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={history.future.length === 0}
            title="Redo (Ctrl+Shift+Z)"
            className="p-1.5 rounded hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none text-slate-300"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center: Scene Switcher & Canvas Size */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded-md px-1.5 py-0.5">
          <span className="text-[11px] uppercase tracking-wider text-slate-400 px-1">Scene</span>
          <select
            aria-label="Active scene"
            value={activeSceneId}
            onChange={(e) => setActiveScene(e.target.value)}
            className="bg-transparent text-xs text-slate-200 py-1 pr-2 outline-none cursor-pointer"
          >
            {project.scenes.map((sc) => (
              <option key={sc.id} value={sc.id} className="bg-slate-900">
                {sc.name} ({sc.duration}f)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() =>
              dispatchCommand({
                type: 'add_scene',
                name: `Scene ${project.scenes.length + 1}`,
                duration: 150,
                afterSceneId: activeSceneId,
              })
            }
            title="Add scene"
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <select
          aria-label="Canvas size"
          value={`${project.size.w}x${project.size.h}`}
          onChange={(e) => {
            const [w, h] = e.target.value.split('x').map(Number);
            if (w && h) {
              dispatchCommand({ type: 'update_project', props: { size: { w, h } } }, `Resize canvas to ${w}×${h}`);
            }
          }}
          className="bg-slate-950/80 border border-slate-800 rounded-md text-xs text-slate-200 px-2 py-1.5 outline-none cursor-pointer"
        >
          {SIZE_PRESETS.map((p) => (
            <option key={p.label} value={`${p.w}x${p.h}`} className="bg-slate-900">
              {p.label}
            </option>
          ))}
          {!SIZE_PRESETS.some((p) => p.w === project.size.w && p.h === project.size.h) && (
            <option value={`${project.size.w}x${project.size.h}`} className="bg-slate-900">
              {project.size.w} × {project.size.h} (Custom)
            </option>
          )}
        </select>

        {activeScene && (
          <label
            className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-md px-2 py-1 text-xs text-slate-300 cursor-pointer"
            title="Scene background color"
          >
            <span className="text-[11px] text-slate-400">BG</span>
            <input
              type="color"
              value={activeScene.background}
              onChange={(e) =>
                dispatchCommand(
                  { type: 'update_scene', sceneId: activeScene.id, props: { background: e.target.value } },
                  'Change scene background',
                )
              }
              className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer p-0"
            />
          </label>
        )}
      </div>

      {/* Right: Save, Load, Export, Help */}
      <div className="flex items-center gap-2 shrink-0">
        {serverStatusMsg ? (
          <span className="text-xs text-sky-400 animate-pulse">{serverStatusMsg}</span>
        ) : saveStatus === 'error' ? (
          <span className="text-[11px] text-rose-400" title={saveError ?? undefined}>
            Local save failed
          </span>
        ) : saveStatus === 'saved' ? (
          <span className="text-[11px] text-emerald-400/80 hidden lg:inline">Saved</span>
        ) : null}

        <ShortcutsDialog />

        <button
          type="button"
          onClick={handleSaveToServer}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition"
          title="Save project to server"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Save</span>
        </button>

        <button
          type="button"
          onClick={handleOpenProjectsModal}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition"
          title="Open saved server projects"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Open</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleImportJson(file);
            e.target.value = '';
          }}
        />

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={6}
              className="z-50 min-w-48 rounded-lg border border-slate-700 bg-slate-900 p-1.5 shadow-xl text-xs text-slate-200"
            >
              <DropdownMenu.Item
                onSelect={() => handleExportImage('image/png')}
                className="flex items-center gap-2 px-2.5 py-2 rounded hover:bg-slate-800 cursor-pointer outline-none"
              >
                <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
                Export Frame as PNG
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => handleExportImage('image/jpeg')}
                className="flex items-center gap-2 px-2.5 py-2 rounded hover:bg-slate-800 cursor-pointer outline-none"
              >
                <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                Export Frame as JPG
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="my-1 h-px bg-slate-800" />
              <DropdownMenu.Item
                onSelect={handleExportJson}
                className="flex items-center gap-2 px-2.5 py-2 rounded hover:bg-slate-800 cursor-pointer outline-none"
              >
                <FileJson className="w-3.5 h-3.5 text-amber-400" />
                Download Project JSON
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={() => fileInputRef.current?.click()}
                className="flex items-center gap-2 px-2.5 py-2 rounded hover:bg-slate-800 cursor-pointer outline-none"
              >
                <Upload className="w-3.5 h-3.5 text-violet-400" />
                Import Project JSON...
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>

      {/* Saved Server Projects Modal */}
      <Dialog.Root open={projectsModalOpen} onOpenChange={setProjectsModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/60 z-50" />
          <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <Dialog.Title className="text-sm font-semibold flex items-center gap-2 text-slate-100">
                <Cloud className="w-4 h-4 text-sky-400" />
                Saved Server Projects
              </Dialog.Title>
              <Dialog.Close className="p-1 rounded hover:bg-slate-800 text-slate-400">
                <X className="w-4 h-4" />
              </Dialog.Close>
            </div>
            {serverProjects.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No saved projects found on the API server yet. Click Save to persist the current project.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {serverProjects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleLoadServerProject(p.id)}
                    className="w-full text-left px-3 py-2.5 rounded-lg border border-slate-800 bg-slate-950/70 hover:border-sky-500/60 hover:bg-slate-800/70 transition flex items-center justify-between"
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-100">{p.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {p.scenes} scene(s) • {new Date(p.updatedAt).toLocaleString()}
                      </div>
                    </div>
                    <span className="text-[11px] text-sky-400 font-medium">Load</span>
                  </button>
                ))}
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </header>
  );
}
