"use client";
// The multi-track timeline: ruler with scrubbing and frame previews, tracks, clips you can move, trim and
// reorder, transition handles between main-track clips, snapping and zoom. Time always runs left to right.
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { Eye, EyeOff, Image as ImageIcon, Trash2, Type, Video, Volume2, VolumeX, Music, ArrowLeftRight } from "./icons-map";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { accepts, clipLen, mainIndexAt, mainTrack, mediaOf, placeAll, placeClip, projectDuration, snap, snapPoints, trimClip, type Placed, type Project, type Track } from "./model";
import { PEAKS_PER_SEC, thumbAt, type Runtime } from "./media";
import { useClock, fmtTc, type Clock, type History } from "./state";

type T = Record<string, string>;
export const MEDIA_MIME = "application/x-nifkit-media";
const HEAD = 88;

const TRACK_H: Record<Track["kind"], number> = { main: 64, overlay: 46, audio: 46 };

export type TimelineProps = {
  t: T;
  hist: History;
  rt: Map<string, Runtime>;
  rtVersion: number;
  clock: Clock;
  playing: boolean;
  seek: (t: number) => void;
  selected: string[];
  setSelected: (ids: string[]) => void;
  selTrans: string | null;
  setSelTrans: (id: string | null) => void;
  pps: number;
  setPps: (n: number) => void;
  snapping: boolean;
  onDropMedia: (mediaId: string, trackId: string, time: number) => void;
  onDropFiles: (files: File[], trackId: string, time: number) => void;
};

export function trackLabel(t: T, p: Project, tr: Track) {
  if (tr.kind === "main") return t.trackMain;
  const same = p.tracks.filter((x) => x.kind === tr.kind);
  return fmt(tr.kind === "overlay" ? t.trackOverlay : t.trackAudio, { n: same.indexOf(tr) + 1 });
}

function tickStep(pps: number) {
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  return steps.find((s) => s * pps >= 70) ?? 600;
}

