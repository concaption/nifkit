"use client";
// The editing canvas: renders the current slide scaled to the zoom, and handles selection, move, resize,
// rotate, line end points, marquee selection, drawing new objects and snapping guides.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { bounds, line as mkLine, shape as mkShape, textBox, para, unionBox, type Box, type Deck, type Geom, type LineObj, type Obj, type Slide } from "./model";
import { SlideView, type Editing, type Hints } from "./SlideView";
import { moveObj, setBox, updSlide } from "./ops";
import { lineEnds } from "./geometry";
import type { History } from "./state";

export type Tool = "select" | "text" | Geom | "line" | "arrow";

type Pt = { x: number; y: number };
type Drag =
  | { kind: "move"; start: Pt; base: Obj[]; ids: string[]; moved: boolean }
  | { kind: "resize"; start: Pt; base: Obj[]; ids: string[]; handle: string; box: Box & { rot: number } }
  | { kind: "rotate"; base: Obj; c: Pt }
  | { kind: "lineEnd"; base: LineObj; end: "p1" | "p2"; fixed: Pt }
  | { kind: "marquee"; start: Pt; cur: Pt; add: string[] }
  | { kind: "create"; start: Pt; cur: Pt; tool: Tool };

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
const HX: Record<string, number> = { nw: -1, n: 0, ne: 1, e: 1, se: 1, s: 0, sw: -1, w: -1 };
const HY: Record<string, number> = { nw: -1, n: -1, ne: -1, e: 0, se: 1, s: 1, sw: 1, w: 0 };
const CURSORS = ["ns-resize", "nesw-resize", "ew-resize", "nwse-resize"];

function handleCursor(h: string, rot: number) {
  const base = Math.atan2(HY[h], HX[h]) * (180 / Math.PI) + 90 + rot; // 0 = north
  const idx = Math.round((((base % 180) + 180) % 180) / 45) % 4;
  return CURSORS[idx];
}

const rad = (d: number) => (d * Math.PI) / 180;
function rotPt(p: Pt, a: number): Pt {
  const c = Math.cos(rad(a)),
    s = Math.sin(rad(a));
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** Line end points in slide coordinates. */
export function lineWorld(o: LineObj) {
  const e = lineEnds(o);
  const c = { x: o.x + o.w / 2, y: o.y + o.h / 2 };
  const a = rotPt({ x: e.x1 - o.w / 2, y: e.y1 - o.h / 2 }, o.rot);
  const b = rotPt({ x: e.x2 - o.w / 2, y: e.y2 - o.h / 2 }, o.rot);
  return { p1: { x: c.x + a.x, y: c.y + a.y }, p2: { x: c.x + b.x, y: c.y + b.y } };
}

function lineFrom(base: LineObj, p1: Pt, p2: Pt): LineObj {
  return { ...base, rot: 0, x: Math.min(p1.x, p2.x), y: Math.min(p1.y, p2.y), w: Math.abs(p2.x - p1.x), h: Math.abs(p2.y - p1.y), flipH: p2.x < p1.x || undefined, flipV: p2.y < p1.y || undefined };
}

type Snap = { xs: number[]; ys: number[] };
function snapLines(slide: Slide, deck: Deck, skip: Set<string>): Snap {
  const xs = [0, deck.w / 2, deck.w],
    ys = [0, deck.h / 2, deck.h];
  for (const o of slide.objs) {
    if (skip.has(o.id)) continue;
    const b = bounds(o);
    xs.push(b.x, b.x + b.w / 2, b.x + b.w);
    ys.push(b.y, b.y + b.h / 2, b.y + b.h);
  }
  return { xs, ys };
}
function nearest(vals: number[], cands: number[], thr: number) {
  let best: { d: number; at: number } | null = null;
  for (const v of vals)
    for (const c of cands) {
      const d = c - v;
      if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: c };
    }
  return best;
}

type Props = {
  deck: Deck;
  slideIdx: number;
  h: History;
  sel: string[];
  setSel: (ids: string[]) => void;
  edit: Editing;
  startEdit: (id: string, cell?: [number, number], selectAll?: boolean) => void;
  stopEdit: () => void;
  tool: Tool;
  setTool: (t: Tool) => void;
  zoom: number | "fit";
  onZoom: (z: number) => void;
  hints: Hints;
  snap: boolean;
  onCursor: (p: Pt | null) => void;
  onActivate?: () => void;
  emptyHint?: ReactNode;
  textDefaults: { font: string; color: string };
};

