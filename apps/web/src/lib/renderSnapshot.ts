import { evaluateLayerAtFrame, getLayerBounds, type Layer, type Project } from '@studio/core';
import Konva from 'konva';

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function addKonvaNode(
  parent: Konva.Layer | Konva.Group,
  layer: Layer,
  frame: number,
  project: Project,
): Promise<void> {
  const evalState = evaluateLayerAtFrame(layer, frame);
  if (!evalState.active) return;

  const baseConfig: Konva.NodeConfig = {
    x: evalState.x,
    y: evalState.y,
    scaleX: evalState.scale,
    scaleY: evalState.scale,
    rotation: evalState.rotation,
    opacity: evalState.opacity,
  };

  if (layer.type === 'text') {
    const visibleLength =
      evalState.reveal < 1 ? Math.round(layer.text.length * evalState.reveal) : layer.text.length;
    const displayText = layer.text.slice(0, visibleLength);
    const bounds = getLayerBounds(layer);
    const fontStyle = layer.style.weight === 'bold' || layer.style.weight === 'semibold' ? 'bold' : 'normal';
    parent.add(
      new Konva.Text({
        ...baseConfig,
        text: displayText,
        width: layer.width ?? bounds.width,
        fontFamily: layer.style.font,
        fontSize: layer.style.size,
        fontStyle,
        fill: layer.style.color,
        align: layer.style.align ?? 'left',
        lineHeight: layer.style.lineHeight ?? 1.2,
        letterSpacing: layer.style.letterSpacing ?? 0,
      }),
    );
    return;
  }

  if (layer.type === 'shape') {
    const w = evalState.width ?? layer.width;
    const h = evalState.height ?? layer.height;
    const { fill, stroke, strokeWidth, cornerRadius, sides } = layer.style;

    switch (layer.shape) {
      case 'circle': {
        const radius = Math.min(w, h) / 2;
        parent.add(
          new Konva.Circle({
            ...baseConfig,
            offsetX: -radius,
            offsetY: -radius,
            radius,
            fill,
            stroke,
            strokeWidth: strokeWidth ?? 0,
          }),
        );
        return;
      }
      case 'star': {
        const outerR = Math.min(w, h) / 2;
        parent.add(
          new Konva.Star({
            ...baseConfig,
            offsetX: -outerR,
            offsetY: -outerR,
            numPoints: 5,
            innerRadius: outerR * 0.45,
            outerRadius: outerR,
            fill,
            stroke,
            strokeWidth: strokeWidth ?? 0,
          }),
        );
        return;
      }
      case 'polygon': {
        const r = Math.min(w, h) / 2;
        parent.add(
          new Konva.RegularPolygon({
            ...baseConfig,
            offsetX: -r,
            offsetY: -r,
            sides: sides ?? 6,
            radius: r,
            fill,
            stroke,
            strokeWidth: strokeWidth ?? 0,
          }),
        );
        return;
      }
      case 'line':
        parent.add(
          new Konva.Line({
            ...baseConfig,
            points: [0, 0, w, 0],
            stroke: stroke || fill,
            strokeWidth: strokeWidth || Math.max(4, h),
            lineCap: 'round',
          }),
        );
        return;
      case 'rect':
      default:
        parent.add(
          new Konva.Rect({
            ...baseConfig,
            width: w,
            height: h,
            fill,
            stroke,
            strokeWidth: strokeWidth ?? 0,
            cornerRadius: cornerRadius ?? 0,
          }),
        );
        return;
    }
  }

  if (layer.type === 'image') {
    const w = layer.width ?? 420;
    const h = layer.height ?? 300;
    const url = project.assets[layer.assetId]?.url;
    const img = url ? await loadImage(url) : null;
    if (img) {
      parent.add(new Konva.Image({ ...baseConfig, image: img, width: w, height: h }));
    } else {
      parent.add(new Konva.Rect({ ...baseConfig, width: w, height: h, fill: '#1e293b', stroke: '#475569' }));
    }
    return;
  }

  if (layer.type === 'group') {
    const grp = new Konva.Group(baseConfig);
    for (const child of layer.children) {
      await addKonvaNode(grp, child, frame, project);
    }
    parent.add(grp);
  }
}

export async function renderSceneSnapshot(
  project: Project,
  sceneId: string,
  frame: number,
  maxWidth = 960,
): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;
  const scene = project.scenes.find((s) => s.id === sceneId);
  if (!scene) return undefined;

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '-10000px';
  container.style.pointerEvents = 'none';
  document.body.appendChild(container);

  const scale = Math.min(1, maxWidth / project.size.w);
  const outW = Math.max(1, Math.round(project.size.w * scale));
  const outH = Math.max(1, Math.round(project.size.h * scale));

  let stage: Konva.Stage | null = null;
  try {
    stage = new Konva.Stage({
      container,
      width: outW,
      height: outH,
      scaleX: scale,
      scaleY: scale,
    });

    const konvaLayer = new Konva.Layer();
    stage.add(konvaLayer);

    konvaLayer.add(
      new Konva.Rect({
        x: 0,
        y: 0,
        width: project.size.w,
        height: project.size.h,
        fill: scene.background,
      }),
    );

    for (const layer of scene.layers) {
      await addKonvaNode(konvaLayer, layer, frame, project);
    }

    konvaLayer.draw();
    return stage.toDataURL({ mimeType: 'image/png', quality: 0.85 });
  } finally {
    stage?.destroy();
    container.remove();
  }
}
