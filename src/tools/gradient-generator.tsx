"use client";
// Gradient builder (flagship of the design-kit round, 2026-12-06): linear, radial, conic and mesh gradients in one
// editor. Draggable stops on a bar and on the canvas, angle dial, sRGB / OKLab / OKLCH blending with a banding
// comparison, grain, looks, colors from a photo, undo/redo, URL state. Exports CSS (with fallback), Tailwind v4,
// React, SVG and PNG/JPG/WebP at 1x-4x. Model in ./_design/g-gradient.ts.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Plus, Redo, Shuffle, Trash2, Undo } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import {
  AngleDial,
  CanvasToolbar,
  Check,
  ChipGrid,
  ColoursFromPhoto,
  copyText,
  EditorLayout,
  ExportPanel,
  HexField,
  InspectorAction,
  InspectorHint,
  InspectorSection,
  PairedNumber,
  PresetGallery,
  ToolbarButton,
  ToolbarDivider,
  useUndo,
  useUrlState,
  ValueSlider,
  type ToolProps,
} from "./kit";
import { hex, hslToRgb, rng } from "./_design/color";
import { randomMesh, type MeshPoint } from "./_design/c-art";
import {
  colorAt,
  cssCode,
  decMesh,
  decStops,
  DEFAULT,
  drawGradient,
  encMesh,
  encStops,
  GRAIN_TILE,
  gradientSvg,
  KINDS,
  linearLine,
  meshSvgOf,
  previewStyle,
  PRESETS,
  radialRadii,
  reactCode,
  resolvedStops,
  SPACES,
  svgUri,
  tailwindCode,
  type GState,
  type Kind,
  type Space,
  type Stop,
} from "./_design/g-gradient";

const RATIOS = [
  ["16:9", 1600, 900],
  ["4:3", 1600, 1200],
  ["1:1", 1200, 1200],
  ["4:5", 1080, 1350],
  ["9:16", 900, 1600],
] as const;
const SPACE_LABEL: Record<Space, string> = { srgb: "sRGB", oklab: "OKLab", oklch: "OKLCH" };
const MAX_STOPS = 10;
const MAX_POINTS = 10;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function KindIcon({ kind }: { kind: Kind }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {kind === "linear" && (
        <>
          <rect x="4" y="4" width="16" height="16" rx="3" {...p} />
          <path d="M8 16 16 8" {...p} />
        </>
      )}
      {kind === "radial" && (
        <>
          <circle cx="12" cy="12" r="8" {...p} />
          <circle cx="12" cy="12" r="4" {...p} />
        </>
      )}
      {kind === "conic" && (
        <>
          <circle cx="12" cy="12" r="8" {...p} />
          <path d="M12 12V4M12 12l6 5" {...p} />
        </>
      )}
      {kind === "mesh" && (
        <>
          <circle cx="9" cy="9" r="4.5" {...p} />
          <circle cx="15.5" cy="10" r="3.5" {...p} />
          <circle cx="11" cy="16" r="3.5" {...p} />
        </>
      )}
    </svg>
  );
}

/** Largest w x h box of the given ratio that fits inside the element. */
function useFit(ratio: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const W = el.clientWidth, H = el.clientHeight;
      if (!W || !H) return;
      const w = Math.min(W, H * ratio);
      setBox({ w: Math.floor(w), h: Math.floor(w / ratio) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ratio]);
  return [ref, box] as const;
}

function randomLook(kind: Kind, seed: number): Partial<GState> {
  const r = rng(seed);
  const h0 = Math.floor(r() * 360);
  const spread = 30 + r() * 80;
  const col = (i: number) => hex({ ...hslToRgb((h0 + i * spread) % 360, 60 + r() * 30, 45 + r() * 20), a: 1 });
  if (kind === "mesh") {
    const pal = [0, 1, 2, 3].map(col);
    return { mesh: randomMesh(seed, pal, 4 + Math.floor(r() * 2)), meshBg: hex({ ...hslToRgb(h0, 40, r() > 0.5 ? 92 : 8), a: 1 }) };
  }
  const n = 2 + Math.floor(r() * 3);
  return { stops: Array.from({ length: n }, (_, i) => ({ c: col(i), p: Math.round((i / (n - 1)) * 100) })), angle: Math.round(r() * 24) * 15 };
}