export function Timeline(props: TimelineProps) {
  const { t, hist, rt, clock, seek, selected, setSelected, selTrans, setSelTrans, pps, setPps, snapping, playing } = props;
  const p = hist.project;
  const scroller = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const placed = useMemo(() => placeAll(p), [p]);
  const dur = useMemo(() => projectDuration(p), [p]);
  const width = HEAD + Math.max(dur + 10, 30) * pps;
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);

  const timeAt = (clientX: number) => {
    const r = inner.current!.getBoundingClientRect();
    return Math.max(0, (clientX - r.left - HEAD) / pps);
  };

  // Ctrl/Cmd + wheel zooms around the pointer.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left + el.scrollLeft - HEAD;
      const at = x / pps;
      const next = Math.max(4, Math.min(400, pps * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      setPps(next);
      requestAnimationFrame(() => (el.scrollLeft = at * next + HEAD - (e.clientX - r.left)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [pps, setPps]);

  /* ---------- scrubbing ---------- */
  const scrub = useRef(false);
  const onRulerDown = (e: RPE) => {
    scrub.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    seek(timeAt(e.clientX));
  };
  const onRulerMove = (e: RPE) => {
    const tt = timeAt(e.clientX);
    setHover({ x: HEAD + tt * pps, t: tt });
    if (scrub.current) seek(tt);
  };

  /* ---------- clip drag ---------- */
  const drag = useRef<{ mode: "move" | "trimL" | "trimR"; pl: Placed; x0: number; y0: number; base: Project; moved: boolean; grab: number } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const onClipDown = (e: RPE, pl: Placed, mode: "move" | "trimL" | "trimR") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setSelTrans(null);
    const id = pl.clip.id;
    if (e.shiftKey || e.metaKey || e.ctrlKey) setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
    else if (!selected.includes(id)) setSelected([id]);
    drag.current = { mode, pl, x0: e.clientX, y0: e.clientY, base: hist.get(), moved: false, grab: timeAt(e.clientX) - pl.start };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onClipMove = (e: RPE) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    if (!d.moved) {
      if (Math.abs(dx) < 4 && Math.abs(e.clientY - d.y0) < 4) return;
      d.moved = true;
      hist.begin();
      setDragging(d.pl.clip.id);
    }
    const base = d.base;
    const c = d.pl.clip;
    const tol = snapping ? 10 / pps : 0;
    const pts = snapPoints(base, clock.get(), c.id);
    if (d.mode !== "move") {
      const edge = d.mode === "trimL" ? "start" : "end";
      let et = (edge === "start" ? d.pl.start : d.pl.end) + dx / pps;
      if (tol) et = snap(et, pts, tol);
      hist.commit(trimClip(base, c.id, edge, et, mediaOf(base, c.mediaId)));
      return;
    }
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-track]")?.dataset.track;
    const target = under && base.tracks.find((x) => x.id === under && accepts(x, c.kind)) ? under : c.trackId;
    const tr = base.tracks.find((x) => x.id === target)!;
    if (tr.kind === "main") {
      hist.commit(placeClip(base, c, target, { index: mainIndexAt(base, timeAt(e.clientX), c.id) }));
      return;
    }
    const len = clipLen(c);
    let start = Math.max(0, timeAt(e.clientX) - d.grab);
    if (tol) {
      const a = snap(start, pts, tol);
      const b = snap(start + len, pts, tol) - len;
      start = Math.abs(a - start) <= Math.abs(b - start) && a !== start ? a : b !== start ? b : start;
    }
    hist.commit(placeClip(base, c, target, { start }));
  };

  const onClipUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    if (d?.moved) hist.end();
  };

  /* ---------- drop from the media bin or the desktop ---------- */
  const onLaneDragOver = (e: React.DragEvent, tr: Track) => {
    if (e.dataTransfer.types.includes(MEDIA_MIME) || e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "copy";
      setDropTrack(tr.id);
    }
  };
  const [dropTrack, setDropTrack] = useState<string | null>(null);
  const onLaneDrop = (e: React.DragEvent, tr: Track) => {
    setDropTrack(null);
    const id = e.dataTransfer.getData(MEDIA_MIME);
    const time = timeAt(e.clientX);
    if (id) {
      e.preventDefault();
      e.stopPropagation();
      props.onDropMedia(id, tr.id, time);
    } else if (e.dataTransfer.files.length) {
      e.preventDefault();
      e.stopPropagation();
      props.onDropFiles(Array.from(e.dataTransfer.files), tr.id, time);
    }
  };

  const mainId = mainTrack(p).id;
  const step = tickStep(pps);
  const ticks: number[] = [];
  for (let s = 0; s * pps < width; s += step) ticks.push(s);
  const hoverThumb = (() => {
    if (!hover) return null;
    const pl = placed.find((x) => x.clip.trackId === mainId && hover.t >= x.start && hover.t < x.end);
    if (!pl?.clip.mediaId) return null;
    const r = rt.get(pl.clip.mediaId);
    if (!r) return null;
    return thumbAt(r.thumbs, pl.clip.in + (hover.t - pl.start) * (pl.clip.kind === "video" ? pl.clip.speed : 0));
  })();

  let y = 26;
  const rows = p.tracks.map((tr) => {
    const h = TRACK_H[tr.kind];
    const row = { tr, y, h };
    y += h;
    return row;
  });
  const totalH = y;

  return (
    <div ref={scroller} className="relative h-full overflow-auto overscroll-contain bg-surface-page" dir="ltr">
      <div ref={inner} className="relative select-none" style={{ width, height: totalH, minWidth: "100%" }}>
        {/* Ruler */}
        <div
          className="sticky top-0 z-20 h-[26px] cursor-col-resize border-b border-border bg-surface-card"
          style={{ width }}
          onPointerDown={onRulerDown}
          onPointerMove={onRulerMove}
          onPointerUp={() => (scrub.current = false)}
          onPointerLeave={() => !scrub.current && setHover(null)}
          role="slider"
          aria-label={t.playhead}
          aria-valuemin={0}
          aria-valuemax={dur}
          aria-valuenow={Math.round(clock.get() * 100) / 100}
          tabIndex={-1}
        >
          <div className="sticky start-0 z-10 h-full bg-surface-card" style={{ width: HEAD }} />
          {ticks.map((s) => (
            <div key={s} className="absolute top-0 h-full border-s border-border" style={{ left: HEAD + s * pps }}>
              <span className="absolute start-1 top-1 whitespace-nowrap font-mono text-[10px] leading-none text-text-tertiary tabular-nums">{fmtRuler(s, step)}</span>
            </div>
          ))}
          {ticks.map((s) =>
            [1, 2, 3, 4].map((k) => {
              const x = s + (k * step) / 5;
              return <div key={`${s}-${k}`} className="absolute bottom-0 h-1.5 border-s border-border" style={{ left: HEAD + x * pps }} />;
            }),
          )}
        </div>
        {hover && hoverThumb && (
          <div className="pointer-events-none absolute z-30 rounded-md border border-border bg-surface-card p-0.5 shadow-elevated" style={{ left: Math.max(HEAD, hover.x - 56), top: 28 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={hoverThumb} alt="" className="block h-[63px] w-[112px] rounded-sm object-cover" />
            <div className="text-center font-mono text-[10px] text-text-secondary">{fmtTc(hover.t)}</div>
          </div>
        )}

        {/* Tracks */}
        {rows.map(({ tr, y: top, h }) => (
          <div key={tr.id} className="absolute inset-x-0 border-b border-border" style={{ top, height: h }}>
            <TrackHead t={t} p={p} tr={tr} hist={hist} />
            <div
              data-track={tr.id}
              className={cn("absolute inset-y-0 end-0 transition-colors", dropTrack === tr.id && "bg-brand-primary-light/50", tr.kind === "main" && "bg-surface-section/60")}
              style={{ left: HEAD }}
              onPointerDown={(e) => {
                if (e.target !== e.currentTarget) return;
                setSelected([]);
                setSelTrans(null);
                seek(timeAt(e.clientX));
              }}
              onDragOver={(e) => onLaneDragOver(e, tr)}
              onDragLeave={() => setDropTrack(null)}
              onDrop={(e) => onLaneDrop(e, tr)}
            />
            {placed
              .filter((x) => x.clip.trackId === tr.id)
              .map((pl) => (
                <ClipView
                  key={pl.clip.id}
                  pl={pl}
                  p={p}
                  rt={rt}
                  rtVersion={props.rtVersion}
                  pps={pps}
                  h={h}
                  selected={selected.includes(pl.clip.id)}
                  dragging={dragging === pl.clip.id}
                  onDown={onClipDown}
                  onMove={onClipMove}
                  onUp={onClipUp}
                  t={t}
                />
              ))}
            {tr.kind === "main" &&
              placed
                .filter((x) => x.clip.trackId === tr.id)
                .map((pl, i) =>
                  i === 0 ? null : (
                    <button
                      key={`tr-${pl.clip.id}`}
                      type="button"
                      title={t.transition}
                      aria-label={t.transition}
                      aria-pressed={selTrans === pl.clip.id}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        setSelected([]);
                        setSelTrans(pl.clip.id);
                      }}
                      className={cn(
                        "absolute top-1/2 z-10 grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-md border shadow-xs transition-colors touch:h-8 touch:w-8",
                        pl.clip.transition ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-border bg-surface-card text-text-tertiary hover:text-text-primary",
                        selTrans === pl.clip.id && "ring-2 ring-brand-primary ring-offset-1",
                      )}
                      style={{ left: HEAD + (pl.start + pl.trans / 2) * pps }}
                    >
                      <ArrowLeftRight size={13} aria-hidden="true" />
                    </button>
                  ),
                )}
          </div>
        ))}
        <Playhead clock={clock} pps={pps} height={totalH} scroller={scroller} playing={playing} />
      </div>
    </div>
  );
}

