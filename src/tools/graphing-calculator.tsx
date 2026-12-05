"use client";
// Graphing calculator: type equations, see them drawn. y = f(x), x = g(y), polar r = f(θ), parametric
// (f(t), g(t)), points, implicit curves (x² + y² = 9), shaded inequalities, user functions f(x) = ...,
// and sliders for any letter (a = 2) with play. Pan by dragging, zoom with the wheel or pinch, trace any
// curve, tap roots / extrema / intersections for exact values, table of values, PNG export and share link.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Close, Download, Link, MoreHorizontal, Pause, Play, Plus, RotateCcw, Table, ZoomIn, ZoomOut } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, copyText, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { analyze, fmtNum, type Kind } from "./_graph/math";
import { bounds, draw, findPois, nearest, toMath, toPx, type Hits, type Item, type Poi, type Style, type View } from "./_graph/draw";

const COLORS = ["#c74440", "#2d70b3", "#388c46", "#6042a6", "#e8770e", "#0e9aa7"];
type Row = { id: number; text: string; color: string; hidden: boolean; style: Style; min: number; max: number; step: number; tmin: number; tmax: number; table: boolean };
type Data = { rows: Row[]; view: View };
const DKEY = "nifkit:graph:data";
const DEFAULT_VIEW: View = { cx: 0, cy: 0, s: 50 };
let uid = Date.now();
const mkRow = (text: string, i: number, extra: Partial<Row> = {}): Row => ({ id: ++uid, text, color: COLORS[i % COLORS.length], hidden: false, style: "solid", min: -10, max: 10, step: 0.1, tmin: 0, tmax: 2 * Math.PI, table: false, ...extra });

const EXAMPLES: { id: string; rows: string[]; view?: View; extra?: Record<number, Partial<Row>> }[] = [
  { id: "parabola", rows: ["y = a(x - h)^2 + k", "a = 1", "h = 2", "k = -3"] },
  { id: "trig", rows: ["y = sin(x)", "y = cos(x)", "y = tan(x)"], view: { cx: 0, cy: 0, s: 60 } },
  { id: "line", rows: ["y = 2x + 1", "y = x^2 - 2"] },
  { id: "circle", rows: ["x^2 + y^2 = 9", "(x - 2)^2 / 4 + y^2 = 1"] },
  { id: "ineq", rows: ["y > x^2 - 4", "y < 2 - x"] },
  { id: "polar", rows: ["r = 3 sin(4θ)", "r = 1 + cos(θ)"] },
  { id: "param", rows: ["(16 sin(t)^3, 13cos(t) - 5cos(2t) - 2cos(3t) - cos(4t))"], view: { cx: 0, cy: 0, s: 18 } },
  { id: "functions", rows: ["f(x) = x^3 - 3x", "y = f(x - 1) + 2", "f(2)"] },
];

const b64e = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64d = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0)));

const KEYS: { label: string; ins: string; wide?: boolean }[] = [
  { label: "x", ins: "x" },
  { label: "y", ins: "y" },
  { label: "a²", ins: "^2" },
  { label: "aᵇ", ins: "^" },
  { label: "√", ins: "√(" },
  { label: "π", ins: "π" },
  { label: "θ", ins: "θ" },
  { label: "(", ins: "(" },
  { label: ")", ins: ")" },
  { label: "|a|", ins: "|" },
  { label: "≤", ins: "≤" },
  { label: "≥", ins: "≥" },
  { label: "sin", ins: "sin(", wide: true },
  { label: "cos", ins: "cos(", wide: true },
  { label: "tan", ins: "tan(", wide: true },
  { label: "ln", ins: "ln(", wide: true },
  { label: "log", ins: "log(", wide: true },
  { label: "eˣ", ins: "e^" },
];

