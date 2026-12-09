import { evaluateLayerAtFrame, getLayerBounds, type Layer } from '@studio/core';
import type Konva from 'konva';
import { ShieldCheck, Magnet, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Group,
  Image as KonvaImage,
  Layer as KonvaLayer,
  Line,
  Rect,
  RegularPolygon,
  Stage,
  Star,
  Text,
  Transformer,
} from 'react-konva';
import { useStudioStore } from '../store/studioStore';

function useLoadedImage(url: string | undefined): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!url) {
      setImage(null);
      return;
    }
    let cancelled = false;
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) setImage(img);
    };
    img.onerror = () => {
      if (!cancelled) setImage(null);
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [url]);
  return image;
}

function ImageLayerNode({
  layer,
  url,
  commonProps,
}: {
  layer: Layer;
  url: string | undefined;
  commonProps: Record<string, unknown>;
}) {
  const img = useLoadedImage(url);
  const w = layer.width ?? 420;
  const h = layer.height ?? 300;
  if (!img) {
    return <Rect {...commonProps} width={w} height={h} fill="#1e293b" stroke="#475569" strokeWidth={2} />;
  }
  return <KonvaImage {...commonProps} image={img} width={w} height={h} />;
}

function RenderLayerNode({
  layer,
  frame,
  assets,
  isSelected,
  onSelect,
  onDragEnd,
  onDragMoveSnap,
  onTransformEnd,
  onStartTextEdit,
}: {
  layer: Layer;
  frame: number;
  assets: Record<string, { url: string }>;
  isSelected: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onDragEnd: (layer: Layer, x: number, y: number) => void;
  onDragMoveSnap: (layer: Layer, x: number, y: number) => { x: number; y: number };
  onTransformEnd: (layer: Layer, node: Konva.Node) => void;
  onStartTextEdit: (layer: Layer) => void;
}) {
  const evalState = evaluateLayerAtFrame(layer, frame);
  if (!evalState.active) return null;

  const commonProps = {
    id: layer.id,
    name: `studio-layer-${layer.id}`,
    x: evalState.x,
    y: evalState.y,
    scaleX: evalState.scale,
    scaleY: evalState.scale,
    rotation: evalState.rotation,
    opacity: evalState.opacity,
    draggable: !layer.locked,
    onClick: (e: Konva.KonvaEventObject<MouseEvent>) => {
      e.cancelBubble = true;
      onSelect(layer.id, e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey);
    },
    onTap: (e: Konva.KonvaEventObject<Event>) => {
      e.cancelBubble = true;
      onSelect(layer.id, false);
    },
    onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
      const snapped = onDragMoveSnap(layer, e.target.x(), e.target.y());
      e.target.x(snapped.x);
      e.target.y(snapped.y);
    },
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      onDragEnd(layer, Math.round(e.target.x()), Math.round(e.target.y()));
    },
    onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
      onTransformEnd(layer, e.target);
    },
  };

  if (layer.type === 'text') {
    const visibleLength =
      evalState.reveal < 1 ? Math.round(layer.text.length * evalState.reveal) : layer.text.length;
    const displayText = layer.text.slice(0, visibleLength);
    const bounds = getLayerBounds(layer);
    const fontStyle = layer.style.weight === 'bold' || layer.style.weight === 'semibold' ? 'bold' : 'normal';
    return (
      <Text
        {...commonProps}
        text={displayText}
        width={layer.width ?? bounds.width}
        fontFamily={layer.style.font}
        fontSize={layer.style.size}
        fontStyle={fontStyle}
        fill={layer.style.color}
        align={layer.style.align ?? 'left'}
        lineHeight={layer.style.lineHeight ?? 1.2}
        letterSpacing={layer.style.letterSpacing ?? 0}
        onDblClick={() => onStartTextEdit(layer)}
      />
    );
  }

  if (layer.type === 'shape') {
    const w = evalState.width ?? layer.width;
    const h = evalState.height ?? layer.height;
    const { fill, stroke, strokeWidth, cornerRadius, sides } = layer.style;

    switch (layer.shape) {
      case 'circle': {
        const radius = Math.min(w, h) / 2;
        return (
          <Circle
            {...commonProps}
            offsetX={-radius}
            offsetY={-radius}
            radius={radius}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth ?? 0}
          />
        );
      }
      case 'star': {
        const outerR = Math.min(w, h) / 2;
        return (
          <Star
            {...commonProps}
            offsetX={-outerR}
            offsetY={-outerR}
            numPoints={5}
            innerRadius={outerR * 0.45}
            outerRadius={outerR}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth ?? 0}
          />
        );
      }
      case 'polygon': {
        const r = Math.min(w, h) / 2;
        return (
          <RegularPolygon
            {...commonProps}
            offsetX={-r}
            offsetY={-r}
            sides={sides ?? 6}
            radius={r}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth ?? 0}
          />
        );
      }
      case 'line':
        return (
          <Line
            {...commonProps}
            points={[0, 0, w, 0]}
            stroke={stroke || fill}
            strokeWidth={strokeWidth || Math.max(4, h)}
            lineCap="round"
          />
        );
      case 'rect':
      default:
        return (
          <Rect
            {...commonProps}
            width={w}
            height={h}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth ?? 0}
            cornerRadius={cornerRadius ?? 0}
          />
        );
    }
  }

  if (layer.type === 'image') {
    return <ImageLayerNode layer={layer} url={assets[layer.assetId]?.url} commonProps={commonProps} />;
  }

  if (layer.type === 'video') {
    return (
      <Group {...commonProps}>
        <Rect width={layer.width} height={layer.height} fill="#0f172a" stroke="#38bdf8" strokeWidth={2} cornerRadius={8} />
        <Text
          text={`VIDEO CLIP\n${layer.name ?? layer.assetId}`}
          width={layer.width}
          y={layer.height / 2 - 20}
          align="center"
          fill="#94a3b8"
          fontSize={20}
        />
      </Group>
    );
  }

  if (layer.type === 'group') {
    return (
      <Group {...commonProps}>
        {layer.children.map((child) => (
          <RenderLayerNode
            key={child.id}
            layer={child}
            frame={frame}
            assets={assets}
            isSelected={isSelected}
            onSelect={onSelect}
            onDragEnd={onDragEnd}
            onDragMoveSnap={onDragMoveSnap}
            onTransformEnd={onTransformEnd}
            onStartTextEdit={onStartTextEdit}
          />
        ))}
      </Group>
    );
  }

  return null;
}

