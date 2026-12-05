"use client";
// Graphing: y = f(x), parametric and polar curves with pan/zoom, trace, key points, sliders and export.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, EyeOff, Plus, RotateCcw, Trash2, ZoomIn, ZoomOut } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Check, download, fmt } from "../kit";
import { useCalc } from "./ctx";
import { explain } from "./errors";
import { fmtNum } from "./format";
import { floatMath, type M } from "./math";
import type { F1 } from "./numeric";
import { bounds, draw, keyPoints, PALETTE, readTheme, sampleFx, sampleParam, toData, toPx, toSvg, type Curve, type FnKind, type KeyPoint, type PlotFn, type View } from "./plot";
import { loadPart, savePart, uid } from "./store";

/* eslint-disable @typescript-eslint/no-explicit-any */

type Param = { value: number; min: number; max: number };
type GraphState = { fns: PlotFn[]; params: Record<string, Param>; view: View; showPoints: boolean };
const DEFAULT_VIEW: View = { cx: 0, cy: 0, ppu: 40 };
const DEFAULT: GraphState = {
  fns: [
    { id: "f1", kind: "fx", expr: "sin(x) * a", expr2: "", color: PALETTE[0], visible: true, tMin: 0, tMax: 6.2832 },
    { id: "f2", kind: "fx", expr: "x^2 / 4 - 1", expr2: "", color: PALETTE[1], visible: true, tMin: 0, tMax: 6.2832 },
  ],
  params: { a: { value: 2, min: -5, max: 5 } },
  view: DEFAULT_VIEW,
  showPoints: true,
};

const RESERVED = new Set(["x", "t", "theta", "e", "pi", "i", "phi", "Infinity", "NaN", "tau"]);
const norm = (s: string) => s.replace(/θ/g, "theta").replace(/π/g, "pi");

type Compiled = { fn: PlotFn; f?: F1; fx?: F1; fy?: F1; error?: string };

function compileFns(m: M, fns: PlotFn[], params: Record<string, Param>, t: Record<string, string>): { list: Compiled[]; free: string[] } {
  const mm = m as any;
  const free: string[] = [];
  const scope = new Map<string, unknown>();
  for (const [k, p] of Object.entries(params)) scope.set(k, p.value);
  const findFree = (node: any) =>
    node.traverse((n: any, _p: any, parent: any) => {
      if (!n.isSymbolNode) return;
      if (parent?.isFunctionNode && parent.fn === n) return;
      if (RESERVED.has(n.name) || n.name in mm || free.includes(n.name)) return;
      free.push(n.name);
    });
  const mk = (src: string, v: string): F1 => {
    const node = mm.parse(norm(src));
    findFree(node);
    const code = node.compile();
    const sc = new Map(scope);
    return (x: number) => {
      sc.set(v, x);
      if (v === "theta") sc.set("t", x);
      try {
        const r = code.evaluate(sc);
        return typeof r === "number" ? r : r && typeof r.re === "number" && Math.abs(r.im) < 1e-10 ? r.re : NaN;
      } catch {
        return NaN;
      }
    };
  };
  const list = fns.map((fn): Compiled => {
    if (!fn.expr.trim()) return { fn };
    try {
      if (fn.kind === "fx") return { fn, f: mk(fn.expr, "x") };
      if (fn.kind === "polar") return { fn, f: mk(fn.expr, "theta") };
      return { fn, fx: mk(fn.expr, "t"), fy: mk(fn.expr2 || "0", "t") };
    } catch (e) {
      return { fn, error: explain(e, t) };
    }
  });
  return { list, free };
}

