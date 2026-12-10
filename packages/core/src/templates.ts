import { createId, type Asset, type Project } from './schema.js';

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const BUILTIN_SAMPLE_ASSETS: Record<string, Asset> = {
  asset_gradient_orb: {
    id: 'asset_gradient_orb',
    type: 'image',
    name: 'Gradient Orb',
    width: 512,
    height: 512,
    url: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
        <defs>
          <radialGradient id="g" cx="35%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#38bdf8"/>
            <stop offset="55%" stop-color="#6366f1"/>
            <stop offset="100%" stop-color="#ec4899"/>
          </radialGradient>
        </defs>
        <circle cx="256" cy="256" r="220" fill="url(#g)"/>
      </svg>`,
    ),
  },
  asset_grid_badge: {
    id: 'asset_grid_badge',
    type: 'image',
    name: 'Studio Badge',
    width: 480,
    height: 240,
    url: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0ea5e9"/>
            <stop offset="100%" stop-color="#8b5cf6"/>
          </linearGradient>
        </defs>
        <rect x="8" y="8" width="464" height="224" rx="36" fill="url(#bg)"/>
        <rect x="28" y="28" width="424" height="184" rx="24" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="3"/>
        <circle cx="96" cy="120" r="34" fill="#ffffff" fill-opacity="0.9"/>
        <polygon points="88,104 116,120 88,136" fill="#6366f1"/>
        <text x="155" y="114" fill="#ffffff" font-family="Inter, sans-serif" font-size="30" font-weight="700">MOTION READY</text>
        <text x="155" y="148" fill="#e0e7ff" font-family="Inter, sans-serif" font-size="18">AI Design Studio</text>
      </svg>`,
    ),
  },
};

export interface StudioTemplate {
  id: string;
  name: string;
  description: string;
  project: Project;
}