export function CanvasStage() {
  const project = useStudioStore((s) => s.project);
  const activeSceneId = useStudioStore((s) => s.activeSceneId);
  const selectedLayerIds = useStudioStore((s) => s.selectedLayerIds);
  const currentFrame = useStudioStore((s) => s.currentFrame);
  const zoom = useStudioStore((s) => s.zoom);
  const showSafeMargins = useStudioStore((s) => s.showSafeMargins);
  const snapEnabled = useStudioStore((s) => s.snapEnabled);

  const setSelectedLayers = useStudioStore((s) => s.setSelectedLayers);
  const toggleLayerSelection = useStudioStore((s) => s.toggleLayerSelection);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const setZoom = useStudioStore((s) => s.setZoom);
  const setShowSafeMargins = useStudioStore((s) => s.setShowSafeMargins);
  const setSnapEnabled = useStudioStore((s) => s.setSnapEnabled);
  const setCanvasController = useStudioStore((s) => s.setCanvasController);
  const setActiveScene = useStudioStore((s) => s.setActiveScene);
  const setCurrentFrame = useStudioStore((s) => s.setCurrentFrame);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const overlayLayerRef = useRef<Konva.Layer | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);

  const [containerSize, setContainerSize] = useState({ w: 900, h: 560 });
  const [snapGuides, setSnapGuides] = useState<{ x?: number; y?: number }>({});
  const [editingTextLayer, setEditingTextLayer] = useState<{ id: string; text: string } | null>(null);

  const activeScene = project.scenes.find((s) => s.id === activeSceneId) ?? project.scenes[0];

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setContainerSize({ w: rect.width, h: rect.height });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const displayScale = useMemo(() => {
    if (zoom !== 'fit') return zoom;
    const pad = 48;
    const availW = Math.max(200, containerSize.w - pad);
    const availH = Math.max(200, containerSize.h - pad);
    return Math.min(availW / project.size.w, availH / project.size.h, 1);
  }, [zoom, containerSize, project.size.w, project.size.h]);

  // Attach Transformer to selected nodes
  useEffect(() => {
    const tr = transformerRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;

    const nodes: Konva.Node[] = [];
    for (const id of selectedLayerIds) {
      const found = stage.findOne(`#${id}`);
      if (found) nodes.push(found);
    }
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedLayerIds, activeScene.layers, currentFrame, displayScale]);

  // Register canvas capture & export controller
  useEffect(() => {
    const exportStage = (mimeType: 'image/png' | 'image/jpeg', quality = 0.92): string | undefined => {
      const stage = stageRef.current;
      if (!stage) return undefined;
      const overlay = overlayLayerRef.current;
      if (overlay) {
        overlay.visible(false);
        overlay.getStage()?.batchDraw();
      }
      const dataUrl = stage.toDataURL({
        mimeType,
        quality,
        pixelRatio: 1 / displayScale,
      });
      if (overlay) {
        overlay.visible(true);
        overlay.getStage()?.batchDraw();
      }
      return dataUrl;
    };

    setCanvasController({
      exportImageDataUrl: exportStage,
      capturePreviewDataUrl: async (sceneId, frame) => {
        if (sceneId !== useStudioStore.getState().activeSceneId) {
          setActiveScene(sceneId);
        }
        if (frame !== useStudioStore.getState().currentFrame) {
          setCurrentFrame(frame);
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return exportStage('image/png', 0.85);
      },
    });
    return () => setCanvasController(null);
  }, [displayScale, setCanvasController, setActiveScene, setCurrentFrame]);

  const handleDragMoveSnap = (layer: Layer, x: number, y: number): { x: number; y: number } => {
    if (!snapEnabled) {
      if (snapGuides.x !== undefined || snapGuides.y !== undefined) setSnapGuides({});
      return { x, y };
    }
    const threshold = 12;
    const bounds = getLayerBounds(layer);
    const w = bounds.width * layer.scale;
    const h = bounds.height * layer.scale;
    const canvasCenterX = project.size.w / 2;
    const canvasCenterY = project.size.h / 2;
    const safeX = Math.round(project.size.w * 0.05);
    const safeY = Math.round(project.size.h * 0.05);

    let nextX = x;
    let nextY = y;
    const guides: { x?: number; y?: number } = {};

    if (Math.abs(x + w / 2 - canvasCenterX) < threshold) {
      nextX = Math.round(canvasCenterX - w / 2);
      guides.x = canvasCenterX;
    } else if (Math.abs(x - safeX) < threshold) {
      nextX = safeX;
      guides.x = safeX;
    }

    if (Math.abs(y + h / 2 - canvasCenterY) < threshold) {
      nextY = Math.round(canvasCenterY - h / 2);
      guides.y = canvasCenterY;
    } else if (Math.abs(y - safeY) < threshold) {
      nextY = safeY;
      guides.y = safeY;
    }

    setSnapGuides(guides);
    return { x: nextX, y: nextY };
  };

  const handleDragEnd = (layer: Layer, x: number, y: number) => {
    setSnapGuides({});
    dispatchCommand({ type: 'update_layer', layerId: layer.id, props: { x, y } }, `Move ${layer.name ?? layer.type}`);
  };

  const handleTransformEnd = (layer: Layer, node: Konva.Node) => {
    const scaleX = node.scaleX();
    const scaleY = node.scaleY();
    const rotation = Math.round(node.rotation());
    const x = Math.round(node.x());
    const y = Math.round(node.y());

    if (layer.type === 'shape' || layer.type === 'image') {
      const nextW = Math.max(12, Math.round((layer.width ?? 200) * scaleX));
      const nextH = Math.max(4, Math.round((layer.height ?? 200) * scaleY));
      node.scaleX(1);
      node.scaleY(1);
      dispatchCommand(
        {
          type: 'update_layer',
          layerId: layer.id,
          props: { x, y, width: nextW, height: nextH, scale: 1, rotation },
        },
        `Transform ${layer.name ?? layer.type}`,
      );
    } else {
      const avgScale = Number(((scaleX + scaleY) / 2).toFixed(3));
      node.scaleX(avgScale);
      node.scaleY(avgScale);
      dispatchCommand(
        {
          type: 'update_layer',
          layerId: layer.id,
          props: { x, y, scale: avgScale, rotation },
        },
        `Transform ${layer.name ?? layer.type}`,
      );
    }
  };

  const safeX = Math.round(project.size.w * 0.05);
  const safeY = Math.round(project.size.h * 0.05);
  const safeW = project.size.w - safeX * 2;
  const safeH = project.size.h - safeY * 2;

  return (
    <main className="flex-1 flex flex-col bg-slate-950 relative min-w-0 min-h-0">
      {/* Canvas Area */}
      <div
        ref={containerRef}
        className="flex-1 flex items-center justify-center overflow-auto relative p-6 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:20px_20px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setSelectedLayers([]);
          }
        }}
      >
        <div
          className="shadow-2xl ring-1 ring-slate-700/80 relative"
          style={{
            width: Math.round(project.size.w * displayScale),
            height: Math.round(project.size.h * displayScale),
          }}
        >
          <Stage
            ref={stageRef}
            width={Math.round(project.size.w * displayScale)}
            height={Math.round(project.size.h * displayScale)}
            scaleX={displayScale}
            scaleY={displayScale}
            onMouseDown={(e) => {
              if (e.target === e.target.getStage() || e.target.name() === 'canvas-bg') {
                setSelectedLayers([]);
              }
            }}
          >
            {/* Content Layer */}
            <KonvaLayer>
              <Rect name="canvas-bg" x={0} y={0} width={project.size.w} height={project.size.h} fill={activeScene.background} />
              {activeScene.layers.map((layer) => (
                <RenderLayerNode
                  key={layer.id}
                  layer={layer}
                  frame={currentFrame}
                  assets={project.assets}
                  isSelected={selectedLayerIds.includes(layer.id)}
                  onSelect={(id, additive) => (additive ? toggleLayerSelection(id) : setSelectedLayers([id]))}
                  onDragEnd={handleDragEnd}
                  onDragMoveSnap={handleDragMoveSnap}
                  onTransformEnd={handleTransformEnd}
                  onStartTextEdit={(l) => {
                    if (l.type === 'text') {
                      setEditingTextLayer({ id: l.id, text: l.text });
                    }
                  }}
                />
              ))}
            </KonvaLayer>

            {/* Editor Overlay Layer (excluded during PNG/JPG export & AI preview capture) */}
            <KonvaLayer ref={overlayLayerRef}>
              {showSafeMargins && (
                <Rect
                  x={safeX}
                  y={safeY}
                  width={safeW}
                  height={safeH}
                  stroke="#38bdf8"
                  strokeWidth={2 / displayScale}
                  dash={[10 / displayScale, 8 / displayScale]}
                  opacity={0.4}
                  listening={false}
                />
              )}
              {snapGuides.x !== undefined && (
                <Line
                  points={[snapGuides.x, 0, snapGuides.x, project.size.h]}
                  stroke="#f43f5e"
                  strokeWidth={2 / displayScale}
                  listening={false}
                />
              )}
              {snapGuides.y !== undefined && (
                <Line
                  points={[0, snapGuides.y, project.size.w, snapGuides.y]}
                  stroke="#f43f5e"
                  strokeWidth={2 / displayScale}
                  listening={false}
                />
              )}
              <Transformer
                ref={transformerRef}
                rotateEnabled
                borderStroke="#38bdf8"
                anchorStroke="#38bdf8"
                anchorFill="#0f172a"
                anchorSize={9}
                boundBoxFunc={(oldBox, newBox) => {
                  if (newBox.width < 8 || newBox.height < 8) return oldBox;
                  return newBox;
                }}
              />
            </KonvaLayer>
          </Stage>
        </div>

        {/* Inline text quick-edit modal */}
        {editingTextLayer && (
          <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-30 bg-slate-900 border border-sky-500/60 rounded-xl p-3 shadow-2xl w-96">
            <div className="text-[11px] font-medium text-sky-400 mb-1.5">Edit Text</div>
            <textarea
              autoFocus
              rows={3}
              value={editingTextLayer.text}
              onChange={(e) => setEditingTextLayer({ ...editingTextLayer, text: e.target.value })}
              className="w-full rounded bg-slate-950 border border-slate-700 p-2 text-xs text-slate-100 outline-none focus:border-sky-500"
            />
            <div className="flex justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={() => setEditingTextLayer(null)}
                className="px-2.5 py-1 rounded text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatchCommand({
                    type: 'update_layer',
                    layerId: editingTextLayer.id,
                    props: { text: editingTextLayer.text },
                  });
                  setEditingTextLayer(null);
                }}
                className="px-3 py-1 rounded text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white"
              >
                Apply
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Canvas Floating Controls */}
      <div className="h-9 border-t border-slate-800 bg-slate-900/90 px-3 flex items-center justify-between text-xs text-slate-400 shrink-0">
        <div className="flex items-center gap-3">
          <span>
            {project.size.w} × {project.size.h}px
          </span>
          <button
            type="button"
            onClick={() => setShowSafeMargins(!showSafeMargins)}
            className={`flex items-center gap-1 px-2 py-0.5 rounded transition ${
              showSafeMargins ? 'bg-sky-500/20 text-sky-300' : 'hover:bg-slate-800 text-slate-400'
            }`}
            title="Toggle 5% safe margins"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Safe Margin
          </button>
          <button
            type="button"
            onClick={() => setSnapEnabled(!snapEnabled)}
            className={`flex items-center gap-1 px-2 py-0.5 rounded transition ${
              snapEnabled ? 'bg-sky-500/20 text-sky-300' : 'hover:bg-slate-800 text-slate-400'
            }`}
            title="Toggle center & margin snapping"
          >
            <Magnet className="w-3.5 h-3.5" />
            Snap
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom(Math.max(0.15, Number((displayScale - 0.1).toFixed(2))))}
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom('fit')}
            className={`px-2 py-0.5 rounded text-[11px] ${
              zoom === 'fit' ? 'bg-slate-800 text-slate-100' : 'hover:bg-slate-800'
            }`}
          >
            Fit ({Math.round(displayScale * 100)}%)
          </button>
          <button
            type="button"
            onClick={() => setZoom(Math.min(2, Number((displayScale + 0.1).toFixed(2))))}
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </main>
  );
}