export function GraphPanel() {
  const { t } = useCalc();
  const [m, setM] = useState<M | null>(null);
  const [st, setSt] = useState<GraphState>(DEFAULT);
  const [loaded, setLoaded] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 600, h: 400 });
  const [themeTick, setThemeTick] = useState(0);
  const [trace, setTrace] = useState<{ x: number; y: number; color: string; label: string } | null>(null);
  const [pts, setPts] = useState<KeyPoint[]>([]);

  useEffect(() => {
    floatMath("rad").then(setM);
    const saved = loadPart<GraphState>("graph", DEFAULT);
    if (Array.isArray(saved.fns)) setSt(saved);
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const id = setTimeout(() => savePart("graph", st), 400);
    return () => clearTimeout(id);
  }, [st, loaded]);

  // Size and theme.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: Math.max(100, el.clientWidth), h: Math.max(200, el.clientHeight) }));
    ro.observe(el);
    const mo = new MutationObserver(() => setThemeTick((x) => x + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-palette", "data-theme", "style"] });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  const compiled = useMemo(() => (m ? compileFns(m, st.fns, st.params, t) : { list: [], free: [] }), [m, st.fns, st.params, t]);

  // New free symbols become sliders.
  useEffect(() => {
    const missing = compiled.free.filter((k) => !st.params[k]);
    if (missing.length) setSt((s) => ({ ...s, params: { ...s.params, ...Object.fromEntries(missing.map((k) => [k, { value: 1, min: -10, max: 10 }])) } }));
  }, [compiled.free, st.params]);

  const curves = useMemo((): Curve[] => {
    const { w, h } = size;
    const b = bounds(st.view, w, h);
    const span = Math.max(b.xmax - b.xmin, b.ymax - b.ymin);
    return compiled.list
      .filter((c) => c.fn.visible && !c.error)
      .map((c) => {
        if (c.fn.kind === "fx" && c.f) return { id: c.fn.id, color: c.fn.color, segs: sampleFx(c.f, b.xmin, b.xmax, b.ymin, b.ymax, Math.min(4000, w * 2)) };
        if (c.fn.kind === "polar" && c.f) {
          const r = c.f;
          return { id: c.fn.id, color: c.fn.color, segs: sampleParam((th) => r(th) * Math.cos(th), (th) => r(th) * Math.sin(th), c.fn.tMin, c.fn.tMax, 3000, span) };
        }
        if (c.fx && c.fy) return { id: c.fn.id, color: c.fn.color, segs: sampleParam(c.fx, c.fy, c.fn.tMin, c.fn.tMax, 3000, span) };
        return { id: c.fn.id, color: c.fn.color, segs: [] };
      });
  }, [compiled, st.view, size]);

  // Key points are heavier: compute shortly after the view settles.
  useEffect(() => {
    if (!st.showPoints) {
      setPts([]);
      return;
    }
    const id = setTimeout(() => {
      const b = bounds(st.view, size.w, size.h);
      const fx = compiled.list.filter((c) => c.fn.visible && c.fn.kind === "fx" && c.f).map((c) => ({ f: c.f!, color: c.fn.color }));
      setPts(keyPoints(fx.slice(0, 6), b.xmin, b.xmax).filter((p) => p.y >= b.ymin && p.y <= b.ymax));
    }, 150);
    return () => clearTimeout(id);
  }, [compiled, st.view, size, st.showPoints]);

  // Draw.
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(ctx, size.w, size.h, st.view, curves, readTheme(cv), pts, trace);
  }, [curves, pts, trace, size, st.view, themeTick]);

  const setView = useCallback((f: (v: View) => View) => setSt((s) => ({ ...s, view: f(s.view) })), []);
  const zoomAt = useCallback(
    (factor: number, px?: number, py?: number) =>
      setView((v) => {
        const ppu = Math.min(1e7, Math.max(1e-4, v.ppu * factor));
        if (px === undefined || py === undefined) return { ...v, ppu };
        const [dx, dy] = toData(v, size.w, size.h, px, py);
        // Keep the point under the cursor fixed.
        return { ppu, cx: dx - (px - size.w / 2) / ppu, cy: dy + (py - size.h / 2) / ppu };
      }),
    [setView, size],
  );

  // Wheel needs a non-passive listener to prevent page scroll.
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    return () => cv.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; dist?: number; start?: { x: number; y: number } }>({ moved: false });

  const traceAt = (px: number, py: number) => {
    const v = st.view;
    const [x] = toData(v, size.w, size.h, px, py);
    // Snap to a key point nearby.
    for (const p of pts) {
      const [qx, qy] = toPx(v, size.w, size.h, p.x, p.y);
      if (Math.hypot(qx - px, qy - py) < 10) {
        setTrace({ x: p.x, y: p.y, color: p.color, label: `${t["pt_" + p.kind]} (${fmtNum(p.x, 6)}, ${fmtNum(p.y, 6)})` });
        return;
      }
    }
    let best: { x: number; y: number; color: string; d: number } | null = null;
    for (const c of compiled.list) {
      if (!c.fn.visible || c.error) continue;
      if (c.fn.kind === "fx" && c.f) {
        const y = c.f(x);
        if (!isFinite(y)) continue;
        const d = Math.abs(toPx(v, size.w, size.h, x, y)[1] - py);
        if (!best || d < best.d) best = { x, y, color: c.fn.color, d };
      } else {
        const curve = curves.find((k) => k.id === c.fn.id);
        for (const s of curve?.segs ?? [])
          for (const [qx, qy] of s) {
            const [a, b] = toPx(v, size.w, size.h, qx, qy);
            const d = Math.hypot(a - px, b - py);
            if (!best || d < best.d) best = { x: qx, y: qy, color: c.fn.color, d };
          }
      }
    }
    if (best && best.d < 60) setTrace({ x: best.x, y: best.y, color: best.color, label: `(${fmtNum(best.x, 6)}, ${fmtNum(best.y, 6)})` });
    else setTrace(null);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    pointers.current.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
    gesture.current = { moved: false, start: { x: e.clientX - r.left, y: e.clientY - r.top } };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current.dist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top };
    const prev = pointers.current.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === "mouse") traceAt(p.x, p.y);
      return;
    }
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const g = gesture.current;
      if (g.dist) zoomAt(dist / g.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
      g.dist = dist;
      g.moved = true;
      return;
    }
    const s = gesture.current.start;
    if (!gesture.current.moved && s && Math.hypot(p.x - s.x, p.y - s.y) < 4) return;
    gesture.current.moved = true;
    setTrace(null);
    setView((v) => ({ ...v, cx: v.cx - (p.x - prev.x) / v.ppu, cy: v.cy + (p.y - prev.y) / v.ppu }));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const was = pointers.current.get(e.pointerId);
    pointers.current.delete(e.pointerId);
    if (!gesture.current.moved && was && pointers.current.size === 0) traceAt(e.clientX - r.left, e.clientY - r.top);
    if (pointers.current.size < 2) gesture.current.dist = undefined;
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step = 40 / st.view.ppu;
    const k = e.key;
    if (k === "ArrowLeft") setView((v) => ({ ...v, cx: v.cx - step }));
    else if (k === "ArrowRight") setView((v) => ({ ...v, cx: v.cx + step }));
    else if (k === "ArrowUp") setView((v) => ({ ...v, cy: v.cy + step }));
    else if (k === "ArrowDown") setView((v) => ({ ...v, cy: v.cy - step }));
    else if (k === "+" || k === "=") zoomAt(1.25);
    else if (k === "-" || k === "_") zoomAt(0.8);
    else if (k === "0") setView(() => DEFAULT_VIEW);
    else return;
    e.preventDefault();
  };

  const exportPng = () => {
    const scale = 2;
    const cv = document.createElement("canvas");
    cv.width = size.w * scale;
    cv.height = size.h * scale;
    const ctx = cv.getContext("2d");
    if (!ctx || !canvas.current) return;
    ctx.scale(scale, scale);
    draw(ctx, size.w, size.h, st.view, curves, readTheme(canvas.current), pts, null);
    cv.toBlob((b) => b && download(b, "graph.png", "image/png"), "image/png");
  };
  const exportSvg = () => {
    if (!canvas.current) return;
    download(toSvg(size.w, size.h, st.view, curves, readTheme(canvas.current), pts), "graph.svg", "image/svg+xml");
  };

  const upd = (id: string, patch: Partial<PlotFn>) => setSt((s) => ({ ...s, fns: s.fns.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));
  const add = (kind: FnKind) =>
    setSt((s) => ({
      ...s,
      fns: [
        ...s.fns,
        {
          id: uid(),
          kind,
          expr: kind === "fx" ? "" : kind === "polar" ? "2 * sin(3 theta)" : "cos(3t)",
          expr2: kind === "param" ? "sin(2t)" : "",
          color: PALETTE[s.fns.length % PALETTE.length],
          visible: true,
          tMin: 0,
          tMax: 6.2832,
        },
      ],
    }));
  const usedParams = Object.keys(st.params).filter((k) => compiled.free.includes(k));
  const kinds = [
    { value: "fx", label: t.kindFx },
    { value: "param", label: t.kindParam },
    { value: "polar", label: t.kindPolar },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="flex max-h-[45%] min-h-0 shrink-0 flex-col overflow-y-auto border-b border-border lg:max-h-none lg:w-80 lg:border-b-0 lg:border-e">
        <ul className="divide-y divide-border/70">
          {st.fns.map((fn, i) => {
            const c = compiled.list[i];
            return (
              <li key={fn.id} className="space-y-1.5 p-2.5">
                <div className="flex items-center gap-1.5">
                  <input type="color" value={fn.color} onChange={(e) => upd(fn.id, { color: e.target.value })} aria-label={t.curveColor} className="color-input h-7 w-7 shrink-0" />
                  <Select size="sm" value={fn.kind} onChange={(v) => upd(fn.id, { kind: v as FnKind })} options={kinds} label={t.curveKind} containerClassName="min-w-0 flex-1" />
                  <IconButton label={fn.visible ? t.hideCurve : t.showCurve} size="sm" onClick={() => upd(fn.id, { visible: !fn.visible })}>
                    {fn.visible ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
                  </IconButton>
                  <IconButton label={t.removeCurve} size="sm" variant="danger" onClick={() => setSt((s) => ({ ...s, fns: s.fns.filter((f) => f.id !== fn.id) }))}>
                    <Trash2 size={15} aria-hidden="true" />
                  </IconButton>
                </div>
                <FnInput prefix={fn.kind === "fx" ? "y =" : fn.kind === "polar" ? "r(θ) =" : "x(t) ="} value={fn.expr} onChange={(v) => upd(fn.id, { expr: v })} label={t.curveExpr} />
                {fn.kind === "param" && <FnInput prefix="y(t) =" value={fn.expr2} onChange={(v) => upd(fn.id, { expr2: v })} label={t.curveExpr2} />}
                {fn.kind !== "fx" && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumberField value={fn.tMin} onChange={(v) => upd(fn.id, { tMin: v ?? 0 })} label={fn.kind === "polar" ? "θ min" : "t min"} step={0.1} />
                    <NumberField value={fn.tMax} onChange={(v) => upd(fn.id, { tMax: v ?? 6.2832 })} label={fn.kind === "polar" ? "θ max" : "t max"} step={0.1} />
                  </div>
                )}
                {c?.error && <p className="text-[12px] text-semantic-error">{c.error}</p>}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap gap-1.5 p-2.5">
          <Button size="sm" variant="secondary" onClick={() => add("fx")}>
            <Plus size={14} aria-hidden="true" /> {t.addFx}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => add("param")}>
            <Plus size={14} aria-hidden="true" /> {t.addParam}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => add("polar")}>
            <Plus size={14} aria-hidden="true" /> {t.addPolar}
          </Button>
        </div>
        {usedParams.length > 0 && (
          <div className="space-y-3 border-t border-border p-2.5">
            <p className="text-[12px] font-semibold text-text-secondary">{t.sliders}</p>
            {usedParams.map((k) => {
              const p = st.params[k];
              const setP = (patch: Partial<Param>) => setSt((s) => ({ ...s, params: { ...s.params, [k]: { ...s.params[k], ...patch } } }));
              return (
                <div key={k} className="space-y-1">
                  <Slider label={<span className="font-mono">{k}</span>} value={p.value} min={p.min} max={p.max} step={(p.max - p.min) / 200 || 0.01} onChange={(v) => setP({ value: v })} showValue formatValue={(v) => fmtNum(v, 4)} thumbLabel={k} />
                  <div className="grid grid-cols-2 gap-1.5">
                    <NumberField value={p.min} onChange={(v) => setP({ min: v ?? -10 })} label={fmt(t.sliderMin, { name: k })} />
                    <NumberField value={p.max} onChange={(v) => setP({ max: v ?? 10 })} label={fmt(t.sliderMax, { name: k })} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-auto p-2.5 text-[11px] text-text-tertiary">{t.graphHint}</p>
      </div>
      <div className="relative flex min-h-[300px] min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-1 border-b border-border px-1.5 py-1">
          <IconButton label={t.zoomIn} size="sm" onClick={() => zoomAt(1.25)}>
            <ZoomIn size={16} aria-hidden="true" />
          </IconButton>
          <IconButton label={t.zoomOut} size="sm" onClick={() => zoomAt(0.8)}>
            <ZoomOut size={16} aria-hidden="true" />
          </IconButton>
          <IconButton label={t.resetView} size="sm" onClick={() => setView(() => DEFAULT_VIEW)}>
            <RotateCcw size={16} aria-hidden="true" />
          </IconButton>
          <div className="mx-1">
            <Check label={t.keyPoints} v={st.showPoints} set={(b) => setSt((s) => ({ ...s, showPoints: b }))} />
          </div>
          <div className="ms-auto flex gap-1">
            <Button size="sm" variant="ghost" onClick={exportPng}>
              <Download size={14} aria-hidden="true" /> PNG
            </Button>
            <Button size="sm" variant="ghost" onClick={exportSvg}>
              <Download size={14} aria-hidden="true" /> SVG
            </Button>
          </div>
        </div>
        <div ref={wrap} className="relative min-h-0 flex-1" dir="ltr">
          <canvas
            ref={canvas}
            tabIndex={0}
            role="img"
            aria-label={t.graphCanvas}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={(e) => e.pointerType === "mouse" && !pointers.current.size && setTrace(null)}
            onKeyDown={onKey}
            style={{ width: size.w, height: size.h, touchAction: "none" }}
            className={cn("absolute inset-0 cursor-crosshair focus-visible:outline-none")}
          />
        </div>
        {st.showPoints && pts.length > 0 && (
          <details className="border-t border-border text-[12px]">
            <summary className="cursor-pointer px-3 py-1.5 text-text-secondary">{fmt(t.keyPointsCount, { n: pts.length })}</summary>
            <ul className="max-h-32 overflow-y-auto px-3 pb-2 font-mono" dir="ltr">
              {pts.map((p, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />
                  <span className="text-text-tertiary">{t["pt_" + p.kind]}</span>
                  <span>
                    ({fmtNum(p.x, 8)}, {fmtNum(p.y, 8)})
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}

function FnInput({ prefix, value, onChange, label }: { prefix: string; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2 focus-within:border-brand-primary focus-within:shadow-focus" dir="ltr">
      <span className="shrink-0 font-mono text-[12px] text-text-tertiary">{prefix}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} spellCheck={false} autoComplete="off" autoCapitalize="off" className="h-8 min-w-0 flex-1 bg-transparent font-mono text-[13px] text-text-primary outline-none" />
    </label>
  );
}
