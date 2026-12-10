import * as Tabs from '@radix-ui/react-tabs';
import type { LLMProvider } from '@studio/ai';
import {
  auditSceneLayout,
  evaluateLayerAtFrame,
  findLayerInProject,
  type AnimatableProperty,
  type Keyframe,
  type PresetName,
} from '@studio/core';
import {
  AlertTriangle,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Bot,
  Diamond,
  Send,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Wand2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useStudioStore } from '../store/studioStore';

const FONT_OPTIONS = ['Inter', 'Georgia', 'Courier New', 'Trebuchet MS', 'Impact', 'Verdana'];

const QUICK_PROMPTS = [
  'Make the title bigger and centred',
  'Apply pop animation',
  'Add a text saying "Launch Day" in cyan',
  'Create a hero layout',
];

function KeyframeButton({
  hasKeyframeAtFrame,
  hasAnyKeyframes,
  onClick,
  title,
}: {
  hasKeyframeAtFrame: boolean;
  hasAnyKeyframes: boolean;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`p-1 rounded transition ${
        hasKeyframeAtFrame
          ? 'text-amber-400 bg-amber-500/15'
          : hasAnyKeyframes
            ? 'text-sky-400 hover:bg-slate-800'
            : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800'
      }`}
    >
      <Diamond className={`w-3 h-3 ${hasKeyframeAtFrame ? 'fill-amber-400' : ''}`} />
    </button>
  );
}