export function Stage({ deck, slideIdx, h, sel, setSel, edit, startEdit, stopEdit, tool, setTool, zoom, onZoom, hints, snap, onCursor, onActivate, textDefaults }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.5);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const dragRef = useRef<Drag | null>(null);
  const slide = deck.slides[slideIdx];
  const z = zoom === "fit" ? fit : zoom;
  const PAD = 28;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth - PAD * 2,
        hh = el.clientHeight - PAD * 2;
      setFit(Math.max(0.05, Math.min(w / deck.w, hh / deck.h)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [deck.w, deck.h]);
  useEffect(() => onZoom(z), [z, onZoom]);

  const toSlide = useCallback(
    (e: { clientX: number; clientY: number }): Pt => {
      const r = paper.current!.getBoundingClientRect();
      return { x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z };
    },
    [z],
  );

  const setD = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };

  // ---- pointer move / up (window listeners while dragging) ----
  useEffect(() => {
    if (!drag) return;
    const thr = 6 / z;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const p = toSlide(e);
      const noSnap = !snap || e.altKey;
      if (d.kind === "move") {
        let dx = p.x - d.start.x,
          dy = p.y - d.start.y;
        if (!d.moved && Math.hypot(dx, dy) * z < 3) return;
        if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
        const ub = unionBox(d.base.map(bounds))!;
        const g: { x?: number; y?: number } = {};
        if (!noSnap) {
          const sl = snapLines(slide, deck, new Set(d.ids));
          const nb = { x: ub.x + dx, y: ub.y + dy };
          const sx = nearest([nb.x, nb.x + ub.w / 2, nb.x + ub.w], sl.xs, thr);
          const sy = nearest([nb.y, nb.y + ub.h / 2, nb.y + ub.h], sl.ys, thr);
          if (sx) {
            dx += sx.d;
            g.x = sx.at;
          }
          if (sy) {
            dy += sy.d;
            g.y = sy.at;
          }
        }
        setGuides(g);
        const map = new Map(d.base.map((o) => [o.id, moveObj(o, dx, dy)]));
        h.live((dk) => updSlide(dk, slideIdx, (s) => ({ ...s, objs: s.objs.map((o) => map.get(o.id) ?? o) })));
        if (!d.moved) setD({ ...d, moved: true });
      } else if (d.kind === "resize") {
        const b = d.box;
        const sx = HX[d.handle],
          sy = HY[d.handle];
        const c0 = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        const al = rotPt({ x: (-sx * b.w) / 2, y: (-sy * b.h) / 2 }, b.rot);
        const A = { x: c0.x + al.x, y: c0.y + al.y };
        const loc = rotPt({ x: p.x - A.x, y: p.y - A.y }, -b.rot);
        const min = 4;
        let w = sx ? Math.max(min, sx * loc.x) : b.w;
        let hh = sy ? Math.max(min, sy * loc.y) : b.h;
        const keep = (e.shiftKey || (d.base.length === 1 && d.base[0].kind === "image")) && sx && sy;
        if (keep) {
          const k = Math.max(w / b.w, hh / b.h);
          w = b.w * k;
          hh = b.h * k;
        }
        const g: { x?: number; y?: number } = {};
        if (!noSnap && !keep && !b.rot) {
          const sl = snapLines(slide, deck, new Set(d.ids));
          if (sx) {
            const edge = sx > 0 ? A.x + w : A.x - w;
            const s = nearest([edge], sl.xs, thr);
            if (s) {
              w += sx * s.d;
              g.x = s.at;
            }
          }
          if (sy) {
            const edge = sy > 0 ? A.y + hh : A.y - hh;
            const s = nearest([edge], sl.ys, thr);
            if (s) {
              hh += sy * s.d;
              g.y = s.at;
            }
          }
        }
        setGuides(g);
        const off = rotPt({ x: sx ? (sx * w) / 2 : 0, y: sy ? (sy * hh) / 2 : 0 }, b.rot);
        const ncx = A.x + off.x - (sx ? 0 : 0),
          ncy = A.y + off.y;
        // when one axis is fixed, the anchor sits on the centre line of that axis
        const nb = { x: ncx - w / 2, y: ncy - hh / 2, w, h: hh };
        const kx = w / b.w,
          ky = hh / b.h;
        const map = new Map<string, Obj>();
        if (d.base.length === 1) map.set(d.base[0].id, setBox(d.base[0], nb));
        else
          for (const o of d.base) map.set(o.id, setBox(o, { x: nb.x + (o.x - b.x) * kx, y: nb.y + (o.y - b.y) * ky, w: o.w * kx, h: o.h * ky }));
        h.live((dk) => updSlide(dk, slideIdx, (s) => ({ ...s, objs: s.objs.map((o) => map.get(o.id) ?? o) })));
      } else if (d.kind === "rotate") {
        let a = (Math.atan2(p.y - d.c.y, p.x - d.c.x) * 180) / Math.PI + 90;
        if (e.shiftKey) a = Math.round(a / 15) * 15;
        else {
          const r = Math.round(a / 90) * 90;
          if (Math.abs(a - r) < 3) a = r;
        }
        a = ((a % 360) + 360) % 360;
        const id = d.base.id;
        h.live((dk) => updSlide(dk, slideIdx, (s) => ({ ...s, objs: s.objs.map((o) => (o.id === id ? { ...o, rot: Math.round(a * 10) / 10 } : o)) })));
      } else if (d.kind === "lineEnd") {
        let q = p;
        if (e.shiftKey) {
          const ang = Math.round(Math.atan2(p.y - d.fixed.y, p.x - d.fixed.x) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(p.x - d.fixed.x, p.y - d.fixed.y);
          q = { x: d.fixed.x + Math.cos(ang) * len, y: d.fixed.y + Math.sin(ang) * len };
        } else if (!noSnap) {
          const sl = snapLines(slide, deck, new Set([d.base.id]));
          const sx = nearest([q.x], sl.xs, thr),
            sy = nearest([q.y], sl.ys, thr);
          q = { x: q.x + (sx?.d ?? 0), y: q.y + (sy?.d ?? 0) };
          setGuides({ x: sx?.at, y: sy?.at });
        }
        const n = d.end === "p2" ? lineFrom(d.base, d.fixed, q) : lineFrom(d.base, q, d.fixed);
        h.live((dk) => updSlide(dk, slideIdx, (s) => ({ ...s, objs: s.objs.map((o) => (o.id === n.id ? n : o)) })));
      } else if (d.kind === "marquee" || d.kind === "create") {
        let cur = p;
        if (d.kind === "create" && e.shiftKey) {
          if (d.tool === "line" || d.tool === "arrow") {
            const ang = Math.round(Math.atan2(p.y - d.start.y, p.x - d.start.x) / (Math.PI / 4)) * (Math.PI / 4);
            const len = Math.hypot(p.x - d.start.x, p.y - d.start.y);
            cur = { x: d.start.x + Math.cos(ang) * len, y: d.start.y + Math.sin(ang) * len };
          } else {
            const s = Math.max(Math.abs(p.x - d.start.x), Math.abs(p.y - d.start.y));
            cur = { x: d.start.x + Math.sign(p.x - d.start.x || 1) * s, y: d.start.y + Math.sign(p.y - d.start.y || 1) * s };
          }
        }
        setD({ ...d, cur });
      }
    };
    const onUp = () => {
      const d = dragRef.current;
      setD(null);
      setGuides({});
      if (!d) return;
      if (d.kind === "marquee") {
        const r = { x: Math.min(d.start.x, d.cur.x), y: Math.min(d.start.y, d.cur.y), w: Math.abs(d.cur.x - d.start.x), h: Math.abs(d.cur.y - d.start.y) };
        if (r.w * z < 3 && r.h * z < 3) return;
        const hit = slide.objs.filter((o) => {
          const b = bounds(o);
          return b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
        });
        setSel([...new Set([...d.add, ...hit.map((o) => o.id)])]);
      } else if (d.kind === "create") create(d);
      else h.commit();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.kind, z, slide, snap]);

  const create = (d: Extract<Drag, { kind: "create" }>) => {
    const th = deck.theme;
    const tiny = Math.abs(d.cur.x - d.start.x) * z < 5 && Math.abs(d.cur.y - d.start.y) * z < 5;
    let o: Obj;
    if (d.tool === "line" || d.tool === "arrow") {
      const p2 = tiny ? { x: d.start.x + 180, y: d.start.y } : d.cur;
      o = lineFrom(mkLine(0, 0, 0, 0, th, d.tool === "arrow"), d.start, p2);
    } else {
      let r = { x: Math.min(d.start.x, d.cur.x), y: Math.min(d.start.y, d.cur.y), w: Math.abs(d.cur.x - d.start.x), h: Math.abs(d.cur.y - d.start.y) };
      if (d.tool === "text") {
        if (tiny) r = { x: d.start.x, y: d.start.y - 18, w: 320, h: 40 };
        o = textBox(r.x, r.y, Math.max(40, r.w), Math.max(30, r.h), [para("", { size: 20, color: textDefaults.color, font: textDefaults.font })], {}, { autofit: true });
      } else {
        if (tiny) r = { x: d.start.x - 80, y: d.start.y - 60, w: 160, h: 120 };
        o = mkShape(d.tool as Geom, r.x, r.y, r.w, r.h, th);
      }
    }
    h.set((dk) => updSlide(dk, slideIdx, (s) => ({ ...s, objs: [...s.objs, o] })));
    setSel([o.id]);
    setTool("select");
    if (d.tool === "text") setTimeout(() => startEdit(o.id), 0);
  };

  // ---- pointer down ----
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    onActivate?.();
    const target = e.target as Element;
    const p = toSlide(e);
    const hd = target.closest("[data-handle]")?.getAttribute("data-handle");
    if (hd) {
      e.preventDefault();
      const ids = sel;
      const base = slide.objs.filter((o) => ids.includes(o.id));
      if (!base.length) return;
      if (hd === "rot") {
        const o = base[0];
        setD({ kind: "rotate", base: o, c: { x: o.x + o.w / 2, y: o.y + o.h / 2 } });
      } else if (hd === "p1" || hd === "p2") {
        const o = base[0] as LineObj;
        const w = lineWorld(o);
        setD({ kind: "lineEnd", base: o, end: hd, fixed: hd === "p1" ? w.p2 : w.p1 });
      } else {
        const box = base.length === 1 ? { x: base[0].x, y: base[0].y, w: base[0].w, h: base[0].h, rot: base[0].rot } : { ...unionBox(base.map(bounds))!, rot: 0 };
        setD({ kind: "resize", start: p, base, ids, handle: hd, box });
      }
      return;
    }
    if (tool !== "select") {
      e.preventDefault();
      if (edit) stopEdit();
      setD({ kind: "create", start: p, cur: p, tool });
      return;
    }
    const oel = target.closest("[data-oid]");
    const id = oel && paper.current?.contains(oel) ? oel.getAttribute("data-oid") : null;
    if (edit && id === edit.id) return; // clicks inside the object being edited
    if (edit) stopEdit();
    if (id) {
      e.preventDefault();
      let ids = sel;
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        ids = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
        setSel(ids);
        if (!ids.includes(id)) return;
      } else if (!sel.includes(id)) {
        ids = [id];
        setSel(ids);
      }
      const base = slide.objs.filter((o) => ids.includes(o.id));
      setD({ kind: "move", start: p, base, ids, moved: false });
      return;
    }
    if (e.pointerType === "touch") {
      setSel([]);
      return;
    }
    e.preventDefault();
    const add = e.shiftKey ? sel : [];
    if (!e.shiftKey) setSel([]);
    setD({ kind: "marquee", start: p, cur: p, add });
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const target = e.target as Element;
    const oel = target.closest("[data-oid]");
    const id = oel?.getAttribute("data-oid");
    if (!id) return;
    const o = slide.objs.find((x) => x.id === id);
    if (!o) return;
    if (o.kind === "table") {
      const td = target.closest("[data-cell]");
      const rc = (td?.getAttribute("data-cell") ?? "0,0").split(",").map(Number) as [number, number];
      setSel([id]);
      startEdit(id, rc);
    } else if (o.kind === "shape") {
      setSel([id]);
      startEdit(id, undefined, false);
    }
  };

  // ---- overlay ----
  const selObjs = slide ? slide.objs.filter((o) => sel.includes(o.id)) : [];
  const handleSize = 9;
  const showHandles = !edit && !drag;
  const overlay: ReactNode[] = [];
  const outline = (o: Obj, key: string, withHandles: boolean, rotHandle: boolean) => {
    const cx = (o.x + o.w / 2) * z,
      cy = (o.y + o.h / 2) * z;
    const w = o.w * z,
      hh = o.h * z;
    overlay.push(
      <g key={key} transform={`translate(${cx} ${cy}) rotate(${o.rot})`}>
        <rect x={-w / 2} y={-hh / 2} width={Math.max(1, w)} height={Math.max(1, hh)} fill="none" className="stroke-brand-primary" strokeWidth={1.25} strokeDasharray={edit ? "4 3" : undefined} />
        {withHandles && rotHandle ? (
          <>
            <line x1={0} y1={-hh / 2} x2={0} y2={-hh / 2 - 20} className="stroke-brand-primary" strokeWidth={1.25} />
            <circle data-handle="rot" cx={0} cy={-hh / 2 - 22} r={6} className="fill-surface-card stroke-brand-primary" strokeWidth={1.5} style={{ pointerEvents: "all", cursor: "grab", touchAction: "none" }} />
          </>
        ) : null}
        {withHandles
          ? HANDLES.filter((hd) => !((w < 24 && (hd === "n" || hd === "s")) || (hh < 24 && (hd === "e" || hd === "w")))).map((hd) => (
              <rect
                key={hd}
                data-handle={hd}
                x={(HX[hd] * w) / 2 - handleSize / 2}
                y={(HY[hd] * hh) / 2 - handleSize / 2}
                width={handleSize}
                height={handleSize}
                rx={2}
                className="fill-surface-card stroke-brand-primary"
                strokeWidth={1.5}
                style={{ pointerEvents: "all", cursor: handleCursor(hd, o.rot), touchAction: "none" }}
              />
            ))
          : null}
      </g>,
    );
  };
  if (slide && selObjs.length === 1 && selObjs[0].kind === "line") {
    const o = selObjs[0];
    const w = lineWorld(o);
    overlay.push(<line key="ln" x1={w.p1.x * z} y1={w.p1.y * z} x2={w.p2.x * z} y2={w.p2.y * z} className="stroke-brand-primary" strokeWidth={1} strokeDasharray="4 3" />);
    if (showHandles)
      (["p1", "p2"] as const).forEach((k) =>
        overlay.push(<circle key={k} data-handle={k} cx={w[k].x * z} cy={w[k].y * z} r={6} className="fill-surface-card stroke-brand-primary" strokeWidth={1.5} style={{ pointerEvents: "all", cursor: "crosshair", touchAction: "none" }} />),
      );
  } else if (selObjs.length === 1) outline(selObjs[0], "one", showHandles, true);
  else if (selObjs.length > 1) {
    selObjs.forEach((o) => outline(o, o.id, false, false));
    const ub = unionBox(selObjs.map(bounds))!;
    outline({ ...selObjs[0], ...ub, rot: 0 } as Obj, "union", showHandles, false);
  }
  if (drag?.kind === "marquee" || drag?.kind === "create") {
    const a = drag.start,
      b = drag.cur;
    if (drag.kind === "create" && (drag.tool === "line" || drag.tool === "arrow")) overlay.push(<line key="cr" x1={a.x * z} y1={a.y * z} x2={b.x * z} y2={b.y * z} className="stroke-brand-primary" strokeWidth={1.5} />);
    else
      overlay.push(
        <rect key="mq" x={Math.min(a.x, b.x) * z} y={Math.min(a.y, b.y) * z} width={Math.abs(b.x - a.x) * z} height={Math.abs(b.y - a.y) * z} className={drag.kind === "marquee" ? "fill-brand-primary/10 stroke-brand-primary" : "fill-none stroke-brand-primary"} strokeWidth={1} strokeDasharray={drag.kind === "create" ? "4 3" : undefined} />,
      );
  }
  if (guides.x != null) overlay.push(<line key="gx" x1={guides.x * z} x2={guides.x * z} y1={-2000} y2={4000} stroke="#ec4899" strokeWidth={1} />);
  if (guides.y != null) overlay.push(<line key="gy" y1={guides.y * z} y2={guides.y * z} x1={-2000} x2={4000} stroke="#ec4899" strokeWidth={1} />);

  if (!slide) return <div ref={scroller} className="min-h-0 flex-1" />;
  const W = deck.w * z,
    H = deck.h * z;
  return (
    <div
      ref={scroller}
      className="sle-stage relative min-h-0 min-w-0 flex-1 overflow-auto bg-surface-section"
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onPointerMove={(e) => (paper.current ? onCursor(toSlide(e)) : null)}
      onPointerLeave={() => onCursor(null)}
      style={{ cursor: tool !== "select" ? "crosshair" : undefined }}
    >
      <div style={{ width: Math.max(W + PAD * 2, 1), height: H + PAD * 2, position: "relative", margin: "0 auto" }}>
        <div ref={paper} className="shadow-card" style={{ position: "absolute", left: PAD, top: PAD, width: W, height: H }}>
          <div style={{ width: deck.w, height: deck.h, transform: `scale(${z})`, transformOrigin: "0 0" }}>
            <SlideView slide={slide} deck={deck} interactive hints={hints} edit={edit} clip={false} />
          </div>
          <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }} aria-hidden="true">
            {overlay}
          </svg>
          {slide.hidden ? <div className="pointer-events-none absolute inset-0 bg-surface-page/40" /> : null}
        </div>
      </div>
    </div>
  );
}
