"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { EditorScene, FrameInstance, MockupFrame } from "@/lib/types/editor";
import { FRAME_ORDER, FRAME_SCALE_MAX, FRAME_SCALE_MIN } from "@/lib/render/frames";
import { OVERLAY_POS_MAX, OVERLAY_POS_MIN } from "@/lib/render/overlayBounds";
import { useTouchReorder } from "@/lib/hooks/useTouchReorder";

const frames: Exclude<MockupFrame, "custom">[] = FRAME_ORDER;

interface FrameInstanceListProps {
  scene: EditorScene;
  expandedFrameId: string | null;
  setExpandedFrameId: (id: string | null) => void;
  selectFrameInstance: (id: string | null) => void;
  selectFrameIds: (ids: string[]) => void;
  toggleFrameSelected: (id: string) => void;
  setFrameInstances: (instances: FrameInstance[]) => void;
  updateFrameInstance: (id: string, patch: Partial<FrameInstance>, coalesce?: boolean | string) => void;
  removeFrameInstance: (id: string) => void;
  addFrameInstance: () => void;
  reorderFrameInstances: (orderedIds: string[], coalesce?: boolean) => void;
  selectedFrameIds: string[];
}

export function FrameInstanceList({
  scene,
  expandedFrameId,
  setExpandedFrameId,
  selectFrameInstance,
  selectFrameIds,
  toggleFrameSelected,
  setFrameInstances,
  updateFrameInstance,
  removeFrameInstance,
  addFrameInstance,
  reorderFrameInstances,
  selectedFrameIds
}: FrameInstanceListProps) {
  const t = useTranslations();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  // Touch path: HTML5 DnD never fires on touch, so the card grip drives a
  // pointer-based reorder with live (coalesced) commits.
  const touch = useTouchReorder({
    getIds: () => scene.frameInstances.map((f) => f.id),
    commit: (ids) => reorderFrameInstances(ids, true)
  });

  const frameLabels: Record<Exclude<MockupFrame, "custom">, string> = {
    none: t("frame.none"),
    iphone: t("frame.iphone"),
    iphone15: t("frame.iphone15"),
    iphone16pro: t("frame.iphone16pro"),
    pixel8pro: t("frame.pixel8pro"),
    galaxy24: t("frame.galaxy24"),
    iphoneSE: t("frame.iphoneSE"),
    ipad: t("frame.ipad"),
    galaxyTab: t("frame.galaxyTab"),
    desktop: t("frame.desktop"),
    tablet: t("frame.tablet"),
    macbook: t("frame.macbook"),
    imac: t("frame.imac"),
    notebook: t("frame.notebook"),
    browser: t("frame.browser"),
    tv: t("frame.tv"),
    watchUltra: t("frame.watchUltra"),
    watch: t("frame.watch")
  };

  return (
    <>
      <div className="field field-row" style={{ justifyContent: "space-between" }}>
        <span className="text-dim-sm">{t("editor.frames")}</span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={addFrameInstance}
          aria-label={t("editor.addFrame")}
          title={t("editor.addFrame")}
        >
          + {t("editor.addFrame")}
        </button>
      </div>
      {scene.frameInstances.length > 0 && (
        <div className="field" style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          {scene.frameInstances.map((inst, i) => {
            const open = expandedFrameId === inst.id;
            const selected = selectedFrameIds.includes(inst.id);
            const frameLayer = scene.layers.find((l) => l.id === inst.layerId);
            return (
              <div
                key={inst.id}
                className="frame-card"
                data-reorder-id={inst.id}
                data-selected={selected || undefined}
                data-drag-over={overId === inst.id || touch.dropTarget?.id === inst.id || undefined}
                data-dragging={touch.dragId === inst.id || undefined}
                draggable
                onDragStart={() => setDragId(inst.id)}
                onDragEnd={() => { setDragId(null); setOverId(null); }}
                onDragOver={(e) => { e.preventDefault(); if (overId !== inst.id) setOverId(inst.id); }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragId;
                  setDragId(null);
                  setOverId(null);
                  if (!from || from === inst.id) return;
                  const ids = scene.frameInstances.map((f) => f.id);
                  const fromIndex = ids.indexOf(from);
                  const toIndex = ids.indexOf(inst.id);
                  if (fromIndex < 0 || toIndex < 0) return;
                  ids.splice(toIndex, 0, ids.splice(fromIndex, 1)[0]!);
                  reorderFrameInstances(ids);
                }}
                onKeyDown={(e) => {
                  if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                  e.preventDefault();
                  const ids = scene.frameInstances.map((f) => f.id);
                  const idx = ids.indexOf(inst.id);
                  if (idx < 0) return;
                  if (e.key === "ArrowUp" && idx > 0) {
                    [ids[idx - 1], ids[idx]] = [ids[idx]!, ids[idx - 1]!];
                    reorderFrameInstances(ids);
                  } else if (e.key === "ArrowDown" && idx < ids.length - 1) {
                    [ids[idx], ids[idx + 1]] = [ids[idx + 1]!, ids[idx]!];
                    reorderFrameInstances(ids);
                  }
                }}
              >
                <div className="frame-card-head">
                  <span
                    aria-hidden="true"
                    className="frame-grip"
                    onPointerDown={(e) => touch.handleGripPointerDown(e, inst.id)}
                    onPointerMove={touch.handleGripPointerMove}
                    onPointerUp={touch.handleGripPointerUp}
                    onPointerCancel={touch.handleGripPointerUp}
                  >
                    ⋮⋮
                  </span>
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleFrameSelected(inst.id)}
                    aria-label={t("editor.selectFrame", { n: i + 1 })}
                    title={t("editor.selectFrame", { n: i + 1 })}
                  />
                  <button
                    type="button"
                    className="btn-icon tooltip"
                    onClick={() => { setExpandedFrameId(open ? null : inst.id); selectFrameInstance(open ? null : inst.id); }}
                    aria-label={open ? t("editor.collapse") : t("editor.expand")}
                    data-tooltip={open ? t("editor.collapse") : t("editor.expand")}
                    style={{ fontSize: 10 }}
                  >
                    {open ? "▾" : "▸"}
                  </button>
                  <div className="frame-thumb">
                    {frameLayer?.mediaUrl ? (
                      <img src={frameLayer.mediaUrl} alt="" />
                    ) : (
                      <span>—</span>
                    )}
                  </div>
                  <span className="frame-idx">{i + 1}</span>
                  <button
                    type="button"
                    className="btn-icon tooltip"
                    disabled={i === 0}
                    onClick={() => {
                      const next = [...scene.frameInstances];
                      [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
                      setFrameInstances(next);
                    }}
                    aria-label={t("editor.moveUp")}
                    data-tooltip={i === 0 ? t("editor.moveUpDisabled") : t("editor.moveUp")}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 10V2M6 2L2 6M6 2L10 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </button>
                  <button
                    type="button"
                    className="btn-icon tooltip"
                    disabled={i === scene.frameInstances.length - 1}
                    onClick={() => {
                      const next = [...scene.frameInstances];
                      [next[i], next[i + 1]] = [next[i + 1]!, next[i]!];
                      setFrameInstances(next);
                    }}
                    aria-label={t("editor.moveDown")}
                    data-tooltip={i === scene.frameInstances.length - 1 ? t("editor.moveDownDisabled") : t("editor.moveDown")}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M6 2v8M6 10l4-4M6 10l-4-4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </button>
                  <select
                    className="frame-device"
                    value={inst.frame}
                    onChange={(e) => updateFrameInstance(inst.id, { frame: e.target.value as MockupFrame })}
                    aria-label={t("editor.frame")}
                  >
                    {frames.map((f) => (
                      <option key={f} value={f}>{frameLabels[f]}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => removeFrameInstance(inst.id)}
                    title={t("editor.removeFrame")}
                    aria-label={t("editor.removeFrame")}
                    style={{ color: "var(--text-faint)" }}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
                  </button>
                </div>
                {open && (
                  <div className="frame-card-body">
                    <label className="range-wrap">
                      <span className="range-label">{t("editor.frameX")}</span>
                      <input type="range" min={OVERLAY_POS_MIN} max={OVERLAY_POS_MAX} step={0.01} value={inst.x} aria-label={t("editor.frameX")} aria-valuetext={`${Math.round(inst.x * 100)}%`} onChange={(e) => updateFrameInstance(inst.id, { x: Number(e.target.value) }, `frameSlider:${inst.id}:x`)} />
                      <span className="range-val">{Math.round(inst.x * 100)}%</span>
                    </label>
                    <label className="range-wrap">
                      <span className="range-label">{t("editor.frameY")}</span>
                      <input type="range" min={OVERLAY_POS_MIN} max={OVERLAY_POS_MAX} step={0.01} value={inst.y} aria-label={t("editor.frameY")} aria-valuetext={`${Math.round(inst.y * 100)}%`} onChange={(e) => updateFrameInstance(inst.id, { y: Number(e.target.value) }, `frameSlider:${inst.id}:y`)} />
                      <span className="range-val">{Math.round(inst.y * 100)}%</span>
                    </label>
                    <label className="range-wrap">
                      <span className="range-label">{t("editor.frameScale")}</span>
                      <input type="range" min={FRAME_SCALE_MIN} max={FRAME_SCALE_MAX} step={0.01} value={inst.scale} aria-label={t("editor.frameScale")} aria-valuetext={`${Math.round(inst.scale * 100)}%`} onChange={(e) => updateFrameInstance(inst.id, { scale: Number(e.target.value) }, `frameSlider:${inst.id}:scale`)} />
                      <span className="range-val">{Math.round(inst.scale * 100)}%</span>
                    </label>
                    <label className="range-wrap" style={{ display: "grid", gap: 3 }}>
                      <span className="range-label">{t("editor.frameLayer")}</span>
                      <select
                        value={inst.layerId ?? ""}
                        onChange={(e) => updateFrameInstance(inst.id, { layerId: e.target.value || null })}
                        className="frame-layer-select"
                      >
                        <option value="">—</option>
                        {scene.layers.map((l, li) => (
                          <option key={l.id} value={l.id}>
                            {l.mediaName || t("editor.empty")} #{li + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