function rgbVar(name: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export default function GraphingCalculator({ t, c }: ToolProps) {
  const [s, set, reset, changed] = useStoredSettings("graphing-calculator", { deg: false, grid: true, minor: true, numbers: true, pois: true, labels: true, width: 2.5, piX: false, keypad: true });
  const [rows, setRows] = useState<Row[]>(() => [mkRow("y = x^2 - 3", 0), mkRow("y = 2sin(x)", 1), mkRow("", 2)]);
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const [sel, setSel] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [playing, setPlaying] = useState<Set<number>>(new Set());
  const [size, setSize] = useState({ w: 800, h: 560 });
  const [trace, setTrace] = useState<{ X: number; Y: number; x: number; y: number; color: string; kind?: Poi["type"] } | null>(null);
  const [pinned, setPinned] = useState<Poi | null>(null);
  const [example, setExample] = useState("");
  const [shared, setShared] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [theme, setTheme] = useState(0);

  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const hits = useRef<Hits>(new Map());
  const poisRef = useRef<Poi[]>([]);
  const inputs = useRef(new Map<number, HTMLInputElement>());
  const lastInput = useRef<number | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  // ---- load: link hash, then this device
  useEffect(() => {
    let d: Data | null = null;
    try {
      const h = new URLSearchParams(location.hash.slice(1)).get("g");
      if (h) d = JSON.parse(b64d(h));
    } catch {
      /* bad link */
    }
    if (!d) {
      try {
        const raw = localStorage.getItem(DKEY);
        if (raw) d = JSON.parse(raw);
      } catch {
        /* storage blocked */
      }
    }
    if (d && Array.isArray(d.rows) && d.rows.length) {
      setRows(d.rows.map((r, i) => ({ ...mkRow("", i), ...r, id: ++uid })));
      if (d.view && Number.isFinite(d.view.s) && d.view.s > 0) setView(d.view);
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(DKEY, JSON.stringify({ rows: rows.map(({ id: _id, ...r }) => r), view }));
      } catch {
        /* ignore */
      }
    }, 300);
    return () => clearTimeout(id);
  }, [rows, view, loaded]);

  // keep one empty row at the end, like a notebook
  useEffect(() => {
    if (!rows.length || rows[rows.length - 1].text.trim()) setRows((r) => [...r, mkRow("", r.length)]);
  }, [rows]);

  // theme changes repaint (colors come from CSS variables)
  useEffect(() => {
    const mo = new MutationObserver(() => setTheme((n) => n + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    return () => mo.disconnect();
  }, []);

  const { kinds } = useMemo(() => analyze(rows.map((r) => r.text), s.deg), [rows, s.deg]);

  const items: Item[] = useMemo(
    () =>
      rows
        .map((r, i) => ({ r, k: kinds[i] }))
        .filter(({ r, k }) => !r.hidden && ["fx", "fy", "polar", "param", "point", "implicit"].includes(k.kind) || (k.kind === "fndef" && !!k.f && !r.hidden))
        .map(({ r, k }) => ({ id: r.id, kind: k, color: r.color, style: r.style, tmin: r.tmin, tmax: r.tmax, selected: r.id === sel })),
    [rows, kinds, sel],
  );

  // ---- size
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(200, Math.round(e.contentRect.width)), h: Math.max(200, Math.round(e.contentRect.height)) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---- paint
  const paint = useCallback(
    (cv: HTMLCanvasElement, w: number, h: number, dpr: number, forExport = false) => {
      const ctx = cv.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const pois = s.pois && !forExport ? findPois(items, view, w, h) : [];
      poisRef.current = pois;
      hits.current = draw(ctx, w, h, view, items, { grid: s.grid, minor: s.minor, numbers: s.numbers, width: s.width, labels: s.labels, piX: s.piX, deg: s.deg, text: rgbVar("--fx-text-primary", "51 51 51"), muted: rgbVar("--fx-text-tertiary", "107 107 107"), bg: `rgb(${rgbVar("--fx-surface-card", "255 255 255")})` }, pois);
    },
    [items, view, s],
  );
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const raf = requestAnimationFrame(() => {
      cv.width = Math.round(size.w * dpr);
      cv.height = Math.round(size.h * dpr);
      paint(cv, size.w, size.h, dpr);
    });
    return () => cancelAnimationFrame(raf);
  }, [paint, size, theme]);

  // ---- slider play
  useEffect(() => {
    if (!playing.size) return;
    let last = performance.now();
    let raf = 0;
    const dir = new Map<number, number>();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setRows((rs) =>
        rs.map((r) => {
          if (!playing.has(r.id)) return r;
          const m = /^\s*([^=]+?)\s*=\s*(-?\d*\.?\d+)\s*$/.exec(r.text);
          if (!m) return r;
          const d = dir.get(r.id) ?? 1;
          let v = Number(m[2]) + d * ((r.max - r.min) / 5) * dt;
          if (v >= r.max) {
            v = r.max;
            dir.set(r.id, -1);
          } else if (v <= r.min) {
            v = r.min;
            dir.set(r.id, 1);
          } else dir.set(r.id, d);
          // keep sub-step precision while playing so slow sliders still move
          return { ...r, text: `${m[1]} = ${roundTo(v, Math.min(r.step, (r.max - r.min) / 1000))}` };
        }),
      );
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // ---- row edits
  const upd = (id: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const focusRow = (id: number | undefined, end = true) => {
    if (id === undefined) return;
    requestAnimationFrame(() => {
      const el = inputs.current.get(id);
      if (!el) return;
      el.focus();
      if (end) el.setSelectionRange(el.value.length, el.value.length);
    });
  };
  const insertAfter = (id: number, text = "") => {
    const r = mkRow(text, rows.length);
    setRows((rs) => {
      const i = rs.findIndex((x) => x.id === id);
      return [...rs.slice(0, i + 1), r, ...rs.slice(i + 1)];
    });
    focusRow(r.id);
    return r;
  };
  const remove = (id: number) => {
    const i = rows.findIndex((r) => r.id === id);
    setRows((rs) => rs.filter((r) => r.id !== id));
    setPlaying((p) => {
      const n = new Set(p);
      n.delete(id);
      return n;
    });
    focusRow(rows[Math.max(0, i - 1)]?.id);
  };
  const addSliders = (afterId: number, names: string[]) => {
    const existing = new Set(rows.map((r) => r.text.split("=")[0].trim()));
    const add = names.filter((n) => !existing.has(n)).map((n, i) => mkRow(`${n} = 1`, rows.length + i));
    setRows((rs) => {
      const i = rs.findIndex((x) => x.id === afterId);
      return [...rs.slice(0, i + 1), ...add, ...rs.slice(i + 1)];
    });
  };
  const loadExample = (id: string) => {
    const ex = EXAMPLES.find((e) => e.id === id);
    if (!ex) return;
    setExample("");
    setRows(ex.rows.map((tx, i) => mkRow(tx, i, ex.extra?.[i])));
    setView(ex.view ?? DEFAULT_VIEW);
    setPlaying(new Set());
    setPinned(null);
  };
  const keypad = (ins: string) => {
    const id = lastInput.current ?? rows[rows.length - 1]?.id;
    const el = id !== undefined ? inputs.current.get(id) : undefined;
    if (!el || id === undefined) return;
    const a = el.selectionStart ?? el.value.length,
      b = el.selectionEnd ?? a;
    const text = el.value.slice(0, a) + ins + el.value.slice(b);
    upd(id, { text });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + ins.length, a + ins.length);
    });
  };

  // ---- view changes
  const zoomAt = (f: number, X?: number, Y?: number) =>
    setView((v) => {
      const { w, h } = size;
      const px = X ?? w / 2,
        py = Y ?? h / 2;
      const m = toMath(v, w, h);
      const mx = m.x(px),
        my = m.y(py);
      const ns = Math.min(1e7, Math.max(1e-5, v.s * f));
      // keep the point under the cursor fixed
      return { s: ns, cx: mx - (px - w / 2) / ns, cy: my + (py - h / 2) / ns };
    });

  // pointer: drag to pan, pinch to zoom, hover to trace
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ moved: boolean; pinch?: number } | null>(null);
  const local = (e: React.PointerEvent | PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const doTrace = (X: number, Y: number) => {
    const v = viewRef.current;
    const m = toMath(v, size.w, size.h);
    const P = toPx(v, size.w, size.h);
    // points of interest win when close
    const poi = poisRef.current.find((p) => Math.hypot(P.X(p.x) - X, P.Y(p.y) - Y) < 10);
    if (poi) return setTrace({ X: P.X(poi.x), Y: P.Y(poi.y), x: poi.x, y: poi.y, color: poi.color, kind: poi.type });
    const n = nearest(hits.current, X, Y, 14, sel ?? undefined);
    if (!n) return setTrace(null);
    const it = items.find((i) => i.id === n.id);
    if (!it) return setTrace(null);
    const k = it.kind;
    if (k.kind === "fx" || (k.kind === "fndef" && k.f)) {
      const x = m.x(X);
      const y = (k as { f: (x: number) => number }).f(x);
      if (Number.isFinite(y)) return setTrace({ X, Y: P.Y(y), x, y, color: it.color });
    }
    if (k.kind === "point") return setTrace({ X: n.X, Y: n.Y, x: k.x, y: k.y, color: it.color });
    setTrace({ X: n.X, Y: n.Y, x: m.x(n.X), y: m.y(n.Y), color: it.color });
  };
  const onDown = (e: React.PointerEvent) => {
    canvas.current?.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, local(e));
    drag.current = { moved: false };
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      drag.current.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const p = local(e);
    const prev = ptrs.current.get(e.pointerId);
    if (!prev || !drag.current) {
      if (e.pointerType === "mouse") doTrace(p.x, p.y);
      return;
    }
    ptrs.current.set(e.pointerId, p);
    if (ptrs.current.size === 2 && drag.current.pinch) {
      const [a, b] = [...ptrs.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt(d / drag.current.pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
      drag.current.pinch = d;
      drag.current.moved = true;
      return;
    }
    const dx = p.x - prev.x,
      dy = p.y - prev.y;
    if (!drag.current.moved && Math.hypot(dx, dy) < 3) return;
    drag.current.moved = true;
    setTrace(null);
    setView((v) => ({ ...v, cx: v.cx - dx / v.s, cy: v.cy + dy / v.s }));
  };
  const onUp = (e: React.PointerEvent) => {
    const p = local(e);
    const wasDrag = drag.current?.moved;
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size === 0) drag.current = null;
    if (!wasDrag) {
      // tap: pin a point of interest, or trace (touch has no hover)
      const P = toPx(viewRef.current, size.w, size.h);
      const poi = poisRef.current.find((q) => Math.hypot(P.X(q.x) - p.x, P.Y(q.y) - p.y) < (e.pointerType === "mouse" ? 10 : 18));
      setPinned(poi ?? null);
      const n = nearest(hits.current, p.x, p.y, e.pointerType === "mouse" ? 14 : 24);
      if (n) setSel(n.id);
      if (e.pointerType !== "mouse") doTrace(p.x, p.y);
    }
  };
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    cv.addEventListener("wheel", wheel, { passive: false });
    return () => cv.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);
  const onKey = (e: React.KeyboardEvent) => {
    const step = 40 / view.s;
    const k = e.key;
    if (k === "ArrowLeft") setView((v) => ({ ...v, cx: v.cx - step }));
    else if (k === "ArrowRight") setView((v) => ({ ...v, cx: v.cx + step }));
    else if (k === "ArrowUp") setView((v) => ({ ...v, cy: v.cy + step }));
    else if (k === "ArrowDown") setView((v) => ({ ...v, cy: v.cy - step }));
    else if (k === "+" || k === "=") zoomAt(1.25);
    else if (k === "-" || k === "_") zoomAt(0.8);
    else if (k === "0") setView(DEFAULT_VIEW);
    else return;
    e.preventDefault();
  };

  // ---- export / share
  const savePng = () => {
    const cv = document.createElement("canvas");
    const dpr = 2;
    cv.width = size.w * dpr;
    cv.height = size.h * dpr;
    paint(cv, size.w, size.h, dpr, true);
    cv.toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = "graph.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, "image/png");
  };
  const share = async () => {
    const d: Data = { rows: rows.filter((r) => r.text.trim()).map(({ id: _id, ...r }) => r as Row), view };
    const h = `g=${b64e(JSON.stringify(d))}`;
    history.replaceState(null, "", `#${h}`);
    await copyText(`${location.origin}${location.pathname}#${h}`);
    setShared(true);
    setTimeout(() => setShared(false), 1800);
  };

  // ---- table of values
  const tableRow = rows.find((r, i) => r.table && !r.hidden && (kinds[i]?.kind === "fx" || (kinds[i]?.kind === "fndef" && (kinds[i] as { f?: unknown }).f)));
  const [tStart, setTStart] = useState("-5");
  const [tStep, setTStep] = useState("1");
  const table = useMemo(() => {
    if (!tableRow) return null;
    const k = kinds[rows.indexOf(tableRow)] as { f: (x: number) => number };
    const a = Number(tStart),
      st = Number(tStep);
    if (!Number.isFinite(a) || !Number.isFinite(st) || st === 0) return [];
    return Array.from({ length: 11 }, (_, i) => {
      const x = Math.round((a + i * st) * 1e10) / 1e10;
      return { x, y: k.f(x) };
    });
  }, [tableRow, kinds, rows, tStart, tStep]);

  const errText = (k: Extract<Kind, { kind: "error" }>) => {
    const key = `err_${k.code}`;
    return fmt(t[key] ?? t.err_syntax, { v: k.arg });
  };

  const b = bounds(view, size.w, size.h);
  const traceLabel = trace ? `(${fmtNum(trace.x, 5)}, ${fmtNum(trace.y, 5)})` : "";
  const poiName = (p?: Poi["type"]) => (p ? t[`poi_${p}`] : "");

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(19rem,24rem)_minmax(0,1fr)] lg:items-start">
      {/* graph */}
      <div className="min-w-0 space-y-3 lg:order-2 lg:sticky lg:top-20">
        <div ref={box} dir="ltr" className="relative h-[58vh] min-h-[20rem] overflow-hidden rounded-xl border border-border lg:h-[min(78vh,46rem)]">
          <canvas
            ref={canvas}
            role="img"
            aria-label={fmt(t.graphLabel, { x0: fmtNum(b.x0, 3), x1: fmtNum(b.x1, 3), y0: fmtNum(b.y0, 3), y1: fmtNum(b.y1, 3) })}
            tabIndex={0}
            className="block size-full touch-none cursor-crosshair focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-primary"
            style={{ width: size.w, height: size.h }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onPointerLeave={(e) => e.pointerType === "mouse" && !drag.current && setTrace(null)}
            onDoubleClick={(e) => {
              const p = local(e as unknown as React.PointerEvent);
              zoomAt(2, p.x, p.y);
            }}
            onKeyDown={onKey}
          />
          {(trace || pinned) &&
            [pinned ? { X: toPx(view, size.w, size.h).X(pinned.x), Y: toPx(view, size.w, size.h).Y(pinned.y), x: pinned.x, y: pinned.y, color: pinned.color, kind: pinned.type } : null, trace]
              .filter(Boolean)
              .map((p, i) => {
                const q = p!;
                const left = q.X > size.w - 170;
                const up = q.Y > 40;
                return (
                  <div key={i} className="pointer-events-none absolute" style={{ left: q.X, top: q.Y }}>
                    <span className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow" style={{ background: q.color }} />
                    <span
                      className={cn("absolute whitespace-nowrap rounded-md bg-surface-elevated px-2 py-1 font-mono text-xs text-text-primary shadow-md ring-1 ring-border", left ? "right-2" : "left-2", up ? "bottom-2" : "top-2")}
                    >
                      {q.kind && <span className="me-1.5 font-sans text-text-tertiary">{poiName(q.kind)}</span>}
                      {`(${fmtNum(q.x, 5)}, ${fmtNum(q.y, 5)})`}
                    </span>
                  </div>
                );
              })}
          <div className="absolute end-2 top-2 flex flex-col gap-1 rounded-lg bg-surface-card/90 p-1 shadow-sm ring-1 ring-border backdrop-blur">
            <IconButton label={t.zoomIn} size="sm" onClick={() => zoomAt(1.5)}>
              <ZoomIn />
            </IconButton>
            <IconButton label={t.zoomOut} size="sm" onClick={() => zoomAt(1 / 1.5)}>
              <ZoomOut />
            </IconButton>
            <IconButton label={t.resetView} size="sm" onClick={() => setView(DEFAULT_VIEW)}>
              <RotateCcw />
            </IconButton>
          </div>
          <span className="sr-only" aria-live="polite">
            {trace ? `${poiName(trace.kind)} ${traceLabel}` : ""}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-tertiary">
          <span>{t.hint}</span>
          <span className="flex items-center gap-1">
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={savePng}>
              <Download size={14} aria-hidden="true" />
              {t.savePng}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={share}>
              <Link size={14} aria-hidden="true" />
              {shared ? t.linkCopied : t.share}
            </Button>
          </span>
        </div>

        {tableRow && table && (
          <section aria-label={t.table} className="rounded-xl border border-border">
            <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-section px-3 py-2 text-sm">
              <span className="size-2.5 rounded-full" style={{ background: tableRow.color }} aria-hidden="true" />
              <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-text-primary">
                {tableRow.text}
              </span>
              <label className="flex items-center gap-1 text-xs text-text-secondary">
                {t.tableStart}
                <input dir="ltr" value={tStart} onChange={(e) => setTStart(e.target.value)} inputMode="decimal" className="w-16 rounded-md border border-border bg-surface-card px-2 py-1 font-mono text-text-primary" />
              </label>
              <label className="flex items-center gap-1 text-xs text-text-secondary">
                {t.tableStep}
                <input dir="ltr" value={tStep} onChange={(e) => setTStep(e.target.value)} inputMode="decimal" className="w-14 rounded-md border border-border bg-surface-card px-2 py-1 font-mono text-text-primary" />
              </label>
              <CopyButton text={["x,y", ...table.map((r) => `${r.x},${Number.isFinite(r.y) ? r.y : ""}`)].join("\n")} c={c} variant="ghost" />
              <IconButton label={t.closeTable} size="sm" onClick={() => upd(tableRow.id, { table: false })}>
                <Close />
              </IconButton>
            </div>
            <table dir="ltr" className="w-full font-mono text-sm">
              <thead>
                <tr className="text-text-tertiary">
                  <th className="px-3 py-1.5 text-start font-medium">x</th>
                  <th className="px-3 py-1.5 text-start font-medium">y</th>
                </tr>
              </thead>
              <tbody>
                {table.map((r) => (
                  <tr key={r.x} className="border-t border-border/60">
                    <td className="px-3 py-1 tabular-nums">{fmtNum(r.x, 6)}</td>
                    <td className="px-3 py-1 tabular-nums">{fmtNum(r.y, 6)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>

      {/* expressions + settings */}
      <div className="min-w-0 space-y-4 lg:order-1">
        <section aria-label={t.expressions} className="overflow-hidden rounded-xl border border-border">
          <div className="flex items-center gap-2 border-b border-border bg-surface-section px-2 py-1.5">
            <IconButton label={t.addRow} size="sm" onClick={() => insertAfter(rows[rows.length - 1]?.id ?? 0)}>
              <Plus />
            </IconButton>
            <div className="min-w-0 flex-1">
              <Select size="sm" aria-label={t.examples} placeholder={t.examples} value={example} onChange={loadExample} options={EXAMPLES.map((e) => ({ value: e.id, label: t[`ex_${e.id}`] ?? e.id }))} />
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => (setRows([mkRow("", 0)]), setPlaying(new Set()), setPinned(null))}>
              {t.clearAll}
            </Button>
          </div>

          {s.keypad && (
            <div dir="ltr" className="flex flex-wrap gap-1 border-b border-border bg-surface-section/60 p-1.5" role="toolbar" aria-label={t.keypad}>
              {KEYS.map((k) => (
                <button
                  key={k.label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => keypad(k.ins)}
                  className={cn("h-8 rounded-md bg-surface-card px-2 font-mono text-sm text-text-primary ring-1 ring-border transition hover:bg-surface-elevated active:scale-95 touch:h-10", k.wide ? "min-w-10" : "min-w-8")}
                >
                  {k.label}
                </button>
              ))}
            </div>
          )}

          <ol>
            {rows.map((r, i) => {
              const k = kinds[i] ?? { kind: "empty" };
              const isSel = sel === r.id;
              const drawable = ["fx", "fy", "polar", "param", "point", "implicit"].includes(k.kind) || (k.kind === "fndef" && !!k.f);
              const isOpen = open === r.id;
              return (
                <li key={r.id} className={cn("group relative flex border-b border-border last:border-b-0", isSel && "bg-brand-primary/[0.04]")}>
                  <div className="flex w-10 shrink-0 flex-col items-center gap-1 border-e border-border bg-surface-section pt-2.5 text-[10px] text-text-tertiary">
                    <span aria-hidden="true">{i + 1}</span>
                    {drawable && (
                      <button
                        type="button"
                        aria-pressed={!r.hidden}
                        aria-label={r.hidden ? t.show : t.hide}
                        title={r.hidden ? t.show : t.hide}
                        onClick={() => upd(r.id, { hidden: !r.hidden })}
                        className="grid size-6 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-brand-primary"
                      >
                        <span className={cn("size-4 rounded-full border-2 transition", r.hidden && "bg-transparent!")} style={{ borderColor: r.color, background: r.color }} />
                      </button>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 py-1.5 ps-2 pe-1">
                    <div className="flex items-center gap-1">
                      <input
                        ref={(el) => {
                          if (el) inputs.current.set(r.id, el);
                          else inputs.current.delete(r.id);
                        }}
                        dir={r.text ? "ltr" : undefined}
                        value={r.text}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoComplete="off"
                        aria-label={fmt(t.rowLabel, { n: i + 1 })}
                        aria-invalid={k.kind === "error"}
                        placeholder={i === rows.length - 1 ? t.placeholder : ""}
                        onFocus={() => {
                          setSel(r.id);
                          lastInput.current = r.id;
                        }}
                        onChange={(e) => upd(r.id, { text: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const next = rows[i + 1];
                            if (next && !next.text) focusRow(next.id);
                            else insertAfter(r.id);
                          } else if (e.key === "Backspace" && !r.text && rows.length > 1) {
                            e.preventDefault();
                            remove(r.id);
                          } else if (e.key === "ArrowDown" && rows[i + 1]) {
                            e.preventDefault();
                            focusRow(rows[i + 1].id);
                          } else if (e.key === "ArrowUp" && rows[i - 1]) {
                            e.preventDefault();
                            focusRow(rows[i - 1].id);
                          }
                        }}
                        className="min-w-0 flex-1 bg-transparent py-1.5 font-mono text-[15px] text-text-primary placeholder:text-text-tertiary focus:outline-none"
                      />
                      {r.text && (
                        <span className="flex shrink-0 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                          {drawable && (
                            <IconButton label={t.options} size="sm" active={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
                              <MoreHorizontal />
                            </IconButton>
                          )}
                          <IconButton label={t.remove} size="sm" onClick={() => remove(r.id)}>
                            <Close />
                          </IconButton>
                        </span>
                      )}
                    </div>

                    {(k.kind === "value" || k.kind === "const") && (
                      <div dir="ltr" className="pb-1 text-end font-mono text-sm text-text-secondary">
                        = {fmtNum(k.value, 10)}
                        <CopyButton text={fmtNum(k.value, 12)} c={c} variant="ghost" className="ms-1" />
                      </div>
                    )}

                    {k.kind === "error" && (
                      <div className="pb-1 text-xs text-amber-700 dark:text-amber-400" role="status">
                        {errText(k)}
                        {k.missing && k.missing.length > 0 && (
                          <span className="mt-1 flex flex-wrap gap-1">
                            {k.missing.map((n) => (
                              <Button key={n} type="button" size="sm" variant="secondary" className="h-7 gap-1 px-2" onClick={() => addSliders(r.id, [n])}>
                                <Plus size={12} aria-hidden="true" />
                                {fmt(t.addSlider, { v: n })}
                              </Button>
                            ))}
                          </span>
                        )}
                      </div>
                    )}

                    {k.kind === "slider" && (
                      <div dir="ltr" className="flex items-center gap-2 pb-1">
                        <IconButton
                          label={playing.has(r.id) ? t.pause : t.play}
                          size="sm"
                          onClick={() =>
                            setPlaying((p) => {
                              const n = new Set(p);
                              if (n.has(r.id)) n.delete(r.id);
                              else n.add(r.id);
                              return n;
                            })
                          }
                        >
                          {playing.has(r.id) ? <Pause /> : <Play />}
                        </IconButton>
                        <input dir="ltr" aria-label={t.sliderMin} value={r.min} onChange={(e) => Number.isFinite(Number(e.target.value)) && upd(r.id, { min: Number(e.target.value) })} inputMode="decimal" className="w-12 rounded border border-border bg-surface-card px-1 py-0.5 text-center font-mono text-xs" />
                        <div dir="ltr" className="min-w-0 flex-1">
                          <Slider
                            value={Math.min(r.max, Math.max(r.min, k.value))}
                            min={r.min}
                            max={r.max}
                            step={r.step}
                            thumbLabel={k.name}
                            showValue={false}
                            onChange={(v) => upd(r.id, { text: `${k.name} = ${roundTo(v, r.step)}` })}
                          />
                        </div>
                        <input dir="ltr" aria-label={t.sliderMax} value={r.max} onChange={(e) => Number.isFinite(Number(e.target.value)) && upd(r.id, { max: Number(e.target.value) })} inputMode="decimal" className="w-12 rounded border border-border bg-surface-card px-1 py-0.5 text-center font-mono text-xs" />
                      </div>
                    )}

                    {isOpen && drawable && (
                      <div className="space-y-2 rounded-lg bg-surface-section p-2 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t.color}>
                          {COLORS.map((col) => (
                            <button
                              key={col}
                              type="button"
                              role="radio"
                              aria-checked={r.color === col}
                              aria-label={col}
                              onClick={() => upd(r.id, { color: col })}
                              className={cn("size-6 rounded-full ring-offset-2 ring-offset-surface-section focus-visible:outline-2 focus-visible:outline-brand-primary", r.color === col && "ring-2 ring-text-primary")}
                              style={{ background: col }}
                            />
                          ))}
                        </div>
                        {k.kind !== "point" && <Segmented value={r.style} onChange={(v) => upd(r.id, { style: v })} label={t.lineStyle} options={[{ value: "solid", label: t.solid }, { value: "dash", label: t.dashed }, { value: "dot", label: t.dotted }]} />}
                        {(k.kind === "polar" || k.kind === "param") && (
                          <div dir="ltr" className="flex items-center gap-1.5 font-mono">
                            <input aria-label={t.rangeFrom} defaultValue={fmtNum(r.tmin, 6)} onBlur={(e) => upd(r.id, { tmin: evalNum(e.target.value) ?? r.tmin })} className="w-20 rounded border border-border bg-surface-card px-1.5 py-1" />
                            <span>≤ {k.kind === "polar" ? "θ" : "t"} ≤</span>
                            <input aria-label={t.rangeTo} defaultValue={fmtNum(r.tmax, 6)} onBlur={(e) => upd(r.id, { tmax: evalNum(e.target.value) ?? r.tmax })} className="w-20 rounded border border-border bg-surface-card px-1.5 py-1" />
                          </div>
                        )}
                        {(k.kind === "fx" || k.kind === "fndef") && (
                          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows((rs) => rs.map((x) => ({ ...x, table: x.id === r.id ? !r.table : false })))}>
                            <Table size={14} aria-hidden="true" />
                            {r.table ? t.hideTable : t.showTable}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
          <Group title={t.mathGroup}>
            <div className="space-y-1.5">
              <div className="text-sm text-text-primary">{t.angle}</div>
              <Segmented value={s.deg ? "deg" : "rad"} onChange={(v) => set({ deg: v === "deg" })} label={t.angle} options={[{ value: "rad", label: t.radians }, { value: "deg", label: t.degrees }]} />
            </div>
            <Toggle label={t.pois} hint={t.poisHint} v={s.pois} set={(v) => set({ pois: v })} />
          </Group>
          <Group title={t.gridGroup}>
            <Toggle label={t.grid} v={s.grid} set={(v) => set({ grid: v })} />
            <Toggle label={t.minor} v={s.minor} set={(v) => set({ minor: v })} />
            <Toggle label={t.numbers} v={s.numbers} set={(v) => set({ numbers: v })} />
            <Toggle label={t.piX} hint={t.piXHint} v={s.piX} set={(v) => set({ piX: v })} />
            <Toggle label={t.labels} v={s.labels} set={(v) => set({ labels: v })} />
            <Slider label={t.width} value={s.width} onChange={(v) => set({ width: v })} min={1} max={6} step={0.5} showValue formatValue={(v) => `${v}px`} thumbLabel={t.width} />
          </Group>
          <Group title={t.inputGroup}>
            <Toggle label={t.keypadToggle} v={s.keypad} set={(v) => set({ keypad: v })} />
          </Group>
        </SettingsPanel>
      </div>
    </div>
  );
}

function roundTo(v: number, step: number) {
  const dec = Math.max(0, Math.min(10, -Math.floor(Math.log10(step) + 1e-9)));
  return String(Number(v.toFixed(dec)));
}
/** Evaluate a small constant like "2π" or "4pi" for range boxes. */
function evalNum(s: string): number | null {
  const k = analyze([s], false).kinds[0];
  return k.kind === "value" && Number.isFinite(k.value) ? k.value : null;
}