/** The stops bar of the inspector: the gradient left to right (in the chosen space), draggable handles, click to add. */
function StopsBar({ g, sel, onSelect, onMove, onEnd, onAdd, onRemove, label }: { g: GState; sel: number; onSelect: (i: number) => void; onMove: (i: number, p: number) => void; onEnd: () => void; onAdd: (p: number) => void; onRemove: (i: number) => void; label: string }) {
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const bg = `linear-gradient(90deg, ${resolvedStops({ ...g, repeat: false }, { tile: false })
    .map((s) => `${s.c} ${s.p}%`)
    .join(", ")})`;
  const pct = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.round(clamp((x - r.left) / r.width, 0, 1) * 1000) / 10;
  };
  return (
    <div dir="ltr" className="select-none px-2.5 pb-2 pt-1">
      <div ref={bar} className="relative h-8 cursor-copy rounded-lg border border-black/10 dark:border-white/15" style={{ background: bg }} onPointerDown={(e) => e.target === bar.current && onAdd(pct(e.clientX))}>
        {g.stops.map((s, i) => (
          <button
            key={i}
            type="button"
            role="slider"
            aria-label={`${label} ${i + 1}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={s.p}
            aria-valuetext={`${s.c} ${s.p}%`}
            className={`absolute top-1/2 h-10 w-4 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-md border-2 shadow-card focus-visible:shadow-focus focus-visible:outline-none touch:w-6 ${i === sel ? "z-10 border-text-primary" : "border-white"}`}
            style={{ left: `${s.p}%`, background: s.c }}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = i;
              onSelect(i);
            }}
            onPointerMove={(e) => drag.current === i && onMove(i, pct(e.clientX))}
            onPointerUp={() => {
              drag.current = null;
              onEnd();
            }}
            onKeyDown={(e) => {
              const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
              if (e.key === "Delete" || e.key === "Backspace") {
                e.preventDefault();
                onRemove(i);
                return;
              }
              if (!d) return;
              e.preventDefault();
              e.stopPropagation();
              onSelect(i);
              onMove(i, clamp(s.p + d * (e.shiftKey ? 10 : 1), 0, 100));
              onEnd();
            }}
          />
        ))}
      </div>
    </div>
  );
}

export default function GradientGenerator({ t, c }: ToolProps) {
  const u = useUndo<GState>(DEFAULT);
  const g = u.state;
  const [sel, setSel] = useState(1);
  const [size, setSize] = useState<[number, number]>([1600, 900]);
  const [locked, setLocked] = useState(true);
  const [supportsIn, setSupportsIn] = useState(false);
  const [dragging, setDragging] = useState<number | "center" | null>(null);
  useEffect(() => setSupportsIn(typeof CSS !== "undefined" && !!CSS.supports?.("background-image", "linear-gradient(in oklch, red, blue)")), []);

  const patch = (p: Partial<GState> | ((g: GState) => Partial<GState>), merge?: string) => u.set((prev) => ({ ...prev, ...(typeof p === "function" ? p(prev) : p) }), merge ? { merge } : undefined);
  const quiet = (p: Partial<GState>) => u.set((prev) => ({ ...prev, ...p }), { history: false });
  const mesh = g.kind === "mesh";
  const count = mesh ? g.mesh.length : g.stops.length;
  const cur = Math.min(sel, count - 1);

  useUrlState({
    k: { value: g.kind, default: DEFAULT.kind, set: (v) => KINDS.includes(v as Kind) && quiet({ kind: v as Kind }) },
    a: { value: g.angle, default: DEFAULT.angle, set: (v) => quiet({ angle: ((Math.round(v) % 360) + 360) % 360 }) },
    s: { value: encStops(g.stops), default: encStops(DEFAULT.stops), set: (v) => { const s = decStops(v); if (s) quiet({ stops: s }); } },
    i: { value: g.space, default: DEFAULT.space, set: (v) => SPACES.includes(v as Space) && quiet({ space: v as Space }) },
    n: { value: g.grain, default: 0, set: (v) => quiet({ grain: clamp(v, 0, 1) }) },
    x: { value: g.cx, default: 50, set: (v) => quiet({ cx: clamp(v, 0, 100) }) },
    y: { value: g.cy, default: 50, set: (v) => quiet({ cy: clamp(v, 0, 100) }) },
    sh: { value: g.shape, default: "circle", set: (v) => quiet({ shape: v === "ellipse" ? "ellipse" : "circle" }) },
    r: { value: g.repeat, default: false, set: (v) => quiet({ repeat: v }) },
    m: { value: encMesh(g.mesh), default: encMesh(DEFAULT.mesh), set: (v) => { const m = decMesh(v); if (m) quiet({ mesh: m }); } },
    bg: { value: g.meshBg.slice(1), default: DEFAULT.meshBg.slice(1), set: (v) => /^[0-9a-f]{6}$/i.test(v) && quiet({ meshBg: `#${v.toLowerCase()}` }) },
    bl: { value: g.blur, default: DEFAULT.blur, set: (v) => quiet({ blur: clamp(v, 0, 100) }) },
    w: { value: size[0], default: 1600, set: (v) => setSize((s) => [clamp(Math.round(v), 16, 8192), s[1]]) },
    h: { value: size[1], default: 900, set: (v) => setSize((s) => [s[0], clamp(Math.round(v), 16, 8192)]) },
  });

  /* ---------- edits */
  const moveStop = (i: number, p: number) => patch((prev) => ({ stops: prev.stops.map((s, j) => (j === i ? { ...s, p } : s)) }), `stop${i}`);
  const setStop = (i: number, v: Partial<Stop>) => patch((prev) => ({ stops: prev.stops.map((s, j) => (j === i ? { ...s, ...v } : s)) }), `stopc${i}`);
  const addStop = (p: number) => {
    if (g.stops.length >= MAX_STOPS) return;
    patch((prev) => ({ stops: [...prev.stops, { c: colorAt(prev.stops, p, prev.space), p }] }));
    setSel(g.stops.length);
  };
  const removeStop = (i: number) => {
    if (g.stops.length <= 2) return;
    patch((prev) => ({ stops: prev.stops.filter((_, j) => j !== i) }));
    setSel(Math.max(0, i - 1));
  };
  const setPoint = (i: number, v: Partial<MeshPoint>, merge = `pt${i}`) => patch((prev) => ({ mesh: prev.mesh.map((m, j) => (j === i ? { ...m, ...v } : m)) }), merge);
  const addPoint = (x = 50, y = 50) => {
    if (g.mesh.length >= MAX_POINTS) return;
    const r = rng(g.mesh.length * 97 + Math.round(x * y));
    patch((prev) => ({ mesh: [...prev.mesh, { x: Math.round(x), y: Math.round(y), r: 45, color: hex({ ...hslToRgb(Math.floor(r() * 360), 70, 60), a: 1 }) }] }));
    setSel(g.mesh.length);
  };
  const removePoint = (i: number) => {
    if (g.mesh.length <= 1) return;
    patch((prev) => ({ mesh: prev.mesh.filter((_, j) => j !== i) }));
    setSel(Math.max(0, i - 1));
  };
  const remove = (i: number) => (mesh ? removePoint(i) : removeStop(i));
  const shuffle = () => {
    patch(randomLook(g.kind, Math.floor(Math.random() * 1e9)));
    setSel(0);
  };
  const reverse = () => patch((prev) => ({ stops: prev.stops.map((s) => ({ ...s, p: +(100 - s.p).toFixed(1) })) }));
  const pickLook = (id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    patch({ ...DEFAULT, grain: 0, repeat: false, ...p.g, mesh: p.g.mesh ?? g.mesh, meshBg: p.g.meshBg ?? g.meshBg });
    setSel(0);
  };
  const fromPhoto = (cols: string[]) => {
    if (mesh) {
      const [bg, ...rest] = cols;
      patch((prev) => ({ meshBg: bg, mesh: prev.mesh.map((m, i) => ({ ...m, color: rest[i % rest.length] ?? bg })) }));
    } else {
      const n = clamp(cols.length, 2, 5);
      patch({ stops: cols.slice(0, n).map((col, i) => ({ c: col, p: Math.round((i / (n - 1)) * 100) })) });
    }
  };
  const setRatio = (id: string) => {
    const r = RATIOS.find((x) => x[0] === id);
    if (r) setSize([r[1], r[2]]);
  };
  const ratioId = RATIOS.find((r) => Math.abs(r[1] / r[2] - size[0] / size[1]) < 0.005)?.[0] ?? null;

  /* ---------- canvas */
  const [areaRef, box] = useFit(size[0] / size[1]);
  const { w: bw, h: bh } = box;
  const meshUri = useMemo(() => (mesh && bw > 0 ? svgUri(meshSvgOf(g, Math.max(64, Math.round(bw)), Math.max(64, Math.round(bh)))) : ""), [mesh, g, bw, bh]);
  const ccx = (g.cx / 100) * bw, ccy = (g.cy / 100) * bh;
  const ringR = Math.min(bw, bh) * 0.32;
  const stopXY = (p: number): [number, number] => {
    if (g.kind === "linear") {
      const l = linearLine(g.angle, bw, bh);
      return [l.x1 + ((l.x2 - l.x1) * p) / 100, l.y1 + ((l.y2 - l.y1) * p) / 100];
    }
    if (g.kind === "radial") return [ccx + (radialRadii(g, bw, bh).rx * p) / 100, ccy];
    const a = ((g.angle + p * 3.6) * Math.PI) / 180;
    return [ccx + Math.sin(a) * ringR, ccy - Math.cos(a) * ringR];
  };
  const local = (e: { clientX: number; clientY: number }, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const project = (x: number, y: number) => {
    if (g.kind === "linear") {
      const l = linearLine(g.angle, bw, bh);
      const dx = l.x2 - l.x1, dy = l.y2 - l.y1;
      return clamp(Math.round((((x - l.x1) * dx + (y - l.y1) * dy) / (dx * dx + dy * dy)) * 1000) / 10, 0, 100);
    }
    if (g.kind === "radial") return clamp(Math.round(((x - ccx) / (radialRadii(g, bw, bh).rx || 1)) * 1000) / 10, 0, 100);
    const deg = (Math.atan2(x - ccx, -(y - ccy)) * 180) / Math.PI;
    return Math.round(((((deg - g.angle) % 360) + 360) % 360) / 0.36) / 10;
  };
  const stage = useRef<HTMLDivElement>(null);
  const onHandleMove = (e: RPointerEvent) => {
    if (dragging == null || !stage.current) return;
    const [x, y] = local(e, stage.current);
    if (dragging === "center") return patch({ cx: Math.round(clamp((x / bw) * 100, 0, 100)), cy: Math.round(clamp((y / bh) * 100, 0, 100)) }, "center");
    if (mesh) return setPoint(dragging, { x: Math.round(clamp((x / bw) * 100, 0, 100)), y: Math.round(clamp((y / bh) * 100, 0, 100)) });
    moveStop(dragging, project(x, y));
  };
  const grab = (e: RPointerEvent, what: number | "center") => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(what);
    if (what !== "center") setSel(what);
  };
  const release = () => {
    setDragging(null);
    u.commit();
  };
  const handleKeys = (e: React.KeyboardEvent, i: number) => {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(i);
      return;
    }
    const d = e.shiftKey ? 10 : 1;
    const v: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    if (!v[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    setSel(i);
    if (mesh) setPoint(i, { x: clamp(g.mesh[i].x + v[e.key][0], 0, 100), y: clamp(g.mesh[i].y + v[e.key][1], 0, 100) }, "keys");
    else moveStop(i, clamp(g.stops[i].p + v[e.key][0] - v[e.key][1], 0, 100));
  };
  const handleCls = (on: boolean) =>
    `absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 shadow-elevated outline-none focus-visible:ring-2 focus-visible:ring-brand-primary active:cursor-grabbing touch:after:absolute touch:after:-inset-2.5 touch:after:rounded-full touch:after:content-[''] ${on ? "z-10 scale-125 border-white ring-2 ring-black/40" : "border-white"}`;

  const lineGeo = g.kind === "linear" ? linearLine(g.angle, bw, bh) : null;
  const canvas = (
    <div ref={areaRef} className="flex h-full w-full items-center justify-center">
      {bw > 0 && (
        <div
          ref={stage}
          dir="ltr"
          className="relative touch-none select-none"
          style={{ width: bw, height: bh }}
          onPointerMove={onHandleMove}
          onPointerUp={release}
          onDoubleClick={(e) => {
            if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.surface) return;
            const [x, y] = local(e, e.currentTarget);
            if (mesh) addPoint((x / bw) * 100, (y / bh) * 100);
            else addStop(project(x, y));
          }}
        >
          <div data-surface="1" role="img" aria-label={t.preview} className="absolute inset-0 overflow-hidden rounded-xl shadow-card ring-1 ring-black/5" style={mesh ? { background: g.meshBg } : previewStyle(g, supportsIn)}>
            {mesh ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={meshUri} alt="" data-surface="1" draggable={false} className="h-full w-full" />
            ) : (
              g.grain > 0 && <div data-surface="1" className="absolute inset-0 mix-blend-overlay" style={{ backgroundImage: GRAIN_TILE, opacity: g.grain }} />
            )}
          </div>
          {lineGeo && (
            <svg className="pointer-events-none absolute inset-0 overflow-visible" width={bw} height={bh} aria-hidden="true">
              <line x1={lineGeo.x1} y1={lineGeo.y1} x2={lineGeo.x2} y2={lineGeo.y2} stroke="black" strokeOpacity={0.25} strokeWidth={3} />
              <line x1={lineGeo.x1} y1={lineGeo.y1} x2={lineGeo.x2} y2={lineGeo.y2} stroke="white" strokeOpacity={0.7} strokeWidth={1.5} strokeDasharray="4 4" />
            </svg>
          )}
          {g.kind === "conic" && <div aria-hidden="true" className="pointer-events-none absolute rounded-full border border-dashed border-white/70" style={{ left: ccx - ringR, top: ccy - ringR, width: ringR * 2, height: ringR * 2 }} />}
          {(g.kind === "radial" || g.kind === "conic") && (
            <button
              type="button"
              aria-label={t.center}
              className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-sm border-2 border-white bg-black/40 shadow-elevated outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              style={{ left: ccx, top: ccy }}
              onPointerDown={(e) => grab(e, "center")}
              onKeyDown={(e) => {
                const d = e.shiftKey ? 10 : 1;
                const v: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
                if (!v[e.key]) return;
                e.preventDefault();
                e.stopPropagation();
                patch({ cx: clamp(g.cx + v[e.key][0], 0, 100), cy: clamp(g.cy + v[e.key][1], 0, 100) }, "center");
              }}
            />
          )}
          {mesh
            ? g.mesh.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`${t.point} ${i + 1}`}
                  aria-pressed={i === cur}
                  className={handleCls(i === cur)}
                  style={{ left: (p.x / 100) * bw, top: (p.y / 100) * bh, background: p.color }}
                  onPointerDown={(e) => grab(e, i)}
                  onKeyDown={(e) => handleKeys(e, i)}
                  onFocus={() => setSel(i)}
                />
              ))
            : g.stops.map((s, i) => {
                const [x, y] = stopXY(s.p);
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={`${t.color} ${i + 1}, ${Math.round(s.p)}%`}
                    aria-pressed={i === cur}
                    className={handleCls(i === cur)}
                    style={{ left: x, top: y, background: s.c }}
                    onPointerDown={(e) => grab(e, i)}
                    onKeyDown={(e) => handleKeys(e, i)}
                    onFocus={() => setSel(i)}
                  />
                );
              })}
        </div>
      )}
    </div>
  );

  const toolbar = (
    <CanvasToolbar label={t.tools}>
      {KINDS.map((k) => (
        <ToolbarButton key={k} label={t[k]} active={g.kind === k} onClick={() => (patch({ kind: k }), setSel(0))}>
          <KindIcon kind={k} />
        </ToolbarButton>
      ))}
      <ToolbarDivider />
      <ToolbarButton label={mesh ? t.addPoint : t.addStop} disabled={mesh ? g.mesh.length >= MAX_POINTS : g.stops.length >= MAX_STOPS} onClick={() => (mesh ? addPoint() : addStop(50))}>
        <Plus />
      </ToolbarButton>
      <ToolbarButton label={c.shuffle ?? t.random} shortcut="R" onClick={shuffle}>
        <Shuffle />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={c.undo ?? "Undo"} shortcut="mod+Z" disabled={!u.canUndo} onClick={u.undo}>
        <Undo />
      </ToolbarButton>
      <ToolbarButton label={c.redo ?? "Redo"} shortcut="mod+Shift+Z" disabled={!u.canRedo} onClick={u.redo}>
        <Redo />
      </ToolbarButton>
    </CanvasToolbar>
  );

  // "R" shuffles while focus is not in a field.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "r" || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable]")) return;
      shuffle();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const notes = { fallback: t.fallbackComment, meshNote: t.meshNote, grainNote: t.grainNote };
  const css = cssCode(g, notes);
  const conicPng = (w: number, h: number) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    drawGradient(cv.getContext("2d")!, { ...g, grain: 0 }, w, h);
    return cv.toDataURL("image/png");
  };
  const raster = async (w: number, h: number) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d")!;
    if (!mesh) {
      drawGradient(ctx, g, w, h);
      return cv;
    }
    const url = URL.createObjectURL(new Blob([meshSvgOf(g, w, h)], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      await new Promise<void>((res, rej) => ((img.onload = () => res()), (img.onerror = () => rej(new Error("svg"))), (img.src = url)));
      ctx.drawImage(img, 0, 0, w, h);
    } finally {
      URL.revokeObjectURL(url);
    }
    return cv;
  };

  const stop = g.stops[cur];
  const point = g.mesh[cur];
  const inspector = (
    <>
      <InspectorSection label={t.looks}>
        <PresetGallery label={t.looks} items={PRESETS.map((p) => ({ value: p.id, label: t[`look_${p.id}`] ?? p.id, preview: <span className="absolute inset-0" style={previewStyle({ ...DEFAULT, ...p.g, mesh: p.g.mesh ?? DEFAULT.mesh, meshBg: p.g.meshBg ?? DEFAULT.meshBg } as GState, supportsIn)} /> }))} onPick={pickLook} />
      </InspectorSection>

      <InspectorSection label={t.type}>
        <ChipGrid label={t.type} value={g.kind} onChange={(k) => (patch({ kind: k }), setSel(0))} columns={4} options={KINDS.map((k) => ({ value: k, label: t[k] }))} />
      </InspectorSection>

      {mesh ? (
        <InspectorSection label={t.points} action={{ label: t.addPoint, onClick: () => addPoint(), disabled: g.mesh.length >= MAX_POINTS }}>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.points}>
            {g.mesh.map((p, i) => (
              <button key={i} type="button" aria-label={`${t.point} ${i + 1}`} aria-pressed={i === cur} onClick={() => setSel(i)} className={`h-8 w-8 rounded-full border-2 shadow-xs focus-visible:shadow-focus focus-visible:outline-none touch:h-10 touch:w-10 ${i === cur ? "border-text-primary" : "border-white dark:border-white/30"}`} style={{ background: p.color }} />
            ))}
          </div>
          {point && (
            <>
              <div className="flex items-center gap-1.5">
                <HexField label={`${t.point} ${cur + 1}`} value={point.color} onChange={(v) => setPoint(cur, { color: v }, `ptc${cur}`)} eyedropperLabel={c.pickScreenColor} className="min-w-0 flex-1" />
                <IconButton label={c.remove} size="lg" variant="secondary" disabled={g.mesh.length <= 1} onClick={() => removePoint(cur)}>
                  <Trash2 size={16} aria-hidden="true" />
                </IconButton>
              </div>
              <ValueSlider label={t.size} value={point.r} onChange={(v) => setPoint(cur, { r: v }, `ptr${cur}`)} onChangeEnd={u.commit} min={5} max={100} unit="%" defaultValue={45} />
            </>
          )}
          <HexField label={t.base} showLabel value={g.meshBg} onChange={(v) => patch({ meshBg: v }, "meshbg")} eyedropperLabel={c.pickScreenColor} />
          <ValueSlider label={t.softness} value={g.blur} onChange={(v) => patch({ blur: v }, "blur")} onChangeEnd={u.commit} min={0} max={100} defaultValue={60} />
        </InspectorSection>
      ) : (
        <InspectorSection label={t.stops} action={{ label: t.reverse, onClick: reverse }}>
          <StopsBar g={g} sel={cur} onSelect={setSel} onMove={moveStop} onEnd={u.commit} onAdd={addStop} onRemove={removeStop} label={t.color} />
          {stop && (
            <>
              <div className="flex items-center gap-1.5">
                <HexField label={`${t.color} ${cur + 1}`} value={stop.c} onChange={(v) => setStop(cur, { c: v })} eyedropperLabel={c.pickScreenColor} className="min-w-0 flex-1" />
                <IconButton label={t.removeStop} size="lg" variant="secondary" disabled={g.stops.length <= 2} onClick={() => removeStop(cur)}>
                  <Trash2 size={16} aria-hidden="true" />
                </IconButton>
              </div>
              <ValueSlider label={t.position} value={stop.p} onChange={(v) => moveStop(cur, v)} onChangeEnd={u.commit} min={0} max={100} step={0.5} format={(v) => `${+v.toFixed(1)}%`} />
            </>
          )}
          <InspectorHint>{t.barHint}</InspectorHint>
        </InspectorSection>
      )}

      {!mesh && (
        <InspectorSection label={g.kind === "radial" ? t.shape : t.angle}>
          {g.kind !== "radial" ? (
            <div className="flex items-center gap-2">
              <AngleDial label={t.angle} value={g.angle} onChange={(v) => patch({ angle: v }, "angle")} onChangeEnd={u.commit} />
              <ValueSlider label={t.angle} value={g.angle} onChange={(v) => patch({ angle: v }, "angle")} onChangeEnd={u.commit} min={0} max={359} format={(v) => `${v}°`} defaultValue={g.kind === "linear" ? 180 : 0} className="flex-1" />
            </div>
          ) : (
            <ChipGrid label={t.shape} value={g.shape} onChange={(v) => patch({ shape: v })} columns={2} options={[{ value: "circle" as const, label: t.circle }, { value: "ellipse" as const, label: t.ellipse }]} />
          )}
          {g.kind !== "linear" && (
            <>
              <ValueSlider label={t.centerX} value={g.cx} onChange={(v) => patch({ cx: v }, "center")} onChangeEnd={u.commit} min={0} max={100} unit="%" defaultValue={50} />
              <ValueSlider label={t.centerY} value={g.cy} onChange={(v) => patch({ cy: v }, "center")} onChangeEnd={u.commit} min={0} max={100} unit="%" defaultValue={50} />
            </>
          )}
          <Check label={t.repeating} v={g.repeat} set={(v) => patch({ repeat: v })} />
        </InspectorSection>
      )}

      {!mesh && (
        <InspectorSection label={t.blending}>
          <div role="radiogroup" aria-label={t.blending} className="space-y-1.5">
            {SPACES.map((s) => {
              const on = g.space === s;
              const strip = `linear-gradient(90deg, ${resolvedStops({ ...g, space: s, repeat: false }, { tile: false, steps: 12 })
                .map((x) => `${x.c} ${x.p}%`)
                .join(", ")})`;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => patch({ space: s })}
                  className={`flex w-full items-center gap-2 rounded-xl border p-1 ps-2.5 text-start transition-colors focus-visible:shadow-focus focus-visible:outline-none ${on ? "border-border-hover bg-surface-card shadow-card" : "border-transparent hover:bg-text-primary/[0.04]"}`}
                >
                  <span className={`w-14 shrink-0 text-xs ${on ? "font-medium text-text-primary" : "text-text-tertiary"}`} dir="ltr">
                    {SPACE_LABEL[s]}
                  </span>
                  <span dir="ltr" aria-hidden="true" className="h-7 min-w-0 flex-1 rounded-lg" style={{ background: strip }} />
                </button>
              );
            })}
          </div>
          <InspectorHint>{supportsIn ? t.blendHint : `${t.blendHint} ${t.noIn}`}</InspectorHint>
        </InspectorSection>
      )}

      <InspectorSection label={t.grain} defaultOpen={false}>
        <ValueSlider label={t.grain} value={Math.round(g.grain * 100)} onChange={(v) => patch({ grain: v / 100 }, "grain")} onChangeEnd={u.commit} min={0} max={60} unit="%" defaultValue={0} />
      </InspectorSection>

      <InspectorSection label={c.colorsFromPhoto ?? t.fromPhoto} defaultOpen={false}>
        <ColoursFromPhoto c={c} onColors={fromPhoto} count={mesh ? Math.min(6, g.mesh.length + 1) : 4} />
      </InspectorSection>

      <InspectorSection label={t.canvas} defaultOpen={false}>
        <ChipGrid label={t.ratio} value={ratioId} onChange={setRatio} options={RATIOS.map((r) => ({ value: r[0], label: r[0], dir: "ltr" as const }))} />
        <PairedNumber value={size} onChange={setSize} labels={[c.width ?? "W", c.height ?? "H"]} min={16} max={8192} locked={locked} onLockedChange={setLocked} lockLabel={c.lockRatio} />
      </InspectorSection>

      <InspectorSection label={c.export ?? "Export"} action={<InspectorAction onClick={() => copyText(css)}>{c.copyX ? c.copyX.replace("{x}", "CSS") : "Copy CSS"}</InspectorAction>}>
        <ExportPanel
          c={c}
          name={mesh ? "mesh-gradient" : `${g.kind}-gradient`}
          size={size}
          raster={raster}
          svg={(w, h) => gradientSvg(g, w, h, g.kind === "conic" ? conicPng(w, h) : undefined)}
          code={[
            { id: "css", label: "CSS", code: css, filename: "gradient.css" },
            { id: "tw", label: "Tailwind", code: tailwindCode(g) },
            { id: "react", label: "React", code: reactCode(g) },
          ]}
        />
      </InspectorSection>
    </>
  );

  return (
    <div>
      <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} hint={mesh ? t.hintMesh : t.hintStops} inspectorLabel={t.settings} dots />
    </div>
  );
}
