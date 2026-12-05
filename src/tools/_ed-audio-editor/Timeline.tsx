"use client";
// Multi-track timeline: ruler, track headers (name, mute, solo, volume, pan), one waveform canvas per track,
// playhead, horizontal scrollbar. Handles selection, clip move (in time and across tracks), edge trims,
// fade handles, snapping, wheel scroll and zoom.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { clipEnd, snap, snapPoints, updateClip, type Clip, type Project, type Sel, type Track } from "./model";
import type { Source } from "./sources";
import { TITLE_H, drawRuler, drawTrack } from "./draw";
import { MiniFader, palette, useThemeTick } from "./ui";

type T = Record<string, string>;
export type View = { spp: number; x0: number };
export type PosStore = { get: () => number; sub: (f: () => void) => () => void };

const RULER_H = 26;
const EDGE = 7;

type Drag =
  | { k: "sel"; anchor: number; row: number; px0: number; moved: boolean; ruler: boolean }
  | { k: "move"; id: string; px0: number; moved: boolean }
  | { k: "trimL" | "trimR" | "fadeIn" | "fadeOut"; id: string; px0: number; moved: boolean };

export function Timeline(props: {
  t: T;
  project: Project;
  base: Project;
  sources: Map<string, Source>;
  tick: number;
  view: View;
  setView: (f: (v: View) => View) => void;
  sel: Sel | null;
  setSel: (s: Sel | null) => void;
  selClip: string | null;
  setSelClip: (id: string | null) => void;
  focus: string | null;
  setFocus: (id: string) => void;
  pos: PosStore;
  onSeek: (f: number) => void;
  snapOn: boolean;
  tool: "select" | "move";
  loop: boolean;
  rowH: number;
  onPreview: (p: Project | null) => void;
  onCommit: (p: Project, label: string) => void;
  onTrack: (id: string, patch: Partial<Track>, commit: boolean) => void;
  onTrackAction: (id: string, a: "up" | "down" | "delete") => void;
  onAddTrack: () => void;
  onHover: (f: number | null) => void;
  onWidth: (w: number) => void;
  onZoomAt: (factor: number, px: number) => void;
  empty?: ReactNode;
}) {
  const { t, project: p, view, rowH } = props;
  const theme = useThemeTick();
  const colRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLCanvasElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const canvases = useRef<Record<string, HTMLCanvasElement | null>>({});
  const heads = useRef<(HTMLDivElement | null)[]>([]);
  const [W, setW] = useState(0);
  const drag = useRef<Drag | null>(null);
  const latest = useRef(props);
  latest.current = props;

  // width of the canvas column
  useLayoutEffect(() => {
    const el = colRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setW(el.clientWidth);
      latest.current.onWidth(el.clientWidth);
    });
    ro.observe(el);
    setW(el.clientWidth);
    latest.current.onWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [p.tracks.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // draw
  useEffect(() => {
    if (!W) return;
    const pal = palette();
    const dpr = window.devicePixelRatio || 1;
    const prep = (c: HTMLCanvasElement | null, h: number) => {
      if (!c) return null;
      const w = Math.floor(W * dpr);
      const hh = Math.floor(h * dpr);
      if (c.width !== w) c.width = w;
      if (c.height !== hh) c.height = hh;
      const g = c.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      return g;
    };
    const rg = prep(rulerRef.current, RULER_H);
    const s = props.sel;
    if (rg) drawRuler(rg, W, RULER_H, p.rate, view.spp, view.x0, pal, s, p.markers, props.loop);
    for (const tr of p.tracks) {
      const g = prep(canvases.current[tr.id] ?? null, rowH - 1);
      if (!g) continue;
      const solo = p.tracks.some((x) => x.solo);
      drawTrack(g, W, rowH - 1, {
        clips: p.clips.filter((c) => c.track === tr.id),
        sources: props.sources,
        spp: view.spp,
        x0: view.x0,
        sel: s && s.tracks.includes(tr.id) ? s : null,
        selClip: props.selClip,
        markers: p.markers,
        pal,
        muted: tr.mute || (solo && !tr.solo),
      });
    }
  }, [W, p, view, props.sel, props.selClip, props.sources, props.tick, theme, rowH, props.loop]); // eslint-disable-line react-hooks/exhaustive-deps

  // playhead overlay (moved directly, no re-render)
  const headLine = useRef<HTMLDivElement>(null);
  const headRuler = useRef<HTMLDivElement>(null);
  const placeHead = useCallback(() => {
    const { view: v, pos } = latest.current;
    const x = (pos.get() - v.x0) / v.spp;
    const vis = x >= 0 && x <= (colRef.current?.clientWidth ?? 0);
    for (const el of [headLine.current, headRuler.current]) {
      if (!el) continue;
      el.style.transform = `translateX(${x}px)`;
      el.style.visibility = vis ? "visible" : "hidden";
    }
  }, []);
  useEffect(() => props.pos.sub(placeHead), [props.pos, placeHead]);
  useEffect(placeHead, [view, W, placeHead, p.tracks.length]);

  // wheel: scroll horizontally, Ctrl/Cmd zooms around the pointer
  useEffect(() => {
    const el = rowsRef.current;
    const ru = rulerRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const col = colRef.current!.getBoundingClientRect();
      const px = e.clientX - col.left;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        latest.current.onZoomAt(Math.exp(e.deltaY * 0.004), px);
        return;
      }
      const dx = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX;
      if (Math.abs(dx) > Math.abs(e.shiftKey ? 0 : e.deltaY) || e.currentTarget === ru) {
        e.preventDefault();
        const d = e.currentTarget === ru && !e.shiftKey ? e.deltaY || e.deltaX : dx;
        latest.current.setView((v) => ({ ...v, x0: Math.max(0, v.x0 + d * v.spp) }));
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    ru?.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
      ru?.removeEventListener("wheel", wheel);
    };
  }, [p.tracks.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- pointer logic ---------- */

  const frameAt = (clientX: number) => {
    const r = colRef.current!.getBoundingClientRect();
    const { view: v } = latest.current;
    return Math.max(0, Math.round(v.x0 + (clientX - r.left) * v.spp));
  };
  const rowAt = (clientY: number) => {
    const r = innerRef.current!.getBoundingClientRect();
    const n = latest.current.base.tracks.length;
    return Math.max(0, Math.min(n - 1, Math.floor((clientY - r.top) / latest.current.rowH)));
  };
  const snapper = (exclude: string[]) => {
    const L = latest.current;
    if (!L.snapOn) return (f: number) => f;
    const pts = snapPoints(L.base, new Set(exclude), [L.pos.get(), ...(L.sel ? [L.sel.a, L.sel.b] : [])]);
    const tol = 8 * L.view.spp;
    return (f: number) => snap(f, pts, tol);
  };
  const hit = (track: string, clientX: number, clientY: number) => {
    const L = latest.current;
    const r = colRef.current!.getBoundingClientRect();
    const px = clientX - r.left;
    const f = L.view.x0 + px * L.view.spp;
    const cv = canvases.current[track]!.getBoundingClientRect();
    const y = clientY - cv.top;
    const list = L.base.clips.filter((c) => c.track === track);
    // Topmost (last drawn) first; selected clip wins.
    const order = [...list.filter((c) => c.id === L.selClip), ...list.reverse()];
    for (const c of order) {
      const x1 = (c.start - L.view.x0) / L.view.spp;
      const x2 = (clipEnd(c) - L.view.x0) / L.view.spp;
      if (px < x1 - EDGE || px > x2 + EDGE) continue;
      const wide = x2 - x1 > 3 * EDGE;
      if (c.id === L.selClip && wide && y >= TITLE_H && y < TITLE_H + 12) {
        if (Math.abs(px - (x1 + c.fadeIn / L.view.spp)) < 7) return { c, zone: "fadeIn" as const };
        if (Math.abs(px - (x2 - c.fadeOut / L.view.spp)) < 7) return { c, zone: "fadeOut" as const };
      }
      if (wide && Math.abs(px - x1) < EDGE) return { c, zone: "trimL" as const };
      if (wide && Math.abs(px - x2) < EDGE) return { c, zone: "trimR" as const };
      if (f >= c.start && f < clipEnd(c)) return { c, zone: rowH >= 56 && y < TITLE_H ? ("title" as const) : ("body" as const) };
    }
    return null;
  };

  const [cursor, setCursor] = useState("crosshair");

  const onDown = (e: React.PointerEvent, track: string | null) => {
    if (e.button !== 0) return;
    const L = latest.current;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const f = frameAt(e.clientX);
    const px0 = e.clientX;
    startY.current = e.clientY;
    if (track) L.setFocus(track);
    const h = track ? hit(track, e.clientX, e.clientY) : null;
    if (h && h.zone !== "body" && h.zone !== "title") {
      L.setSelClip(h.c.id);
      drag.current = { k: h.zone, id: h.c.id, px0, moved: false };
      return;
    }
    if (h && (h.zone === "title" || L.tool === "move")) {
      L.setSelClip(h.c.id);
      grab.current = f - h.c.start;
      drag.current = { k: "move", id: h.c.id, px0, moved: false };
      return;
    }
    const row = track ? L.base.tracks.findIndex((x) => x.id === track) : 0;
    if (e.shiftKey && L.sel) {
      const anchor = Math.abs(f - L.sel.a) > Math.abs(f - L.sel.b) ? L.sel.a : L.sel.b;
      const anchorRow = L.base.tracks.findIndex((x) => x.id === L.sel!.tracks[0]);
      drag.current = { k: "sel", anchor, row: track ? Math.max(0, anchorRow) : 0, px0, moved: true, ruler: !track };
      extendSel(e.clientX, e.clientY);
      return;
    }
    drag.current = { k: "sel", anchor: snapper([])(f), row, px0, moved: false, ruler: !track };
  };
  const grab = useRef(0);
  const startY = useRef(0);

  const extendSel = (clientX: number, clientY: number) => {
    const L = latest.current;
    const d = drag.current;
    if (!d || d.k !== "sel") return;
    const f = snapper([])(frameAt(clientX));
    const ids = L.base.tracks.map((x) => x.id);
    let tracks: string[];
    if (d.ruler) tracks = ids;
    else {
      const r = rowAt(clientY);
      tracks = ids.slice(Math.min(d.row, r), Math.max(d.row, r) + 1);
    }
    L.setSel({ a: Math.min(d.anchor, f), b: Math.max(d.anchor, f), tracks });
  };

  const onMove = (e: React.PointerEvent, track: string | null) => {
    const L = latest.current;
    const d = drag.current;
    if (!d) {
      L.onHover(frameAt(e.clientX));
      if (track && e.pointerType === "mouse") {
        const h = hit(track, e.clientX, e.clientY);
        setCursor(!h ? "crosshair" : h.zone === "trimL" || h.zone === "trimR" || h.zone.startsWith("fade") ? "ew-resize" : h.zone === "title" || L.tool === "move" ? "grab" : "crosshair");
      }
      return;
    }
    if (!d.moved && Math.abs(e.clientX - d.px0) < 3 && Math.abs(e.clientY - startY.current) < 4) return;
    d.moved = true;
    // auto-scroll at the edges
    const col = colRef.current!.getBoundingClientRect();
    if (e.clientX < col.left + 8) L.setView((v) => ({ ...v, x0: Math.max(0, v.x0 - 20 * v.spp) }));
    else if (e.clientX > col.right - 8) L.setView((v) => ({ ...v, x0: v.x0 + 20 * v.spp }));
    if (d.k === "sel") return extendSel(e.clientX, e.clientY);
    const c = L.base.clips.find((x) => x.id === d.id);
    if (!c) return;
    const f = frameAt(e.clientX);
    const s = L.sources.get(c.src);
    const srcLen = s?.len ?? c.offset + c.dur;
    const sn = snapper([c.id]);
    const min = Math.max(1, Math.round(L.view.spp * 2));
    let next: Project = L.base;
    if (d.k === "move") {
      let start = Math.max(0, f - grab.current);
      if (L.snapOn) {
        const a = sn(start) - start;
        const b = sn(start + c.dur) - (start + c.dur);
        const pick = a && b ? (Math.abs(a) <= Math.abs(b) ? a : b) : a || b;
        start = Math.max(0, start + pick);
      }
      const tr = L.base.tracks[rowAt(e.clientY)]?.id ?? c.track;
      next = updateClip(L.base, c.id, { start, track: tr });
    } else if (d.k === "trimL") {
      const ns = Math.max(c.start - c.offset, Math.min(clipEnd(c) - min, sn(f)));
      next = updateClip(L.base, c.id, { start: ns, offset: c.offset + (ns - c.start), dur: clipEnd(c) - ns, fadeIn: Math.min(c.fadeIn, clipEnd(c) - ns) });
    } else if (d.k === "trimR") {
      const ne = Math.max(c.start + min, Math.min(c.start + (srcLen - c.offset), sn(f)));
      next = updateClip(L.base, c.id, { dur: ne - c.start, fadeOut: Math.min(c.fadeOut, ne - c.start) });
    } else if (d.k === "fadeIn") {
      next = updateClip(L.base, c.id, { fadeIn: Math.max(0, Math.min(c.dur - c.fadeOut, f - c.start)) });
    } else if (d.k === "fadeOut") {
      next = updateClip(L.base, c.id, { fadeOut: Math.max(0, Math.min(c.dur - c.fadeIn, clipEnd(c) - f)) });
    }
    L.onPreview(next);
  };

  const onUp = (e: React.PointerEvent, track: string | null) => {
    const L = latest.current;
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) {
      L.onPreview(null);
      const f = frameAt(e.clientX);
      if (d.k === "sel") {
        L.setSel(null);
        L.onSeek(f);
        const h = track ? hit(track, e.clientX, e.clientY) : null;
        L.setSelClip(h ? h.c.id : null);
      } else if (d.k === "move") {
        L.setSel(null);
        L.onSeek(f);
      }
      return;
    }
    if (d.k === "sel") return;
    if (latestPreview.current) {
      const label = d.k === "move" ? t.hMoveClip : d.k.startsWith("fade") ? t.hFade : t.hTrimClip;
      L.onCommit(latestPreview.current, label);
    }
    L.onPreview(null);
  };
  // the preview the parent is showing (props.project when dragging)
  const latestPreview = useRef<Project | null>(null);
  latestPreview.current = props.project !== props.base ? props.project : null;

  const onDouble = (e: React.MouseEvent, track: string) => {
    const L = latest.current;
    const h = hit(track, e.clientX, e.clientY);
    if (h) L.setSel({ a: h.c.start, b: clipEnd(h.c), tracks: [track] });
  };

  /* ---------- scrollbar ---------- */

  const end = p.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
  const total = Math.max(end * 1.08 + p.rate, view.x0 + W * view.spp);
  const fullPx = total / view.spp;
  const k = fullPx > 4e6 ? 4e6 / fullPx : 1;
  const bar = useRef<HTMLDivElement>(null);
  const fromBar = useRef(false);
  useEffect(() => {
    const b = bar.current;
    if (!b || fromBar.current) {
      fromBar.current = false;
      return;
    }
    const want = (view.x0 / view.spp) * k;
    if (Math.abs(b.scrollLeft - want) > 1) b.scrollLeft = want;
  }, [view, k]);

  if (!p.tracks.length) return <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">{props.empty}</div>;

  const head = "w-28 shrink-0 sm:w-44";
  return (
    <div className="flex min-h-0 flex-1 flex-col" dir="ltr">
      {/* ruler */}
      <div className="flex shrink-0 border-b border-border bg-surface-card">
        <div className={cn(head, "border-e border-border px-2 py-1 text-[11px] text-text-tertiary")} aria-hidden="true">
          {fmt(t.tracksCount, { n: p.tracks.length })}
        </div>
        <div ref={colRef} className="relative min-w-0 flex-1 overflow-hidden">
          <canvas
            ref={rulerRef}
            role="slider"
            aria-label={t.ruler}
            aria-valuemin={0}
            aria-valuemax={Math.round(end / p.rate)}
            aria-valuenow={Math.round(props.pos.get() / p.rate)}
            className="block cursor-text touch-none"
            style={{ width: "100%", height: RULER_H }}
            onPointerDown={(e) => onDown(e, null)}
            onPointerMove={(e) => onMove(e, null)}
            onPointerUp={(e) => onUp(e, null)}
            onPointerLeave={() => props.onHover(null)}
          />
          <div ref={headRuler} aria-hidden="true" className="pointer-events-none absolute start-0 top-0 h-full">
            <div className="absolute -start-[5px] bottom-0 h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-brand-primary" />
          </div>
        </div>
      </div>
      {/* tracks */}
      <div ref={rowsRef} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-surface-section">
        <div ref={innerRef} className="relative">
          {p.tracks.map((tr, i) => {
            const focused = props.focus === tr.id;
            return (
              <div key={tr.id} className="flex border-b border-border" style={{ height: rowH }}>
                <div
                  ref={(el) => {
                    heads.current[i] = el;
                  }}
                  className={cn(head, "flex min-w-0 flex-col gap-1 overflow-hidden border-e border-border px-1.5 py-1", focused ? "bg-brand-primary-light/60" : "bg-surface-card")}
                  onPointerDown={() => props.setFocus(tr.id)}
                >
                  <div className="flex items-center gap-1">
                    <input
                      className="h-6 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 text-xs font-medium text-text-primary hover:border-border focus:border-border-hover focus:bg-surface-card focus:outline-none"
                      aria-label={t.trackName}
                      dir="auto"
                      defaultValue={tr.name}
                      key={tr.name}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      }}
                      onBlur={(e) => e.target.value.trim() && e.target.value !== tr.name && props.onTrack(tr.id, { name: e.target.value.trim() }, true)}
                    />
                    <IconButton label={t.deleteTrack} size="sm" variant="danger" className="hidden sm:inline-grid" onClick={() => props.onTrackAction(tr.id, "delete")}>
                      <Trash2 />
                    </IconButton>
                  </div>
                  <div className="flex items-center gap-1">
                    <Toggle on={tr.mute} label={t.mute} short={t.muteShort} onClick={() => props.onTrack(tr.id, { mute: !tr.mute }, true)} />
                    <Toggle on={tr.solo} label={t.solo} short={t.soloShort} onClick={() => props.onTrack(tr.id, { solo: !tr.solo }, true)} />
                    <span className="flex-1" />
                    {rowH >= 96 && (
                      <span className="hidden sm:contents">
                        <IconButton label={t.moveTrackUp} size="sm" disabled={i === 0} onClick={() => props.onTrackAction(tr.id, "up")}>
                          <ArrowUp />
                        </IconButton>
                        <IconButton label={t.moveTrackDown} size="sm" disabled={i === p.tracks.length - 1} onClick={() => props.onTrackAction(tr.id, "down")}>
                          <ArrowDown />
                        </IconButton>
                      </span>
                    )}
                  </div>
                  {rowH >= 80 && (
                    <div className="hidden flex-col gap-0.5 sm:flex">
                      <MiniFader
                        value={tr.vol}
                        min={-48}
                        max={12}
                        step={0.5}
                        def={0}
                        label={t.volume}
                        text={`${tr.vol > 0 ? "+" : ""}${tr.vol.toFixed(1)} dB`}
                        onChange={(v) => props.onTrack(tr.id, { vol: v }, false)}
                        onCommit={(v) => props.onTrack(tr.id, { vol: v }, true)}
                      />
                      <MiniFader
                        value={tr.pan}
                        min={-1}
                        max={1}
                        step={0.02}
                        def={0}
                        center
                        label={t.pan}
                        text={tr.pan === 0 ? "C" : `${Math.round(Math.abs(tr.pan) * 100)}${tr.pan < 0 ? "L" : "R"}`}
                        onChange={(v) => props.onTrack(tr.id, { pan: v }, false)}
                        onCommit={(v) => props.onTrack(tr.id, { pan: v }, true)}
                      />
                    </div>
                  )}
                </div>
                <div className="relative min-w-0 flex-1 overflow-hidden bg-surface-card">
                  <canvas
                    ref={(el) => {
                      canvases.current[tr.id] = el;
                    }}
                    role="img"
                    aria-label={fmt(t.trackCanvas, { name: tr.name, n: p.clips.filter((c) => c.track === tr.id).length })}
                    className="block touch-none"
                    style={{ width: "100%", height: rowH - 1, cursor: drag.current?.k === "move" ? "grabbing" : cursor }}
                    onPointerDown={(e) => onDown(e, tr.id)}
                    onPointerMove={(e) => onMove(e, tr.id)}
                    onPointerUp={(e) => onUp(e, tr.id)}
                    onPointerCancel={() => {
                      drag.current = null;
                      props.onPreview(null);
                    }}
                    onPointerLeave={() => props.onHover(null)}
                    onDoubleClick={(e) => onDouble(e, tr.id)}
                  />
                </div>
              </div>
            );
          })}
          <div className="flex">
            <div className={cn(head, "border-e border-border bg-surface-card p-1.5")}>
              <button
                type="button"
                onClick={props.onAddTrack}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-border py-1.5 text-xs text-text-secondary hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none"
              >
                <Plus size={13} aria-hidden="true" />
                {t.addTrack}
              </button>
            </div>
            <div className="flex-1" />
          </div>
          {/* playhead line over the track canvases */}
          <div className="pointer-events-none absolute inset-y-0 end-0 start-28 overflow-hidden sm:start-44" aria-hidden="true">
            <div ref={headLine} className="absolute inset-y-0 start-0 w-px bg-brand-primary shadow-[0_0_0_0.5px_rgb(var(--fx-brand-primary)/0.3)]" />
          </div>
        </div>
      </div>
      {/* scrollbar */}
      <div className="flex shrink-0 border-t border-border bg-surface-card">
        <div className={head} />
        <div
          ref={bar}
          className="h-3.5 min-w-0 flex-1 overflow-x-auto overflow-y-hidden"
          onScroll={(e) => {
            const x = (e.currentTarget.scrollLeft / k) * view.spp;
            if (Math.abs(x - view.x0) > view.spp) {
              fromBar.current = true;
              props.setView((v) => ({ ...v, x0: x }));
            }
          }}
          aria-label={t.scroll}
        >
          <div style={{ width: fullPx * k, height: 1 }} />
        </div>
      </div>
    </div>
  );
}

function Toggle({ on, label, short, onClick }: { on: boolean; label: string; short: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "grid h-6 w-7 place-items-center rounded-md border text-[11px] font-semibold transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-9 touch:w-9",
        on ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
      )}
    >
      {short}
    </button>
  );
}

export type { Clip };
