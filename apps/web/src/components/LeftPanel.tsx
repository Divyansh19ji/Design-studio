import * as Tabs from '@radix-ui/react-tabs';
import { BUILTIN_SAMPLE_ASSETS, STUDIO_TEMPLATES, type Layer } from '@studio/core';
import {
  ArrowDown,
  ArrowUp,
  Circle,
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Lock,
  Minus,
  Search,
  Shapes,
  Square,
  Star,
  Trash2,
  Type,
  Ungroup,
  Unlock,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useStudioStore } from '../store/studioStore';

function LayerRow({
  layer,
  depth,
  index,
  siblingCount,
  sceneId,
  selectedIds,
  onSelect,
  onToggleSelect,
}: {
  layer: Layer;
  depth: number;
  index: number;
  siblingCount: number;
  sceneId: string;
  selectedIds: string[];
  onSelect: (id: string) => void;
  onToggleSelect: (id: string) => void;
}) {
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const isSelected = selectedIds.includes(layer.id);

  return (
    <div>
      <div
        onClick={(e) => (e.shiftKey || e.metaKey || e.ctrlKey ? onToggleSelect(layer.id) : onSelect(layer.id))}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        className={`group flex items-center justify-between gap-1 pr-2 py-1.5 rounded-md text-xs cursor-pointer transition ${
          isSelected ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40' : 'hover:bg-slate-800/70 text-slate-300 border border-transparent'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] uppercase px-1 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0">
            {layer.type}
          </span>
          <span className="truncate font-medium">
            {layer.name || (layer.type === 'text' ? layer.text : layer.id)}
          </span>
        </div>

        <div className="flex items-center gap-0.5 opacity-75 group-hover:opacity-100 shrink-0">
          {depth === 0 && (
            <>
              <button
                type="button"
                disabled={index === siblingCount - 1}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatchCommand({ type: 'reorder_layer', sceneId, layerId: layer.id, toIndex: index + 1 });
                }}
                title="Bring forward"
                className="p-1 rounded hover:bg-slate-700 disabled:opacity-25"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={index === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatchCommand({ type: 'reorder_layer', sceneId, layerId: layer.id, toIndex: index - 1 });
                }}
                title="Send backward"
                className="p-1 rounded hover:bg-slate-700 disabled:opacity-25"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dispatchCommand({ type: 'update_layer', layerId: layer.id, props: { visible: !layer.visible } });
            }}
            title={layer.visible ? 'Hide layer' : 'Show layer'}
            className="p-1 rounded hover:bg-slate-700"
          >
            {layer.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-slate-500" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dispatchCommand({ type: 'update_layer', layerId: layer.id, props: { locked: !layer.locked } });
            }}
            title={layer.locked ? 'Unlock' : 'Lock'}
            className="p-1 rounded hover:bg-slate-700"
          >
            {layer.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {layer.type === 'group' &&
        layer.children.map((child, childIdx) => (
          <LayerRow
            key={child.id}
            layer={child}
            depth={depth + 1}
            index={childIdx}
            siblingCount={layer.children.length}
            sceneId={sceneId}
            selectedIds={selectedIds}
            onSelect={onSelect}
            onToggleSelect={onToggleSelect}
          />
        ))}
    </div>
  );
}

export function LeftPanel() {
  const project = useStudioStore((s) => s.project);
  const activeSceneId = useStudioStore((s) => s.activeSceneId);
  const selectedLayerIds = useStudioStore((s) => s.selectedLayerIds);
  const leftTab = useStudioStore((s) => s.leftTab);
  const setLeftTab = useStudioStore((s) => s.setLeftTab);
  const setSelectedLayers = useStudioStore((s) => s.setSelectedLayers);
  const toggleLayerSelection = useStudioStore((s) => s.toggleLayerSelection);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const loadTemplate = useStudioStore((s) => s.loadTemplate);
  const newBlankProject = useStudioStore((s) => s.newBlankProject);
  const uploadAssetFile = useStudioStore((s) => s.uploadAssetFile);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [layerQuery, setLayerQuery] = useState('');
  const activeScene = project.scenes.find((s) => s.id === activeSceneId) ?? project.scenes[0];

  const allAssets = {
    ...BUILTIN_SAMPLE_ASSETS,
    ...project.assets,
  };

  const addTextPreset = (variant: 'heading' | 'subheading' | 'body') => {
    const cfg =
      variant === 'heading'
        ? { name: 'Heading', text: 'Bold Headline', size: 88, weight: 'bold' as const }
        : variant === 'subheading'
          ? { name: 'Subheading', text: 'Supporting Subtitle', size: 46, weight: 'semibold' as const }
          : { name: 'Body Text', text: 'Edit this body copy in Properties.', size: 30, weight: 'normal' as const };

    dispatchCommand({
      type: 'add_layer',
      sceneId: activeScene.id,
      layerType: 'text',
      props: {
        name: cfg.name,
        text: cfg.text,
        x: Math.round(project.size.w * 0.15),
        y: Math.round(project.size.h * 0.42),
        width: Math.round(project.size.w * 0.7),
        style: { font: 'Inter', size: cfg.size, color: '#ffffff', weight: cfg.weight, align: 'center' },
      },
    });
  };

  const addShapePreset = (shape: 'rect' | 'circle' | 'star' | 'polygon' | 'line') => {
    dispatchCommand({
      type: 'add_layer',
      sceneId: activeScene.id,
      layerType: 'shape',
      props: {
        name: `${shape[0].toUpperCase()}${shape.slice(1)}`,
        shape,
        x: Math.round(project.size.w / 2 - 140),
        y: Math.round(project.size.h / 2 - 140),
        width: 280,
        height: shape === 'line' ? 8 : shape === 'rect' ? 180 : 280,
        style: {
          fill: shape === 'star' ? '#f59e0b' : shape === 'circle' ? '#ec4899' : '#3b82f6',
          stroke: shape === 'line' ? '#38bdf8' : undefined,
          strokeWidth: shape === 'line' ? 6 : 0,
          cornerRadius: shape === 'rect' ? 20 : 0,
        },
      },
    });
  };

  const addAssetToCanvas = (assetId: string) => {
    const asset = allAssets[assetId];
    if (!asset) return;
    if (!project.assets[assetId]) {
      dispatchCommand({
        type: 'batch',
        label: `Add ${asset.name}`,
        commands: [
          { type: 'add_asset', asset },
          {
            type: 'add_layer',
            sceneId: activeScene.id,
            layerType: asset.type,
            props: {
              name: asset.name,
              assetId: asset.id,
              x: Math.round(project.size.w / 2 - (asset.width ?? 420) / 2),
              y: Math.round(project.size.h / 2 - (asset.height ?? 300) / 2),
              width: asset.width ?? 420,
              height: asset.height ?? 300,
            },
          },
        ],
      });
    } else {
      dispatchCommand({
        type: 'add_layer',
        sceneId: activeScene.id,
        layerType: asset.type,
        props: {
          name: asset.name,
          assetId: asset.id,
          x: Math.round(project.size.w / 2 - (asset.width ?? 420) / 2),
          y: Math.round(project.size.h / 2 - (asset.height ?? 300) / 2),
          width: asset.width ?? 420,
          height: asset.height ?? 300,
        },
      });
    }
  };

  const selectedGroup =
    selectedLayerIds.length === 1
      ? activeScene.layers.find((l) => l.id === selectedLayerIds[0] && l.type === 'group')
      : undefined;

  return (
    <aside className="w-68 border-r border-slate-800 bg-slate-900/90 flex flex-col shrink-0 min-h-0">
      <Tabs.Root
        value={leftTab}
        onValueChange={(v) => setLeftTab(v as 'create' | 'layers' | 'templates')}
        className="flex flex-col h-full min-h-0"
      >
        <Tabs.List className="grid grid-cols-3 border-b border-slate-800 p-1 gap-1 bg-slate-950/60 shrink-0">
          <Tabs.Trigger
            value="create"
            className="flex items-center justify-center gap-1 py-1.5 rounded text-xs font-medium text-slate-400 data-[state=active]:bg-slate-800 data-[state=active]:text-slate-100"
          >
            <Shapes className="w-3.5 h-3.5" />
            Create
          </Tabs.Trigger>
          <Tabs.Trigger
            value="layers"
            className="flex items-center justify-center gap-1 py-1.5 rounded text-xs font-medium text-slate-400 data-[state=active]:bg-slate-800 data-[state=active]:text-slate-100"
          >
            <Layers className="w-3.5 h-3.5" />
            Layers
          </Tabs.Trigger>
          <Tabs.Trigger
            value="templates"
            className="flex items-center justify-center gap-1 py-1.5 rounded text-xs font-medium text-slate-400 data-[state=active]:bg-slate-800 data-[state=active]:text-slate-100"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            Templates
          </Tabs.Trigger>
        </Tabs.List>

        {/* CREATE TAB */}
        <Tabs.Content value="create" className="flex-1 overflow-y-auto p-3 space-y-5">
          <section>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Text</h3>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => addTextPreset('heading')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 text-left transition"
              >
                <Type className="w-4 h-4 text-sky-400" />
                <div>
                  <div className="text-xs font-semibold text-slate-100">Add Heading</div>
                  <div className="text-[11px] text-slate-400">Large display title</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => addTextPreset('subheading')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 text-left transition"
              >
                <Type className="w-3.5 h-3.5 text-indigo-400" />
                <div>
                  <div className="text-xs font-medium text-slate-200">Add Subheading</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => addTextPreset('body')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 text-left transition"
              >
                <Type className="w-3 h-3 text-slate-400" />
                <div>
                  <div className="text-xs text-slate-300">Add Body Copy</div>
                </div>
              </button>
            </div>
          </section>

          <section>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Shapes</h3>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => addShapePreset('rect')}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 text-[11px] text-slate-200"
              >
                <Square className="w-4 h-4 text-sky-400" />
                Rect
              </button>
              <button
                type="button"
                onClick={() => addShapePreset('circle')}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 text-[11px] text-slate-200"
              >
                <Circle className="w-4 h-4 text-pink-400" />
                Circle
              </button>
              <button
                type="button"
                onClick={() => addShapePreset('star')}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 text-[11px] text-slate-200"
              >
                <Star className="w-4 h-4 text-amber-400" />
                Star
              </button>
              <button
                type="button"
                onClick={() => addShapePreset('polygon')}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 text-[11px] text-slate-200"
              >
                <Shapes className="w-4 h-4 text-emerald-400" />
                Polygon
              </button>
              <button
                type="button"
                onClick={() => addShapePreset('line')}
                className="flex flex-col items-center gap-1.5 py-2.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 text-[11px] text-slate-200"
              >
                <Minus className="w-4 h-4 text-cyan-400" />
                Line
              </button>
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Assets</h3>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 font-medium"
              >
                <Upload className="w-3 h-3" />
                Upload
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadAssetFile(f);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {Object.values(allAssets).map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => addAssetToCanvas(asset.id)}
                  className="group rounded-lg border border-slate-800 bg-slate-950/70 hover:border-sky-500/60 overflow-hidden text-left transition"
                >
                  <div className="h-16 bg-slate-900 flex items-center justify-center overflow-hidden">
                    {asset.type === 'image' ? (
                      <img src={asset.url} alt={asset.name} className="w-full h-full object-contain p-1" />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-500" />
                    )}
                  </div>
                  <div className="px-2 py-1 text-[11px] text-slate-300 truncate">{asset.name}</div>
                </button>
              ))}
            </div>
          </section>
        </Tabs.Content>

        {/* LAYERS TAB */}
        <Tabs.Content value="layers" className="flex-1 flex flex-col min-h-0 p-2">
          <div className="flex items-center justify-between gap-1 pb-2 mb-2 border-b border-slate-800 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={selectedLayerIds.length < 2}
                onClick={() =>
                  dispatchCommand({
                    type: 'group_layers',
                    sceneId: activeScene.id,
                    layerIds: selectedLayerIds,
                  })
                }
                title="Group selected layers (Shift+click to multi-select)"
                className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-[11px] text-slate-200"
              >
                <FolderPlus className="w-3 h-3" />
                Group
              </button>
              <button
                type="button"
                disabled={!selectedGroup}
                onClick={() => {
                  if (selectedGroup) {
                    dispatchCommand({
                      type: 'ungroup_layer',
                      sceneId: activeScene.id,
                      groupId: selectedGroup.id,
                    });
                  }
                }}
                title="Ungroup selected group"
                className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-[11px] text-slate-200"
              >
                <Ungroup className="w-3 h-3" />
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={selectedLayerIds.length !== 1}
                onClick={() => dispatchCommand({ type: 'duplicate_layer', layerId: selectedLayerIds[0] })}
                title="Duplicate (Ctrl+D)"
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={selectedLayerIds.length === 0}
                onClick={() => {
                  for (const id of selectedLayerIds) {
                    dispatchCommand({ type: 'delete_layer', layerId: id });
                  }
                }}
                title="Delete (Del)"
                className="p-1.5 rounded bg-slate-800 hover:bg-red-900/70 disabled:opacity-35 text-red-300"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="relative mb-2 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={layerQuery}
              onChange={(e) => setLayerQuery(e.target.value)}
              placeholder="Filter layers..."
              className="w-full pl-7 pr-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-0.5">
            {activeScene.layers.length === 0 ? (
              <div className="text-xs text-slate-500 text-center py-8">
                No layers yet. Add text, shapes, or ask the AI assistant!
              </div>
            ) : (
              [...activeScene.layers]
                .reverse()
                .filter((l) => {
                  const q = layerQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    (l.name ?? '').toLowerCase().includes(q) ||
                    l.type.toLowerCase().includes(q) ||
                    l.id.toLowerCase().includes(q) ||
                    (l.type === 'text' && l.text.toLowerCase().includes(q))
                  );
                })
                .map((layer, revIdx) => {
                  const realIdx = activeScene.layers.findIndex((x) => x.id === layer.id);
                  return (
                    <LayerRow
                      key={layer.id}
                      layer={layer}
                      depth={0}
                      index={realIdx >= 0 ? realIdx : revIdx}
                      siblingCount={activeScene.layers.length}
                      sceneId={activeScene.id}
                      selectedIds={selectedLayerIds}
                      onSelect={(id) => setSelectedLayers([id])}
                      onToggleSelect={toggleLayerSelection}
                    />
                  );
                })
            )}
          </div>
        </Tabs.Content>

        {/* TEMPLATES TAB */}
        <Tabs.Content value="templates" className="flex-1 overflow-y-auto p-3 space-y-2.5">
          <button
            type="button"
            onClick={newBlankProject}
            className="w-full px-3 py-2.5 rounded-lg border border-dashed border-slate-700 hover:border-sky-500 text-xs font-medium text-slate-300 hover:text-sky-300 transition text-left"
          >
            + New Blank Canvas (1920 × 1080)
          </button>

          {STUDIO_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => loadTemplate(tpl.id)}
              className="w-full p-3 rounded-lg border border-slate-800 bg-slate-950/70 hover:border-sky-500/60 hover:bg-slate-800/60 text-left transition space-y-1"
            >
              <div className="text-xs font-semibold text-slate-100">{tpl.name}</div>
              <div className="text-[11px] text-slate-400 leading-relaxed">{tpl.description}</div>
              <div className="text-[10px] text-sky-400 pt-1">
                {tpl.project.size.w}×{tpl.project.size.h} • {tpl.project.scenes[0].layers.length} layers
              </div>
            </button>
          ))}
        </Tabs.Content>
      </Tabs.Root>
    </aside>
  );
}