function fmtRuler(s: number, step: number) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  const ss = step < 1 ? sec.toFixed(1) : String(Math.round(sec));
  return `${m}:${ss.padStart(step < 1 ? 4 : 2, "0")}`;
}

function Playhead({ clock, pps, height, scroller, playing }: { clock: Clock; pps: number; height: number; scroller: React.RefObject<HTMLDivElement | null>; playing: boolean }) {
  const t = useClock(clock);
  const x = HEAD + t * pps;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft + HEAD) el.scrollLeft = Math.max(0, x - HEAD - 40);
  }, [x, playing, scroller]);
  return (
    <div className="pointer-events-none absolute top-0 z-30" style={{ left: x, height }}>
      <div className="absolute -start-[5px] top-0 h-3 w-[11px] rounded-b-sm bg-semantic-error" />
      <div className="absolute start-0 top-0 h-full w-px bg-semantic-error" />
    </div>
  );
}

function TrackHead({ t, p, tr, hist }: { t: T; p: Project; tr: Track; hist: History }) {
  const empty = !p.clips.some((c) => c.trackId === tr.id);
  const canRemove = tr.kind !== "main" && empty && p.tracks.filter((x) => x.kind === tr.kind).length > 1;
  const Icon = tr.kind === "main" ? Video : tr.kind === "overlay" ? ImageIcon : Music;
  const set = (patch: Partial<Track>) => hist.commit({ ...p, tracks: p.tracks.map((x) => (x.id === tr.id ? { ...x, ...patch } : x)) });
  return (
    <div className="sticky start-0 z-10 flex h-full flex-col justify-center gap-0.5 border-e border-border bg-surface-card px-1.5" style={{ width: HEAD }}>
      <div className="flex items-center gap-1 text-[11px] font-medium text-text-secondary">
        <Icon size={12} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{trackLabel(t, p, tr)}</span>
      </div>
      <div className="flex items-center">
        <IconButton size="sm" label={tr.muted ? t.unmuteTrack : t.muteTrack} active={!!tr.muted} onClick={() => set({ muted: !tr.muted })}>
          {tr.muted ? <VolumeX size={13} aria-hidden="true" /> : <Volume2 size={13} aria-hidden="true" />}
        </IconButton>
        {tr.kind === "overlay" && (
          <IconButton size="sm" label={tr.hidden ? t.showTrack : t.hideTrack} active={!!tr.hidden} onClick={() => set({ hidden: !tr.hidden })}>
            {tr.hidden ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
          </IconButton>
        )}
        {canRemove && (
          <IconButton size="sm" variant="danger" label={t.removeTrack} onClick={() => hist.commit({ ...p, tracks: p.tracks.filter((x) => x.id !== tr.id) })}>
            <Trash2 size={13} aria-hidden="true" />
          </IconButton>
        )}
      </div>
    </div>
  );
}

const KIND_STYLE: Record<string, string> = {
  video: "border-brand-primary/60 bg-brand-primary-light",
  image: "border-semantic-warning/60 bg-semantic-warning/15",
  text: "border-semantic-success/60 bg-semantic-success/15",
  audio: "border-semantic-success/60 bg-semantic-success/10",
};

type ClipViewProps = {
  pl: Placed;
  p: Project;
  rt: Map<string, Runtime>;
  rtVersion: number;
  pps: number;
  h: number;
  selected: boolean;
  dragging: boolean;
  t: T;
  onDown: (e: RPE, pl: Placed, mode: "move" | "trimL" | "trimR") => void;
  onMove: (e: RPE) => void;
  onUp: () => void;
};

const ClipView = memo(function ClipView({ pl, p, rt, pps, h, selected, dragging, t, onDown, onMove, onUp }: ClipViewProps) {
  const c = pl.clip;
  const m = mediaOf(p, c.mediaId);
  const r = c.mediaId ? rt.get(c.mediaId) : undefined;
  const w = Math.max(6, pl.len * pps);
  const name = c.kind === "text" ? c.textStyle?.text || t.text : (m?.name ?? "");
  const innerH = h - 8;
  const tiles = useMemo(() => {
    if (!r || (c.kind !== "video" && c.kind !== "image") || !r.thumbs.length) return [];
    const tw = Math.round((innerH * 16) / 9);
    const n = Math.min(80, Math.ceil(w / tw));
    return Array.from({ length: n }, (_, i) => ({ x: i * tw, w: tw, src: c.kind === "image" ? r.thumbs[0][1] : thumbAt(r.thumbs, c.in + ((i + 0.5) * tw * c.speed) / pps) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, r?.thumbs, c.kind, c.in, c.speed, w, pps, innerH]);
  const wave = useMemo(() => {
    if (!r?.peaks || c.kind !== "audio") return "";
    const pk = r.peaks;
    const parts: string[] = [];
    const mid = innerH / 2;
    const n = Math.min(w, 3000);
    for (let x = 0; x < n; x += 2) {
      const st = c.in + (x / pps) * c.speed;
      const v = pk[Math.floor(st * PEAKS_PER_SEC)] ?? 0;
      const a = Math.max(0.5, v * mid * 0.9 * Math.min(2, c.volume));
      parts.push(`M${x} ${(mid - a).toFixed(1)}V${(mid + a).toFixed(1)}`);
    }
    return parts.join("");
  }, [r?.peaks, c.kind, c.in, c.speed, c.volume, w, pps, innerH]);
  const missing = !!c.mediaId && !r;
  const Icon = c.kind === "text" ? Type : c.kind === "audio" ? Music : c.kind === "image" ? ImageIcon : Video;
  return (
    <div
      role="button"
      tabIndex={-1}
      aria-label={name}
      aria-pressed={selected}
      className={cn(
        "absolute top-1 cursor-grab touch-none overflow-hidden rounded-md border text-text-primary active:cursor-grabbing",
        KIND_STYLE[c.kind],
        missing && "border-dashed border-semantic-error bg-semantic-error/10",
        selected && "z-[5] ring-2 ring-brand-primary",
        dragging && "opacity-80 shadow-elevated",
      )}
      style={{ left: HEAD + pl.start * pps, width: w, height: innerH }}
      onPointerDown={(e) => onDown(e, pl, "move")}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      {tiles.map((tl, i) =>
        tl.src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={tl.src} alt="" draggable={false} className="pointer-events-none absolute top-0 h-full object-cover opacity-90" style={{ left: tl.x, width: tl.w }} />
        ) : null,
      )}
      {wave && (
        <svg className="pointer-events-none absolute inset-0 text-semantic-success" width={w} height={innerH} aria-hidden="true">
          <path d={wave} stroke="currentColor" strokeWidth={1.2} />
        </svg>
      )}
      {c.fadeIn > 0 && <div className="pointer-events-none absolute inset-y-0 start-0 bg-gradient-to-r from-black/55 to-transparent" style={{ width: c.fadeIn * pps }} />}
      {c.fadeOut > 0 && <div className="pointer-events-none absolute inset-y-0 end-0 bg-gradient-to-l from-black/55 to-transparent" style={{ width: c.fadeOut * pps }} />}
      {pl.trans > 0 && <div className="pointer-events-none absolute inset-y-0 start-0 bg-brand-primary/30" style={{ width: pl.trans * pps }} />}
      <div className="pointer-events-none absolute inset-x-1 top-0.5 flex items-center gap-1 text-[10px] font-medium leading-tight">
        <span className="flex min-w-0 items-center gap-1 rounded-sm bg-surface-card/85 px-1 py-px">
          <Icon size={10} aria-hidden="true" className="shrink-0" />
          <span className="truncate" dir="auto">
            {name}
          </span>
        </span>
        {c.speed !== 1 && (c.kind === "video" || c.kind === "audio") && <span className="shrink-0 rounded-sm bg-surface-card/85 px-1 py-px tabular-nums">{c.speed}x</span>}
        {(c.muted || c.volume === 0) && (c.kind === "video" || c.kind === "audio") && (
          <span className="shrink-0 rounded-sm bg-surface-card/85 px-0.5 py-px">
            <VolumeX size={10} aria-hidden="true" />
          </span>
        )}
      </div>
      {/* Trim handles */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 start-0 w-2 cursor-ew-resize bg-transparent hover:bg-brand-primary/40 touch:w-3.5"
        onPointerDown={(e) => onDown(e, pl, "trimL")}
      >
        {selected && <span className="absolute inset-y-1 start-0.5 w-1 rounded-full bg-brand-primary" />}
      </div>
      <div aria-hidden="true" className="absolute inset-y-0 end-0 w-2 cursor-ew-resize bg-transparent hover:bg-brand-primary/40 touch:w-3.5" onPointerDown={(e) => onDown(e, pl, "trimR")}>
        {selected && <span className="absolute inset-y-1 end-0.5 w-1 rounded-full bg-brand-primary" />}
      </div>
    </div>
  );
});