export const STUDIO_TEMPLATES: StudioTemplate[] = [
  {
    id: 'tpl_launch_intro',
    name: 'Product Launch Intro (16:9)',
    description: 'Animated headline, accent card, and call-to-action with keyframes.',
    project: {
      version: 1,
      revision: 1,
      id: 'proj_launch_intro',
      name: 'Product Launch Intro',
      fps: 30,
      size: { w: 1920, h: 1080 },
      assets: { ...BUILTIN_SAMPLE_ASSETS },
      scenes: [
        {
          id: 's1',
          name: 'Hero Reveal',
          duration: 150,
          background: '#090d16',
          layers: [
            {
              id: 'bg_orb',
              name: 'Glow Orb',
              type: 'image',
              assetId: 'asset_gradient_orb',
              start: 0,
              end: 150,
              x: 1180,
              y: 120,
              width: 640,
              height: 640,
              scale: 1,
              rotation: 0,
              opacity: 0.45,
              visible: true,
              locked: false,
              fit: 'contain',
              keyframes: {
                scale: [
                  { f: 0, v: 0.7 },
                  { f: 45, v: 1.05, ease: 'outCubic' },
                  { f: 150, v: 1.15, ease: 'inOutSine' },
                ],
              },
            },
            {
              id: 'badge_pill',
              name: 'Badge Pill',
              type: 'shape',
              shape: 'rect',
              start: 0,
              end: 150,
              x: 160,
              y: 260,
              width: 260,
              height: 54,
              scale: 1,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              style: { fill: '#1e293b', stroke: '#38bdf8', strokeWidth: 2, cornerRadius: 27 },
              keyframes: {
                opacity: [
                  { f: 0, v: 0 },
                  { f: 15, v: 1, ease: 'outQuad' },
                ],
              },
            },
            {
              id: 'badge_label',
              name: 'Badge Text',
              type: 'text',
              text: 'NEW RELEASE',
              start: 0,
              end: 150,
              x: 196,
              y: 274,
              width: 200,
              height: 30,
              scale: 1,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              style: { font: 'Inter', size: 22, color: '#38bdf8', weight: 'bold', align: 'center' },
              keyframes: {
                opacity: [
                  { f: 0, v: 0 },
                  { f: 18, v: 1, ease: 'outQuad' },
                ],
              },
            },
            {
              id: 'hero_title',
              name: 'Hero Title',
              type: 'text',
              text: 'Design & Animate\nWith One Prompt',
              start: 5,
              end: 150,
              x: 160,
              y: 360,
              width: 1120,
              height: 240,
              scale: 1,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              style: { font: 'Inter', size: 96, color: '#f8fafc', weight: 'bold', align: 'left', lineHeight: 1.15 },
              keyframes: {
                x: [
                  { f: 5, v: -200 },
                  { f: 35, v: 160, ease: 'outCubic' },
                ],
                opacity: [
                  { f: 5, v: 0 },
                  { f: 22, v: 1, ease: 'outQuad' },
                ],
              },
            },
            {
              id: 'hero_sub',
              name: 'Subtitle',
              type: 'text',
              text: 'Graphic design, motion keyframes, and AI editing on one unified canvas.',
              start: 20,
              end: 150,
              x: 160,
              y: 630,
              width: 960,
              height: 90,
              scale: 1,
              rotation: 0,
              opacity: 0.88,
              visible: true,
              locked: false,
              style: { font: 'Inter', size: 34, color: '#cbd5e1', weight: 'normal', align: 'left', lineHeight: 1.35 },
              keyframes: {
                y: [
                  { f: 20, v: 690 },
                  { f: 45, v: 630, ease: 'outCubic' },
                ],
                opacity: [
                  { f: 20, v: 0 },
                  { f: 40, v: 0.88, ease: 'outQuad' },
                ],
              },
            },
          ],
        },
      ],
    },
  },
  {
    id: 'tpl_square_poster',
    name: 'Square Event Poster (1:1)',
    description: '1080x1080 graphic design poster with bold typography and geometric shapes.',
    project: {
      version: 1,
      revision: 1,
      id: 'proj_square_poster',
      name: 'Square Event Poster',
      fps: 30,
      size: { w: 1080, h: 1080 },
      assets: { ...BUILTIN_SAMPLE_ASSETS },
      scenes: [
        {
          id: 's1',
          name: 'Poster',
          duration: 90,
          background: '#18181b',
          layers: [
            {
              id: 'poster_accent',
              name: 'Accent Block',
              type: 'shape',
              shape: 'rect',
              start: 0,
              end: 90,
              x: 90,
              y: 90,
              width: 900,
              height: 900,
              scale: 1,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              style: { fill: '#27272a', stroke: '#f59e0b', strokeWidth: 4, cornerRadius: 32 },
            },
            {
              id: 'poster_circle',
              name: 'Sun Circle',
              type: 'shape',
              shape: 'circle',
              start: 0,
              end: 90,
              x: 680,
              y: 180,
              width: 220,
              height: 220,
              scale: 1,
              rotation: 0,
              opacity: 0.9,
              visible: true,
              locked: false,
              style: { fill: '#f59e0b' },
            },
            {
              id: 'poster_heading',
              name: 'Event Title',
              type: 'text',
              text: 'CREATIVE\nSUMMIT\n2027',
              start: 0,
              end: 90,
              x: 150,
              y: 360,
              width: 780,
              height: 360,
              scale: 1,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              style: { font: 'Inter', size: 108, color: '#fafafa', weight: 'bold', align: 'left', lineHeight: 1.08 },
            },
            {
              id: 'poster_footer',
              name: 'Date Line',
              type: 'text',
              text: 'SAN FRANCISCO  •  OCT 14–16',
              start: 0,
              end: 90,
              x: 150,
              y: 840,
              width: 780,
              height: 50,
              scale: 1,
              rotation: 0,
              opacity: 0.85,
              visible: true,
              locked: false,
              style: { font: 'Inter', size: 28, color: '#fbbf24', weight: 'semibold', align: 'left' },
            },
          ],
        },
      ],
    },
  },
  {
    id: 'tpl_vertical_reel',
    name: 'Vertical Reel / Story (9:16)',
    description: '1080x1920 mobile story format with animated card and pop-in CTA.',
    project: {
      version: 1,
      revision: 1,
      id: 'proj_vertical_reel',
      name: 'Vertical Story Reel',
      fps: 30,
      size: { w: 1080, h: 1920 },
      assets: { ...BUILTIN_SAMPLE_ASSETS },
      scenes: [
        {
          id: 's1',
          name: 'Story Hook',
          duration: 120,
          background: '#0b1120',
          layers: [
            {
              id: 'reel_card',
              name: 'Highlight Card',
              type: 'shape',
              shape: 'rect',
              start: 0,
              end: 120,
              x: 90,
              y: 340,
              width: 900,
              height: 1120,
              scale: 1,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              style: { fill: '#111827', stroke: '#8b5cf6', strokeWidth: 4, cornerRadius: 48 },
            },
            {
              id: 'reel_title',
              name: 'Story Title',
              type: 'text',
              text: 'BUILD FASTER\nWITH AI',
              start: 0,
              end: 120,
              x: 140,
              y: 720,
              width: 800,
              height: 260,
              scale: 1,
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              style: { font: 'Inter', size: 96, color: '#f8fafc', weight: 'bold', align: 'center', lineHeight: 1.12 },
              keyframes: {
                scale: [
                  { f: 0, v: 0.7 },
                  { f: 22, v: 1.04, ease: 'outBack' },
                  { f: 30, v: 1, ease: 'outCubic' },
                ],
                opacity: [
                  { f: 0, v: 0 },
                  { f: 14, v: 1, ease: 'outQuad' },
                ],
              },
            },
            {
              id: 'reel_cta',
              name: 'CTA Pill',
              type: 'text',
              text: 'SWIPE UP TO EXPLORE',
              start: 20,
              end: 120,
              x: 160,
              y: 1280,
              width: 760,
              height: 60,
              scale: 1,
              rotation: 0,
              opacity: 0.9,
              visible: true,
              locked: false,
              style: { font: 'Inter', size: 32, color: '#a78bfa', weight: 'semibold', align: 'center' },
              keyframes: {
                opacity: [
                  { f: 20, v: 0 },
                  { f: 36, v: 0.9, ease: 'outQuad' },
                ],
              },
            },
          ],
        },
      ],
    },
  },
];

export function instantiateTemplate(templateId: string): Project | null {
  const tpl = STUDIO_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return null;
  const cloned = structuredClone(tpl.project);
  cloned.id = createId('proj');
  cloned.revision = 1;
  return cloned;
}