export function RightPanel() {
  const project = useStudioStore((s) => s.project);
  const activeSceneId = useStudioStore((s) => s.activeSceneId);
  const selectedLayerIds = useStudioStore((s) => s.selectedLayerIds);
  const currentFrame = useStudioStore((s) => s.currentFrame);
  const rightTab = useStudioStore((s) => s.rightTab);
  const chatMessages = useStudioStore((s) => s.chatMessages);
  const provider = useStudioStore((s) => s.provider);
  const model = useStudioStore((s) => s.model);
  const providerStatus = useStudioStore((s) => s.providerStatus);
  const isChatLoading = useStudioStore((s) => s.isChatLoading);

  const setRightTab = useStudioStore((s) => s.setRightTab);
  const setProvider = useStudioStore((s) => s.setProvider);
  const setModel = useStudioStore((s) => s.setModel);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const sendChatMessage = useStudioStore((s) => s.sendChatMessage);
  const cancelChatTurn = useStudioStore((s) => s.cancelChatTurn);
  const undoHistoryEntry = useStudioStore((s) => s.undoHistoryEntry);

  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  const primarySelectedId = selectedLayerIds[0];
  const found = primarySelectedId ? findLayerInProject(project, primarySelectedId) : null;
  const layer = found?.layer ?? null;
  const evalState = layer ? evaluateLayerAtFrame(layer, currentFrame) : null;
  const layoutAudit = auditSceneLayout(project, activeSceneId, currentFrame);
  const selectedIssues = layer ? layoutAudit.issues.filter((i) => i.layerId === layer.id) : [];

  const toggleKeyframe = (prop: AnimatableProperty, currentValue: number) => {
    if (!layer) return;
    const existing: Keyframe[] = layer.keyframes?.[prop] ?? [];
    const idx = existing.findIndex((k) => k.f === currentFrame);
    let nextKeys: Keyframe[];
    if (idx !== -1) {
      nextKeys = existing.filter((k) => k.f !== currentFrame);
    } else {
      nextKeys = [...existing, { f: currentFrame, v: Number(currentValue.toFixed(3)), ease: 'outCubic' }];
    }
    dispatchCommand({ type: 'set_keyframes', layerId: layer.id, property: prop, keys: nextKeys });
  };

  const applyPreset = (preset: PresetName) => {
    if (!layer) return;
    dispatchCommand({
      type: 'apply_preset',
      layerId: layer.id,
      preset,
      options: { startFrame: currentFrame, durationFrames: 24 },
    });
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const msg = chatInput;
    setChatInput('');
    void sendChatMessage(msg);
  };

  const statusInfo = providerStatus[provider];

  return (
    <aside className="w-80 border-l border-slate-800 bg-slate-900/90 flex flex-col shrink-0 min-h-0">
      <Tabs.Root
        value={rightTab}
        onValueChange={(v) => setRightTab(v as 'properties' | 'chat')}
        className="flex flex-col h-full min-h-0"
      >
        <Tabs.List className="grid grid-cols-2 border-b border-slate-800 p-1 gap-1 bg-slate-950/60 shrink-0">
          <Tabs.Trigger
            value="properties"
            className="flex items-center justify-center gap-1.5 py-1.5 rounded text-xs font-medium text-slate-400 data-[state=active]:bg-slate-800 data-[state=active]:text-slate-100"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Properties
          </Tabs.Trigger>
          <Tabs.Trigger
            value="chat"
            className="flex items-center justify-center gap-1.5 py-1.5 rounded text-xs font-medium text-slate-400 data-[state=active]:bg-sky-600/20 data-[state=active]:text-sky-300"
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI Chat
          </Tabs.Trigger>
        </Tabs.List>

        {/* PROPERTIES TAB */}
        <Tabs.Content value="properties" className="flex-1 overflow-y-auto p-3 space-y-4">
          {!layer || !evalState ? (
            <div className="text-xs text-slate-400 text-center py-10 space-y-2">
              <p>Select a layer on the canvas or in the Layers panel to inspect and animate it.</p>
              <button
                type="button"
                onClick={() => setRightTab('chat')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600/20 text-sky-300 hover:bg-sky-600/30 font-medium"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Open AI Chat
              </button>
            </div>
          ) : (
            <>
              {/* Header & Name */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    {layer.type} Layer
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">{layer.id}</span>
                </div>
                <input
                  type="text"
                  value={layer.name ?? ''}
                  placeholder="Layer name"
                  onChange={(e) =>
                    dispatchCommand({ type: 'update_layer', layerId: layer.id, props: { name: e.target.value } })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-xs text-slate-100 outline-none focus:border-sky-500"
                />
              </div>

              {/* Align */}
              <section className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Align</div>
                <div className="grid grid-cols-6 gap-1">
                  {(
                    [
                      ['left', AlignStartVertical, 'Align left'],
                      ['center', AlignCenterVertical, 'Center horizontally'],
                      ['right', AlignEndVertical, 'Align right'],
                      ['top', AlignStartHorizontal, 'Align top'],
                      ['middle', AlignCenterHorizontal, 'Center vertically'],
                      ['bottom', AlignEndHorizontal, 'Align bottom'],
                    ] as const
                  ).map(([alignment, Icon, title]) => (
                    <button
                      key={alignment}
                      type="button"
                      title={title}
                      onClick={() =>
                        dispatchCommand({
                          type: 'align_layers',
                          sceneId: activeSceneId,
                          layerIds: selectedLayerIds,
                          alignment,
                        })
                      }
                      className="flex items-center justify-center py-1.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300"
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
              </section>

              {/* Transform + Keyframes */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Transform @ Frame {currentFrame}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {(
                    [
                      ['x', 'X', evalState.x, 1],
                      ['y', 'Y', evalState.y, 1],
                      ['scale', 'Scale', evalState.scale, 0.05],
                      ['rotation', 'Rot °', evalState.rotation, 1],
                      ['opacity', 'Opacity', evalState.opacity, 0.05],
                    ] as const
                  ).map(([prop, label, val, step]) => {
                    const keys = layer.keyframes?.[prop] ?? [];
                    const hasAtFrame = keys.some((k) => k.f === currentFrame);
                    return (
                      <div key={prop} className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded px-2 py-1">
                        <span className="text-[11px] text-slate-400 w-11 shrink-0">{label}</span>
                        <input
                          type="number"
                          step={step}
                          value={Number(val.toFixed(2))}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (Number.isNaN(num)) return;
                            if (keys.length > 0) {
                              const nextKeys = [
                                ...keys.filter((k) => k.f !== currentFrame),
                                { f: currentFrame, v: num, ease: 'outCubic' as const },
                              ];
                              dispatchCommand({
                                type: 'set_keyframes',
                                layerId: layer.id,
                                property: prop,
                                keys: nextKeys,
                              });
                            } else {
                              dispatchCommand({
                                type: 'update_layer',
                                layerId: layer.id,
                                props: { [prop]: prop === 'opacity' ? Math.max(0, Math.min(1, num)) : num },
                              });
                            }
                          }}
                          className="w-full bg-transparent text-xs text-slate-100 outline-none min-w-0"
                        />
                        <KeyframeButton
                          hasKeyframeAtFrame={hasAtFrame}
                          hasAnyKeyframes={keys.length > 0}
                          onClick={() => toggleKeyframe(prop, val)}
                          title={`Toggle ${prop} keyframe at frame ${currentFrame}`}
                        />
                      </div>
                    );
                  })}
                </div>

                {(layer.type === 'shape' || layer.type === 'image' || layer.type === 'text') && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded px-2 py-1">
                      <span className="text-[11px] text-slate-400">W</span>
                      <input
                        type="number"
                        min={10}
                        value={Math.round(layer.width ?? 240)}
                        onChange={(e) =>
                          dispatchCommand({
                            type: 'update_layer',
                            layerId: layer.id,
                            props: { width: Math.max(10, Number(e.target.value) || 10) },
                          })
                        }
                        className="w-full bg-transparent text-xs text-slate-100 outline-none"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded px-2 py-1">
                      <span className="text-[11px] text-slate-400">H</span>
                      <input
                        type="number"
                        min={4}
                        value={Math.round(layer.height ?? 160)}
                        onChange={(e) =>
                          dispatchCommand({
                            type: 'update_layer',
                            layerId: layer.id,
                            props: { height: Math.max(4, Number(e.target.value) || 4) },
                          })
                        }
                        className="w-full bg-transparent text-xs text-slate-100 outline-none"
                      />
                    </label>
                  </div>
                )}
              </section>

              {/* Text Style */}
              {layer.type === 'text' && (
                <section className="space-y-2 border-t border-slate-800 pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Typography</div>
                  <textarea
                    rows={3}
                    value={layer.text}
                    onChange={(e) =>
                      dispatchCommand({ type: 'update_layer', layerId: layer.id, props: { text: e.target.value } })
                    }
                    className="w-full rounded bg-slate-950 border border-slate-800 p-2 text-xs text-slate-100 outline-none focus:border-sky-500"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={layer.style.font}
                      onChange={(e) =>
                        dispatchCommand({
                          type: 'update_layer',
                          layerId: layer.id,
                          props: { style: { font: e.target.value } },
                        })
                      }
                      className="bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs text-slate-200 outline-none"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f} value={f} className="bg-slate-900">
                          {f}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={8}
                      max={400}
                      value={layer.style.size}
                      onChange={(e) =>
                        dispatchCommand({
                          type: 'update_layer',
                          layerId: layer.id,
                          props: { style: { size: Math.max(8, Number(e.target.value) || 16) } },
                        })
                      }
                      className="bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs text-slate-100 outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs flex-1">
                      <span className="text-[11px] text-slate-400">Color</span>
                      <input
                        type="color"
                        value={layer.style.color}
                        onChange={(e) =>
                          dispatchCommand({
                            type: 'update_layer',
                            layerId: layer.id,
                            props: { style: { color: e.target.value } },
                          })
                        }
                        className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                      />
                    </label>
                    <select
                      value={layer.style.align ?? 'left'}
                      onChange={(e) =>
                        dispatchCommand({
                          type: 'update_layer',
                          layerId: layer.id,
                          props: { style: { align: e.target.value } },
                        })
                      }
                      className="bg-slate-950 border border-slate-800 rounded px-2 py-1.5 text-xs text-slate-200 outline-none"
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </div>
                </section>
              )}

              {/* Shape Style */}
              {layer.type === 'shape' && (
                <section className="space-y-2 border-t border-slate-800 pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Appearance</div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs">
                      <span className="text-slate-400">Fill</span>
                      <input
                        type="color"
                        value={layer.style.fill}
                        onChange={(e) =>
                          dispatchCommand({
                            type: 'update_layer',
                            layerId: layer.id,
                            props: { style: { fill: e.target.value } },
                          })
                        }
                        className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs">
                      <span className="text-slate-400">Stroke</span>
                      <input
                        type="color"
                        value={layer.style.stroke ?? '#38bdf8'}
                        onChange={(e) =>
                          dispatchCommand({
                            type: 'update_layer',
                            layerId: layer.id,
                            props: {
                              style: {
                                stroke: e.target.value,
                                strokeWidth: layer.style.strokeWidth || 2,
                              },
                            },
                          })
                        }
                        className="w-5 h-5 bg-transparent border-0 p-0 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs">
                      <span className="text-[11px] text-slate-400">StrokeW</span>
                      <input
                        type="number"
                        min={0}
                        value={layer.style.strokeWidth ?? 0}
                        onChange={(e) =>
                          dispatchCommand({
                            type: 'update_layer',
                            layerId: layer.id,
                            props: { style: { strokeWidth: Math.max(0, Number(e.target.value) || 0) } },
                          })
                        }
                        className="w-full bg-transparent text-xs text-slate-100 outline-none"
                      />
                    </label>
                    {layer.shape === 'rect' && (
                      <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs">
                        <span className="text-[11px] text-slate-400">Radius</span>
                        <input
                          type="number"
                          min={0}
                          value={layer.style.cornerRadius ?? 0}
                          onChange={(e) =>
                            dispatchCommand({
                              type: 'update_layer',
                              layerId: layer.id,
                              props: { style: { cornerRadius: Math.max(0, Number(e.target.value) || 0) } },
                            })
                          }
                          className="w-full bg-transparent text-xs text-slate-100 outline-none"
                        />
                      </label>
                    )}
                  </div>
                </section>
              )}

              {/* Timing */}
              <section className="space-y-2 border-t border-slate-800 pt-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Clip Timing (Frames)</div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded px-2 py-1">
                    <span className="text-[11px] text-slate-400">Start</span>
                    <input
                      type="number"
                      min={0}
                      value={layer.start}
                      onChange={(e) =>
                        dispatchCommand({
                          type: 'update_layer',
                          layerId: layer.id,
                          props: { start: Math.max(0, Number(e.target.value) || 0) },
                        })
                      }
                      className="w-full bg-transparent text-xs text-slate-100 outline-none"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded px-2 py-1">
                    <span className="text-[11px] text-slate-400">End</span>
                    <input
                      type="number"
                      min={1}
                      value={layer.end}
                      onChange={(e) =>
                        dispatchCommand({
                          type: 'update_layer',
                          layerId: layer.id,
                          props: { end: Math.max(layer.start + 1, Number(e.target.value) || layer.start + 1) },
                        })
                      }
                      className="w-full bg-transparent text-xs text-slate-100 outline-none"
                    />
                  </label>
                </div>
              </section>

              {/* Motion Presets */}
              <section className="space-y-2 border-t border-slate-800 pt-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <Wand2 className="w-3.5 h-3.5 text-amber-400" />
                    Motion Presets
                  </div>
                  {layer.keyframes && Object.keys(layer.keyframes).length > 0 && (
                    <button
                      type="button"
                      onClick={() => dispatchCommand({ type: 'clear_keyframes', layerId: layer.id })}
                      className="text-[10px] text-rose-400 hover:text-rose-300"
                    >
                      Clear All
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['fade', 'slide', 'pop', 'typewriter'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="px-2.5 py-1.5 rounded bg-slate-800/80 hover:bg-sky-600/25 hover:text-sky-200 border border-slate-700/60 text-xs font-medium capitalize text-slate-200 transition"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </section>

              {selectedIssues.length > 0 && (
                <section className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Layout Check
                  </div>
                  {selectedIssues.map((issue, idx) => (
                    <p key={idx} className="text-[11px] text-amber-200/90">
                      {issue.reason}
                    </p>
                  ))}
                </section>
              )}
            </>
          )}
        </Tabs.Content>

        {/* AI CHAT TAB */}
        <Tabs.Content value="chat" className="flex-1 flex flex-col min-h-0">
          {/* Provider bar */}
          <div className="p-2.5 border-b border-slate-800 bg-slate-950/60 space-y-1.5 shrink-0">
            <div className="flex items-center gap-1.5">
              <select
                aria-label="LLM Provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value as LLMProvider)}
                className="flex-1 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-xs text-slate-200 outline-none"
              >
                <option value="local">Local Planner (No API Key)</option>
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI GPT</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="ollama">Ollama (Local LLM)</option>
              </select>
              {provider !== 'local' && statusInfo && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                    statusInfo.configured
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {statusInfo.configured ? 'Ready' : 'Key Missing'}
                </span>
              )}
            </div>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Model name"
              className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1 text-[11px] font-mono text-slate-300 outline-none focus:border-sky-500"
            />
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl p-2.5 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-sky-600/20 border border-sky-500/30 text-slate-100 ml-4'
                    : 'bg-slate-800/75 border border-slate-700/60 text-slate-200 mr-2'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1 text-[10px] text-slate-400">
                  <span className="font-semibold flex items-center gap-1">
                    {msg.role === 'assistant' && <Bot className="w-3 h-3 text-sky-400" />}
                    {msg.role === 'user' ? 'You' : 'Studio AI'}
                  </span>
                  {msg.historyEntryId && (
                    <button
                      type="button"
                      onClick={() => undoHistoryEntry(msg.historyEntryId!)}
                      className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                    >
                      <Undo2 className="w-3 h-3" />
                      Undo
                    </button>
                  )}
                </div>
                <p className="whitespace-pre-wrap">{msg.content}</p>

                {msg.toolTrace && msg.toolTrace.length > 0 && (
                  <details className="mt-2 text-[11px] text-slate-400">
                    <summary className="cursor-pointer hover:text-slate-200">
                      {msg.toolTrace.length} tool call(s)
                    </summary>
                    <div className="mt-1 space-y-1 pl-2 border-l border-slate-700 font-mono text-[10px]">
                      {msg.toolTrace.map((t, i) => (
                        <div key={i} className={t.ok ? 'text-emerald-300/90' : 'text-red-300'}>
                          {t.call.name}({JSON.stringify(t.call.args).slice(0, 60)})
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                {msg.previews?.some((p) => p.imageDataUrl) && (
                  <div className="mt-2 space-y-1">
                    {msg.previews
                      .filter((p) => p.imageDataUrl)
                      .map((p, i) => (
                        <img
                          key={i}
                          src={p.imageDataUrl}
                          alt={`Preview frame ${p.frame}`}
                          className="w-full rounded border border-slate-700"
                        />
                      ))}
                  </div>
                )}
              </div>
            ))}

            {isChatLoading && (
              <div className="rounded-xl p-2.5 text-xs bg-slate-800/60 border border-slate-700 text-sky-300 flex items-center justify-between gap-2">
                <span className="animate-pulse">Thinking & calling studio tools...</span>
                <button
                  type="button"
                  onClick={cancelChatTurn}
                  className="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-[11px] text-slate-200"
                >
                  Cancel
                </button>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick prompts + input */}
          <div className="p-2.5 border-t border-slate-800 bg-slate-950/60 space-y-2 shrink-0">
            <div className="flex flex-wrap gap-1">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isChatLoading}
                  onClick={() => void sendChatMessage(q)}
                  className="text-[10px] px-2 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 truncate max-w-full"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleSend} className="flex items-center gap-1.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask AI to edit or animate..."
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={isChatLoading || !chatInput.trim()}
                className="p-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white transition"
                title="Send message"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </Tabs.Content>
      </Tabs.Root>
    </aside>
  );
}
