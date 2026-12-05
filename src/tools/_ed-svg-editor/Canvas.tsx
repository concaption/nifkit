"use client";
// The drawing surface: the live <svg> document, the selection / node / guide overlay, rulers, grid, the in-place
// text editor, and every pointer interaction (select, move, resize, rotate, marquee, node edit, pen, pencil,
// shapes, text, eyedropper, hand, zoom, wheel and pinch).
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import { ap, boxCorners, inv, mul, insertNode, nearestOnSeg, polygonPoints, rotate, scale, simplify, smoothNode, smoothThrough, transformPath, translate, about, fromNodes, serializePath, num, type Box, type Mat, type Pt, type Sub } from "./geom";
import { attrRestore, attrSnap, computed, docBox, docMatrix, getProp, isContainer, localBox, setProp, setTextLines, textLines, toHex } from "./svgdoc";
import type { Editor } from "./store";
import { cn } from "@/lib/utils";

type Snap = readonly (readonly [string, string])[];
type Guide = { x?: number; y?: number };
type Drag =
  | { kind: "pan"; sx: number; sy: number; vx: number; vy: number }
  | { kind: "move"; start: Pt; els: Element[]; snaps: Map<Element, Snap>; box0: Box | null; moved: boolean; clicked: Element | null; shift: boolean; lines: Lines }
  | { kind: "resize"; h: string; F: Mat; box: Box; els: Element[]; snaps: Map<Element, Snap>; lines: Lines }
  | { kind: "rotate"; c: Pt; a0: number; els: Element[]; snaps: Map<Element, Snap>; angle: number }
  | { kind: "marquee"; start: Pt; cur: Pt; add: boolean; nodes: boolean }
  | { kind: "zoombox"; start: Pt; cur: Pt; sx: number; sy: number }
  | { kind: "create"; tool: string; start: Pt; el: SVGElement; lines: Lines }
  | { kind: "pencil"; el: SVGElement; pts: Pt[] }
  | { kind: "pen"; idx: number; closing: boolean }
  | { kind: "node"; el: Element; subs: Sub[]; M: Mat; start: Pt; orig: Sub[]; what: "node" | "in" | "out"; s: number; k: number; moved: boolean };
type Lines = { xs: number[]; ys: number[] };

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
const CURSORS: Record<string, string> = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };
const clone = (subs: Sub[]): Sub[] => subs.map((s) => ({ closed: s.closed, nodes: s.nodes.map((n) => ({ ...n, in: n.in && { ...n.in }, out: n.out && { ...n.out } })) }));

export function Canvas({ ed, t }: { ed: Editor; t: Record<string, string> }) {
  const vpRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const hover = useRef<Element | null>(null);
  const guides = useRef<Guide[]>([]);
  const pen = useRef<{ el: SVGElement; nodes: Sub["nodes"]; closed: boolean } | null>(null);
  const mouse = useRef<Pt | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const pinch = useRef<{ d: number; c: Pt; z: number; vx: number; vy: number } | null>(null);
  const [space, setSpace] = useState(false);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const HS = coarse ? 12 : 8;

  const root = ed.root;
  const pg = ed.page;
  const { zoom, x: vx, y: vy } = ed.view;
  const toScreen = useCallback((p: Pt): Pt => ({ x: ed.view.x + (p.x - ed.page.x) * ed.view.zoom, y: ed.view.y + (p.y - ed.page.y) * ed.view.zoom }), [ed]);
  const toDoc = (cx: number, cy: number): Pt => {
    const r = vpRef.current!.getBoundingClientRect();
    return { x: ed.page.x + (cx - r.left - ed.view.x) / ed.view.zoom, y: ed.page.y + (cy - r.top - ed.view.y) / ed.view.zoom };
  };
  const local = (cx: number, cy: number): Pt => {
    const r = vpRef.current!.getBoundingClientRect();
    return { x: cx - r.left, y: cy - r.top };
  };

  // Mount the live document.
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (root) {
      if (host.firstChild !== root) host.replaceChildren(root);
    } else host.replaceChildren();
  }, [root]);

  // Track the viewport size and fit on load.
  useLayoutEffect(() => {
    const el = vpRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      ed.vp = { w: r.width, h: r.height };
      if (ed.needsFit && ed.root) ed.fit();
      else tick();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ed]);
  useLayoutEffect(() => {
    if (ed.needsFit && ed.root && ed.vp.w > 10) ed.fit();
  });

  // Finish an open pen path when the tool changes or the document is replaced.
  const finishPen = useCallback(() => {
    const p = pen.current;
    if (!p) return;
    pen.current = null;
    if (p.nodes.length < 2) p.el.remove();
    else {
      ed.sel = [p.el];
      ed.commit();
    }
    tick();
  }, [ed]);
  useEffect(() => {
    if (ed.tool !== "pen") finishPen();
  }, [ed.tool, finishPen]);
  useEffect(() => () => void (pen.current = null), [root]);

  // Space bar = temporary hand; Enter / Escape finish the pen.
  useEffect(() => {
    const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement)?.closest?.("input, textarea, select, [contenteditable=true]");
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (e.code === "Space" && !e.repeat && !drag.current) {
        setSpace(true);
        e.preventDefault();
      }
      if (pen.current && (e.key === "Enter" || e.key === "Escape")) {
        e.preventDefault();
        e.stopPropagation();
        finishPen();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpace(false);
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up);
    };
  }, [finishPen]);

  // Wheel: Ctrl/Cmd zooms at the cursor, otherwise it scrolls.
  useEffect(() => {
    const el = vpRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!ed.root) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) ed.zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025)), local(e.clientX, e.clientY));
      else ed.panBy(e.shiftKey ? -e.deltaY : -e.deltaX, e.shiftKey ? 0 : -e.deltaY);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed]);

  // ----- snapping -----
  const lines = (exclude: Element[]): Lines => {
    const xs = [pg.x, pg.x + pg.w / 2, pg.x + pg.w],
      ys = [pg.y, pg.y + pg.h / 2, pg.y + pg.h];
    if (!root || !ed.opts.snapObjects) return { xs: ed.opts.snapObjects ? xs : [], ys: ed.opts.snapObjects ? ys : [] };
    const set = new Set<Element>([...ed.kids(root), ...ed.kids(ed.scopeEl)]);
    let n = 0;
    for (const el of set) {
      if (exclude.some((x) => x === el || x.contains(el) || el.contains(x)) || ed.isHidden(el)) continue;
      if (++n > 400) break;
      const b = docBox(el, root);
      if (!b) continue;
      xs.push(b.x, b.x + b.w / 2, b.x + b.w);
      ys.push(b.y, b.y + b.h / 2, b.y + b.h);
    }
    return { xs, ys };
  };
  const thr = 6 / zoom;
  const best = (cands: number[], targets: number[]) => {
    let d = Infinity,
      at = 0;
    for (const c of cands)
      for (const tg of targets) {
        const dd = tg - c;
        if (Math.abs(dd) < Math.abs(d)) (d = dd), (at = tg);
      }
    return Math.abs(d) <= thr ? { d, at } : null;
  };
  const grid = (v: number) => Math.round(v / ed.opts.gridSize) * ed.opts.gridSize;
  /** Snap a free point (drawing, resizing). */
  const snapPt = (p: Pt, L: Lines, alt = false): Pt => {
    guides.current = [];
    if (alt) return p;
    let { x, y } = p;
    const bx = best([x], L.xs),
      by = best([y], L.ys);
    if (bx) {
      x += bx.d;
      guides.current.push({ x: bx.at });
    } else if (ed.opts.snapGrid) x = grid(x);
    if (by) {
      y += by.d;
      guides.current.push({ y: by.at });
    } else if (ed.opts.snapGrid) y = grid(y);
    return { x, y };
  };

  // ----- helpers -----
  const frameOf = (els: Element[]): { F: Mat; box: Box } | null => {
    if (!root || !els.length) return null;
    if (els.length === 1) {
      const b = localBox(els[0]);
      if (b) return { F: docMatrix(els[0], root), box: b };
    }
    const b = ed.box(els);
    return b ? { F: [1, 0, 0, 1, 0, 0], box: b } : null;
  };
  const snapsOf = (els: Element[]) => new Map(els.map((e) => [e, attrSnap(e)] as const));
  const restore = (m: Map<Element, Snap>) => {
    for (const [e, s] of m) attrRestore(e, s);
  };
  const paintAttrs = (kind: "shape" | "line"): Record<string, string | number> =>
    kind === "line" ? { fill: "none", stroke: ed.defaults.stroke, "stroke-width": ed.defaults.strokeWidth, "stroke-linecap": "round", "stroke-linejoin": "round" } : { fill: ed.defaults.fill };
  const inScope = (p: Pt) => ap(ed.toScope, p);

  function startTextEdit(el: Element) {
    ed.editingText = el;
    el.setAttribute("data-svged-editing", "");
    ed.select([el]);
  }

  // ----- pointer handlers -----
  function onPointerDown(e: React.PointerEvent) {
    if (!root || ed.editingText) return;
    vpRef.current?.focus({ preventScroll: true });
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      // Pinch: cancel what the first finger started.
      cancelDrag();
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), c: local((a.x + b.x) / 2, (a.y + b.y) / 2), z: ed.view.zoom, vx: ed.view.x, vy: ed.view.y };
      return;
    }
    if (e.button === 2) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = toDoc(e.clientX, e.clientY);
    const target = e.target as Element;
    const h = (target.closest?.("[data-h]") as Element | null)?.getAttribute("data-h") ?? null;
    const tool = space || e.button === 1 ? "hand" : ed.tool;
    if (tool === "hand") {
      drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, vx: ed.view.x, vy: ed.view.y };
      tick();
      return;
    }
    if (tool === "zoom") {
      drag.current = { kind: "zoombox", start: p, cur: p, sx: e.clientX, sy: e.clientY };
      return;
    }
    if (tool === "select" || tool === "direct") {
      if (h && (HANDLES as readonly string[]).includes(h) && tool === "select") {
        const fr = frameOf(ed.sel);
        if (fr) drag.current = { kind: "resize", h, F: fr.F, box: fr.box, els: [...ed.sel], snaps: snapsOf(ed.sel), lines: lines(ed.sel) };
        return;
      }
      if (h?.startsWith("rot") && tool === "select") {
        const fr = frameOf(ed.sel);
        if (!fr) return;
        const c = ap(fr.F, { x: fr.box.x + fr.box.w / 2, y: fr.box.y + fr.box.h / 2 });
        drag.current = { kind: "rotate", c, a0: Math.atan2(p.y - c.y, p.x - c.x), els: [...ed.sel], snaps: snapsOf(ed.sel), angle: 0 };
        return;
      }
      if (h && tool === "direct") {
        const [what, s, k] = h.split(":");
        const el = ed.sel[0];
        const subs = el && ed.nodesOf(el);
        if (subs && (what === "node" || what === "in" || what === "out")) {
          const si = +s,
            ki = +k;
          if (what === "node") {
            const has = ed.nodeSel.some((n) => n.s === si && n.k === ki);
            if (e.shiftKey) ed.nodeSel = has ? ed.nodeSel.filter((n) => !(n.s === si && n.k === ki)) : [...ed.nodeSel, { s: si, k: ki }];
            else if (!has) ed.nodeSel = [{ s: si, k: ki }];
            ed.emit();
          }
          const M = docMatrix(el, root);
          drag.current = { kind: "node", el, subs, M, start: ap(inv(M), p), orig: clone(subs), what, s: si, k: ki, moved: false };
          return;
        }
      }
      let picked = ed.pick(target, tool === "direct" || e.ctrlKey || e.metaKey);
      if (picked && tool === "direct" && picked.localName !== "path" && !isContainer(picked)) {
        /* shapes are selectable; nodes appear after converting to a path */
      }
      if (picked) {
        if (e.shiftKey) {
          ed.select(ed.sel.includes(picked) ? ed.sel.filter((x) => x !== picked) : [...ed.sel, picked]);
          if (!ed.sel.includes(picked)) return;
        } else if (!ed.sel.includes(picked)) ed.select([picked]);
        if (e.altKey && tool === "select") {
          ed.duplicate(0);
          picked = ed.sel[0];
        }
        drag.current = { kind: "move", start: p, els: [...ed.sel], snaps: snapsOf(ed.sel), box0: ed.box(), moved: false, clicked: picked, shift: e.shiftKey, lines: lines(ed.sel) };
        return;
      }
      const nodes = tool === "direct" && ed.sel.length === 1 && ed.sel[0].localName === "path";
      if (!e.shiftKey) {
        if (nodes) {
          ed.nodeSel = [];
          ed.emit();
        } else ed.select([]);
      }
      drag.current = { kind: "marquee", start: p, cur: p, add: e.shiftKey, nodes };
      return;
    }
    if (tool === "eyedropper") {
      const src = ed.pick(target, true);
      if (!src) return;
      const fill = getProp(src, "fill") ?? computed(src, "fill");
      const stroke = getProp(src, "stroke") ?? computed(src, "stroke");
      const sw = getProp(src, "stroke-width");
      if (ed.sel.length) {
        for (const el of ed.sel) {
          if (e.shiftKey) setProp(el, "stroke", stroke);
          else {
            setProp(el, "fill", fill);
            if (stroke && stroke !== "none") setProp(el, "stroke", stroke);
            if (sw) setProp(el, "stroke-width", sw);
          }
        }
        ed.commit();
      } else {
        const fh = toHex(fill),
          sh = toHex(stroke);
        if (fh) ed.defaults.fill = fh;
        if (sh) ed.defaults.stroke = sh;
      }
      ed.flash(t.picked);
      return;
    }
    if (tool === "text") {
      e.preventDefault();
      let tEl: Element | null = target;
      while (tEl && tEl.localName !== "text" && tEl !== root) tEl = tEl.parentElement;
      if (tEl && tEl.localName === "text" && !ed.isLocked(tEl)) {
        startTextEdit(tEl);
        return;
      }
      const q = inScope(p);
      const el = ed.make("text", { x: q.x, y: q.y, "font-family": ed.defaults.fontFamily, "font-size": ed.defaults.fontSize, "font-weight": ed.defaults.fontWeight, fill: ed.defaults.fill === "none" ? "#111827" : ed.defaults.fill });
      el.setAttribute("data-svged-new", "");
      startTextEdit(el);
      return;
    }
    if (tool === "pen") {
      const L = lines([]);
      let q = snapPt(p, L, e.altKey);
      const P = pen.current;
      if (P && P.nodes.length >= 2) {
        const f = toScreen(P.nodes[0]),
          s = local(e.clientX, e.clientY);
        if (Math.hypot(f.x - s.x, f.y - s.y) < HS + 2) {
          P.closed = true;
          drag.current = { kind: "pen", idx: 0, closing: true };
          writePen();
          return;
        }
      }
      if (e.shiftKey && P?.nodes.length) {
        const last = P.nodes[P.nodes.length - 1];
        const a = Math.round(Math.atan2(q.y - last.y, q.x - last.x) / (Math.PI / 4)) * (Math.PI / 4);
        const d = Math.hypot(q.x - last.x, q.y - last.y);
        q = { x: last.x + Math.cos(a) * d, y: last.y + Math.sin(a) * d };
      }
      if (!P) {
        const el = ed.make("path", { d: "M0 0", ...paintAttrs("line") });
        pen.current = { el, nodes: [], closed: false };
      }
      pen.current!.nodes.push({ x: q.x, y: q.y, in: null, out: null, smooth: false });
      drag.current = { kind: "pen", idx: pen.current!.nodes.length - 1, closing: false };
      writePen();
      tick();
      return;
    }
    if (tool === "pencil") {
      const el = ed.make("path", { d: "M0 0", ...paintAttrs("line") });
      drag.current = { kind: "pencil", el, pts: [p] };
      return;
    }
    if (tool === "rect" || tool === "ellipse" || tool === "line" || tool === "polygon") {
      const L = lines([]);
      const s = snapPt(p, L, e.altKey);
      const tag = tool === "polygon" ? "polygon" : tool;
      const base = tool === "line" ? paintAttrs("line") : { ...paintAttrs("shape"), ...(tool === "rect" && ed.defaults.radius ? { rx: ed.defaults.radius } : {}) };
      const el = ed.make(tag, base);
      drag.current = { kind: "create", tool, start: s, el, lines: L };
      updateCreate(s, false, false);
      return;
    }
  }

  function writePen() {
    const P = pen.current;
    if (!P) return;
    const d = transformPath(fromNodes([{ nodes: P.nodes, closed: P.closed }]), ed.toScope);
    P.el.setAttribute("d", serializePath(d, { precision: 3 }));
  }

  function updateCreate(p: Pt, shift: boolean, alt: boolean) {
    const d = drag.current;
    if (d?.kind !== "create") return;
    const s = d.start;
    let w = p.x - s.x,
      h = p.y - s.y;
    if (d.tool === "line") {
      let e2 = p;
      if (shift) {
        const a = Math.round(Math.atan2(h, w) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(w, h);
        e2 = { x: s.x + Math.cos(a) * len, y: s.y + Math.sin(a) * len };
      }
      const a = inScope(s),
        b = inScope(e2);
      for (const [k, v] of Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })) d.el.setAttribute(k, num(v, 3));
      return;
    }
    if (d.tool === "polygon") {
      const r = Math.hypot(w, h);
      let ang = (Math.atan2(h, w) * 180) / Math.PI + 90;
      if (shift || !r) ang = Math.round(ang / 15) * 15;
      const pts = polygonPoints(s.x, s.y, r, ed.defaults.sides, ed.defaults.star, ed.defaults.inner, r ? ang : 0).map(inScope);
      d.el.setAttribute("points", pts.map((q) => `${num(q.x, 3)},${num(q.y, 3)}`).join(" "));
      return;
    }
    if (shift) {
      const m = Math.max(Math.abs(w), Math.abs(h));
      w = Math.sign(w || 1) * m;
      h = Math.sign(h || 1) * m;
    }
    let x0 = alt ? s.x - w : s.x,
      y0 = alt ? s.y - h : s.y;
    const x1 = s.x + w,
      y1 = s.y + h;
    const box = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
    x0 = box.x;
    y0 = box.y;
    const c = boxCorners(box).map(inScope);
    const sb = { x: Math.min(...c.map((q) => q.x)), y: Math.min(...c.map((q) => q.y)) };
    const sw = Math.max(...c.map((q) => q.x)) - sb.x,
      sh = Math.max(...c.map((q) => q.y)) - sb.y;
    if (d.tool === "rect") for (const [k, v] of Object.entries({ x: sb.x, y: sb.y, width: sw, height: sh })) d.el.setAttribute(k, num(v, 3));
    else for (const [k, v] of Object.entries({ cx: sb.x + sw / 2, cy: sb.y + sh / 2, rx: sw / 2, ry: sh / 2 })) d.el.setAttribute(k, num(v, 3));
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!root) return;
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const pc = pinch.current;
      const z = Math.max(0.02, Math.min(64, (pc.z * Math.hypot(a.x - b.x, a.y - b.y)) / (pc.d || 1)));
      const c = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      const dx = (pc.c.x - pc.vx) / pc.z,
        dy = (pc.c.y - pc.vy) / pc.z;
      ed.view = { zoom: z, x: c.x - dx * z, y: c.y - dy * z };
      ed.emit();
      return;
    }
    const p = toDoc(e.clientX, e.clientY);
    ed.setCursor(p);
    mouse.current = p;
    const d = drag.current;
    if (!d) {
      if (ed.tool === "select" || ed.tool === "direct") {
        const hv = ed.pick(e.target as Element, ed.tool === "direct" || e.ctrlKey || e.metaKey, false);
        if (hv !== hover.current) {
          hover.current = hv;
          tick();
        }
      } else if (pen.current) tick();
      return;
    }
    switch (d.kind) {
      case "pan":
        ed.view = { ...ed.view, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy };
        ed.emit();
        return;
      case "zoombox":
      case "marquee":
        d.cur = p;
        break;
      case "move": {
        let dx = p.x - d.start.x,
          dy = p.y - d.start.y;
        if (!d.moved && Math.hypot(dx, dy) * zoom < 3) return;
        d.moved = true;
        if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
        guides.current = [];
        if (d.box0 && !e.altKey) {
          const b = d.box0;
          const bx = best([b.x + dx, b.x + b.w / 2 + dx, b.x + b.w + dx], d.lines.xs);
          const by = best([b.y + dy, b.y + b.h / 2 + dy, b.y + b.h + dy], d.lines.ys);
          if (bx && !(e.shiftKey && dx === 0)) {
            dx += bx.d;
            guides.current.push({ x: bx.at });
          } else if (ed.opts.snapGrid && !(e.shiftKey && dx === 0)) dx = grid(b.x + dx) - b.x;
          if (by && !(e.shiftKey && dy === 0)) {
            dy += by.d;
            guides.current.push({ y: by.at });
          } else if (ed.opts.snapGrid && !(e.shiftKey && dy === 0)) dy = grid(b.y + dy) - b.y;
        }
        restore(d.snaps);
        ed.transform(d.els, translate(dx, dy));
        break;
      }
      case "resize": {
        const q = ap(inv(d.F), d.F[1] === 0 && d.F[2] === 0 ? snapPt(p, d.lines, e.altKey && false) : p);
        const b = d.box;
        let x0 = b.x,
          y0 = b.y,
          x1 = b.x + b.w,
          y1 = b.y + b.h;
        const cx = b.x + b.w / 2,
          cy = b.y + b.h / 2;
        if (d.h.includes("w")) x0 = q.x;
        if (d.h.includes("e")) x1 = q.x;
        if (d.h.includes("n")) y0 = q.y;
        if (d.h.includes("s")) y1 = q.y;
        if (e.altKey) {
          if (d.h.includes("w")) x1 = 2 * cx - x0;
          if (d.h.includes("e")) x0 = 2 * cx - x1;
          if (d.h.includes("n")) y1 = 2 * cy - y0;
          if (d.h.includes("s")) y0 = 2 * cy - y1;
        }
        let sx = b.w > 1e-9 ? (x1 - x0) / b.w : 1,
          sy = b.h > 1e-9 ? (y1 - y0) / b.h : 1;
        const corner = d.h.length === 2;
        if (e.shiftKey) {
          if (corner) {
            const m = Math.max(Math.abs(sx), Math.abs(sy));
            sx = Math.sign(sx || 1) * m;
            sy = Math.sign(sy || 1) * m;
          } else if (d.h === "e" || d.h === "w") sy = Math.abs(sx);
          else sx = Math.abs(sy);
        }
        // Anchor: the opposite side (or the centre with Alt).
        const ax = e.altKey ? cx : d.h.includes("w") ? b.x + b.w : d.h.includes("e") ? b.x : cx;
        const ay = e.altKey ? cy : d.h.includes("n") ? b.y + b.h : d.h.includes("s") ? b.y : cy;
        const S = about(scale(sx, sy), { x: ax, y: ay });
        restore(d.snaps);
        ed.transform(d.els, mul(d.F, mul(S, inv(d.F))));
        break;
      }
      case "rotate": {
        let a = ((Math.atan2(p.y - d.c.y, p.x - d.c.x) - d.a0) * 180) / Math.PI;
        if (e.shiftKey) a = Math.round(a / 15) * 15;
        d.angle = a;
        restore(d.snaps);
        ed.transform(d.els, about(rotate(a), d.c));
        break;
      }
      case "create": {
        const q = snapPt(p, d.lines, e.altKey && d.tool !== "rect" && d.tool !== "ellipse");
        updateCreate(q, e.shiftKey, e.altKey);
        break;
      }
      case "pencil": {
        const last = d.pts[d.pts.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) * zoom < 1.5) return;
        d.pts.push(p);
        const q = d.pts.map(inScope);
        d.el.setAttribute("d", "M" + q.map((r) => `${num(r.x, 2)} ${num(r.y, 2)}`).join("L"));
        break;
      }
      case "pen": {
        const P = pen.current;
        if (!P) return;
        const n = P.nodes[d.idx];
        if (Math.hypot(p.x - n.x, p.y - n.y) * zoom < 3) return;
        n.out = { x: p.x, y: p.y };
        n.in = { x: 2 * n.x - p.x, y: 2 * n.y - p.y };
        n.smooth = true;
        writePen();
        break;
      }
      case "node": {
        const q = ap(inv(d.M), p);
        const dx = q.x - d.start.x,
          dy = q.y - d.start.y;
        if (!d.moved && Math.hypot(dx, dy) * zoom < 2) return;
        d.moved = true;
        const subs = clone(d.orig);
        if (d.what === "node") {
          for (const { s, k } of ed.nodeSel) {
            const n = subs[s]?.nodes[k];
            if (!n) continue;
            n.x += dx;
            n.y += dy;
            if (n.in) (n.in.x += dx), (n.in.y += dy);
            if (n.out) (n.out.x += dx), (n.out.y += dy);
          }
        } else {
          const n = subs[d.s].nodes[d.k];
          const hnd = d.what === "in" ? "in" : "out";
          const other = hnd === "in" ? "out" : "in";
          n[hnd] = { x: q.x, y: q.y };
          if (e.altKey) n.smooth = false;
          else if (n.smooth && n[other]) {
            const o = n[other]!;
            const len = Math.hypot(o.x - n.x, o.y - n.y);
            const vx2 = n.x - q.x,
              vy2 = n.y - q.y;
            const l = Math.hypot(vx2, vy2) || 1;
            n[other] = { x: n.x + (vx2 / l) * len, y: n.y + (vy2 / l) * len };
          }
        }
        d.subs = subs;
        ed.writeNodes(d.el, subs);
        break;
      }
    }
    tick();
  }

  function cancelDrag() {
    const d = drag.current;
    drag.current = null;
    guides.current = [];
    if (!d) return;
    if (d.kind === "move" || d.kind === "resize" || d.kind === "rotate") restore(d.snaps);
    if (d.kind === "create" || d.kind === "pencil") d.el.remove();
    tick();
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null;
      return;
    }
    const d = drag.current;
    drag.current = null;
    guides.current = [];
    if (!d || !root) return tick();
    switch (d.kind) {
      case "pan":
        break;
      case "zoombox": {
        const r = { x: Math.min(d.start.x, d.cur.x), y: Math.min(d.start.y, d.cur.y), w: Math.abs(d.cur.x - d.start.x), h: Math.abs(d.cur.y - d.start.y) };
        if (r.w * zoom > 6 && r.h * zoom > 6) ed.fit(r);
        else ed.zoomBy(e.altKey ? 1 / 1.6 : 1.6, local(e.clientX, e.clientY));
        break;
      }
      case "marquee": {
        const r = { x: Math.min(d.start.x, d.cur.x), y: Math.min(d.start.y, d.cur.y), w: Math.abs(d.cur.x - d.start.x), h: Math.abs(d.cur.y - d.start.y) };
        if (r.w * zoom < 2 && r.h * zoom < 2) break;
        if (d.nodes) {
          const el = ed.sel[0];
          const subs = ed.nodesOf(el);
          const M = docMatrix(el, root);
          const hit: { s: number; k: number }[] = [];
          subs?.forEach((s, si) =>
            s.nodes.forEach((n, k) => {
              const q = ap(M, n);
              if (q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h) hit.push({ s: si, k });
            }),
          );
          ed.nodeSel = d.add ? [...ed.nodeSel, ...hit] : hit;
          ed.emit();
          break;
        }
        const els = ed.kids(ed.scopeEl).filter((el) => {
          if (ed.isLocked(el) || ed.isHidden(el)) return false;
          const b = docBox(el, root);
          return b && b.x <= r.x + r.w && r.x <= b.x + b.w && b.y <= r.y + r.h && r.y <= b.y + b.h;
        });
        ed.select(d.add ? [...ed.sel, ...els] : els);
        break;
      }
      case "move":
        if (d.moved) ed.commit();
        else if (!d.shift && d.clicked && ed.sel.length > 1) ed.select([d.clicked]);
        else if (e.altKey && ed.tool === "select") ed.commit();
        break;
      case "resize":
      case "rotate":
        ed.commit();
        break;
      case "create": {
        const b = localBox(d.el);
        const tiny = !b || (b.w * zoom < 3 && b.h * zoom < 3);
        if (tiny) {
          if (d.tool === "line") {
            d.el.remove();
            break;
          }
          // A click makes a default-size shape.
          drag.current = d;
          updateCreate({ x: d.start.x + 100, y: d.start.y + 100 }, true, false);
          drag.current = null;
        }
        ed.sel = [d.el];
        ed.tool = "select";
        ed.commit();
        break;
      }
      case "pencil": {
        if (d.pts.length < 2) {
          d.el.remove();
          break;
        }
        const sm = ed.defaults.smoothing;
        const tol = (0.4 + (sm / 100) * 6) / zoom;
        let pts = simplify(d.pts, tol);
        const first = d.pts[0],
          last = d.pts[d.pts.length - 1];
        const closed = d.pts.length > 8 && Math.hypot(first.x - last.x, first.y - last.y) * zoom < 10;
        if (closed) pts = pts.slice(0, -1);
        const cmds = sm > 0 ? smoothThrough(pts, closed, Math.min(1, sm / 50)) : pts.map((q, i) => ({ c: i ? "L" : "M", v: [q.x, q.y] }));
        if (closed && sm === 0) cmds.push({ c: "Z", v: [] });
        d.el.setAttribute("d", serializePath(transformPath(cmds, ed.toScope), { precision: 2 }));
        ed.sel = [d.el];
        ed.commit();
        break;
      }
      case "pen":
        if (d.closing) finishPen();
        break;
      case "node":
        if (d.moved) ed.commit();
        break;
    }
    tick();
  }

  function onDoubleClick(e: React.MouseEvent) {
    if (!root || ed.editingText) return;
    const target = e.target as Element;
    if (ed.tool === "pen") {
      // The double click added a node; drop it and finish.
      const P = pen.current;
      if (P && P.nodes.length > 2) {
        P.nodes.pop();
        writePen();
      }
      finishPen();
      return;
    }
    if (ed.tool === "direct") {
      const h = (target.closest?.("[data-h]") as Element | null)?.getAttribute("data-h");
      const el = ed.sel[0];
      const subs = el && ed.nodesOf(el);
      if (!subs) {
        if (el && ed.convertToPaths()) ed.flash(t.convertedToPath);
        return;
      }
      if (h?.startsWith("node:")) {
        const [, s, k] = h.split(":").map(Number);
        const n = subs[s].nodes[k];
        if (n.in || n.out) {
          n.in = n.out = null;
          n.smooth = false;
        } else smoothNode(subs[s], k);
        ed.writeNodes(el, subs);
        ed.nodeSel = [{ s, k }];
        ed.commit();
        return;
      }
      // Add a node on the nearest segment.
      const M = docMatrix(el, root);
      const q = ap(inv(M), toDoc(e.clientX, e.clientY));
      const sc = Math.hypot(M[0], M[1]) * zoom;
      let bestHit: { s: number; k: number; t: number; d: number } | null = null;
      subs.forEach((s, si) => {
        const n = s.nodes.length;
        for (let k = 0; k < (s.closed ? n : n - 1); k++) {
          const r = nearestOnSeg(s.nodes[k], s.nodes[(k + 1) % n], q);
          if (!bestHit || r.d < bestHit.d) bestHit = { s: si, k, t: r.t, d: r.d };
        }
      });
      const bh = bestHit as { s: number; k: number; t: number; d: number } | null;
      if (bh && bh.d * sc < 10) {
        const k = insertNode(subs[bh.s], bh.k, bh.t);
        ed.writeNodes(el, subs);
        ed.nodeSel = [{ s: bh.s, k }];
        ed.commit();
      }
      return;
    }
    if (ed.tool !== "select") return;
    const picked = ed.pick(target, false);
    if (!picked) {
      if (ed.scope) {
        ed.enterScope(null);
        ed.select([]);
      }
      return;
    }
    if (isContainer(picked)) {
      ed.enterScope(picked);
      const inner = ed.pick(target, false);
      ed.select(inner ? [inner] : []);
      return;
    }
    if (picked.localName === "text") return startTextEdit(picked);
    if (picked.localName === "path") {
      ed.select([picked]);
      ed.setTool("direct");
    }
  }

  // ----- text editing overlay -----
  const editing = ed.editingText && root?.contains(ed.editingText) ? ed.editingText : null;
  const taRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editing) return;
    const ta = taRef.current;
    if (!ta) return;
    ta.value = textLines(editing).join("\n");
    ta.focus();
    ta.select();
  }, [editing]);
  function endTextEdit(save = true) {
    const el = ed.editingText;
    if (!el) return;
    ed.editingText = null;
    el.removeAttribute("data-svged-editing");
    const isNew = el.hasAttribute("data-svged-new");
    el.removeAttribute("data-svged-new");
    const val = taRef.current?.value ?? "";
    const lines2 = val.split("\n");
    if (save) {
      if (!val.trim()) {
        if (isNew) {
          el.remove();
          ed.sel = [];
          ed.emit();
          return;
        }
      }
      if (lines2.join("\n") !== textLines(el).join("\n")) setTextLines(el, lines2);
      ed.sel = [el];
      if (ed.tool === "text") ed.tool = "select";
      ed.commit();
    } else {
      if (isNew) el.remove();
      ed.emit();
    }
  }
  let textBox: CSSProperties | null = null;
  if (editing && root) {
    const M = docMatrix(editing, root);
    const fs = parseFloat(computed(editing, "font-size")) || 16;
    const sc = Math.hypot(M[0], M[1]) * zoom;
    const x = parseFloat((editing.getAttribute("x") ?? "0").split(/[\s,]+/)[0]) || 0;
    const y = parseFloat((editing.getAttribute("y") ?? "0").split(/[\s,]+/)[0]) || 0;
    const anchor = computed(editing, "text-anchor");
    const at = toScreen(ap(M, { x, y }));
    const b = docBox(editing, root);
    const w = Math.max(b ? b.w * zoom : 0, fs * sc * 4) + 24;
    textBox = {
      left: anchor === "middle" ? at.x - w / 2 : anchor === "end" ? at.x - w : at.x - 4,
      top: at.y - fs * sc * 0.95,
      width: w,
      fontSize: fs * sc,
      lineHeight: 1.2,
      fontFamily: computed(editing, "font-family"),
      fontWeight: computed(editing, "font-weight") as CSSProperties["fontWeight"],
      fontStyle: computed(editing, "font-style"),
      letterSpacing: computed(editing, "letter-spacing"),
      color: toHex(computed(editing, "fill")) ?? "#111827",
      textAlign: anchor === "middle" ? "center" : anchor === "end" ? "right" : "left",
    };
  }

  // ----- overlay drawing -----
  const ov: React.ReactNode[] = [];
  const accent = "var(--color-brand-primary)";
  if (root) {
    // Grid
    if (ed.opts.grid) {
      const gs = ed.opts.gridSize * zoom;
      if (gs >= 4) {
        const o = toScreen({ x: pg.x, y: pg.y });
        ov.push(
          <g key="grid">
            <defs>
              <pattern id="svged-grid" width={gs} height={gs} patternUnits="userSpaceOnUse" x={o.x} y={o.y}>
                <path d={`M ${gs} 0 L 0 0 0 ${gs}`} fill="none" stroke="currentColor" strokeOpacity={0.12} />
              </pattern>
            </defs>
            <rect x={o.x} y={o.y} width={pg.w * zoom} height={pg.h * zoom} fill="url(#svged-grid)" className="text-text-primary" />
          </g>,
        );
      }
    }
    // Entered group
    if (ed.scope && root.contains(ed.scope)) {
      const b = docBox(ed.scope, root);
      if (b) {
        const a = toScreen(b);
        ov.push(<rect key="scope" x={a.x - 4} y={a.y - 4} width={b.w * zoom + 8} height={b.h * zoom + 8} fill="none" stroke={accent} strokeDasharray="4 3" strokeOpacity={0.6} />);
      }
    }
    // Hover
    const hv = hover.current;
    if (hv && root.contains(hv) && !ed.sel.includes(hv) && !drag.current) {
      const M = docMatrix(hv, root);
      const b = localBox(hv);
      if (b) ov.push(<polygon key="hover" points={boxCorners(b).map((c) => toScreen(ap(M, c))).map((q) => `${q.x},${q.y}`).join(" ")} fill="none" stroke={accent} strokeWidth={1} />);
    }
    const d = drag.current;
    const showSel = ed.tool !== "pen" && !(d && (d.kind === "create" || d.kind === "pencil")) && !editing;
    if (showSel && ed.sel.length) {
      const live = ed.sel.filter((e) => root.contains(e));
      if (live.length > 1)
        for (const el of live) {
          const b = docBox(el, root);
          if (!b) continue;
          const a = toScreen(b);
          ov.push(<rect key={"m" + ov.length} x={a.x} y={a.y} width={b.w * zoom} height={b.h * zoom} fill="none" stroke={accent} strokeOpacity={0.5} />);
        }
      const fr = frameOf(live);
      if (fr && ed.tool !== "direct") {
        const cs = boxCorners(fr.box).map((c) => toScreen(ap(fr.F, c)));
        ov.push(<polygon key="frame" points={cs.map((q) => `${q.x},${q.y}`).join(" ")} fill="none" stroke={accent} strokeWidth={1.25} />);
        const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const pos: Record<string, Pt> = { nw: cs[0], ne: cs[1], se: cs[2], sw: cs[3], n: mid(cs[0], cs[1]), e: mid(cs[1], cs[2]), s: mid(cs[2], cs[3]), w: mid(cs[3], cs[0]) };
        const small = Math.hypot(cs[1].x - cs[0].x, cs[1].y - cs[0].y) < 3 * HS || Math.hypot(cs[3].x - cs[0].x, cs[3].y - cs[0].y) < 3 * HS;
        const ang = Math.atan2(cs[1].y - cs[0].y, cs[1].x - cs[0].x);
        const cen = mid(cs[0], cs[2]);
        if (ed.tool === "select" && !(d && d.kind === "move" && d.moved)) {
          // Rotation zones sit just outside the corners.
          for (const k of ["nw", "ne", "se", "sw"]) {
            const q = pos[k];
            const vx2 = q.x - cen.x,
              vy2 = q.y - cen.y;
            const l = Math.hypot(vx2, vy2) || 1;
            ov.push(<circle key={"rot" + k} data-h={"rot" + k} cx={q.x + (vx2 / l) * HS * 1.4} cy={q.y + (vy2 / l) * HS * 1.4} r={HS * 1.2} fill="transparent" style={{ pointerEvents: "all", cursor: "grab" }} />);
          }
          for (const k of HANDLES) {
            if (small && k.length === 1) continue;
            const q = pos[k];
            const rotIdx = Math.round((((ang * 180) / Math.PI) % 180) / 45);
            const cursorKeys = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
            const ci = (cursorKeys.indexOf(k) + rotIdx + 8) % 8;
            ov.push(
              <rect
                key={k}
                data-h={k}
                x={q.x - HS / 2}
                y={q.y - HS / 2}
                width={HS}
                height={HS}
                rx={2}
                transform={`rotate(${(ang * 180) / Math.PI} ${q.x} ${q.y})`}
                className="fill-surface-card"
                stroke={accent}
                strokeWidth={1.25}
                style={{ pointerEvents: "all", cursor: CURSORS[cursorKeys[ci]] }}
              />,
            );
          }
        }
      }
    }
    // Nodes
    if (ed.tool === "direct" && ed.sel.length === 1 && ed.sel[0].localName === "path" && root.contains(ed.sel[0])) {
      const el = ed.sel[0];
      const subs = ed.nodesOf(el);
      if (subs) {
        const M = docMatrix(el, root);
        const S = (p: Pt) => toScreen(ap(M, p));
        const outline = transformPath(fromNodes(subs), M).map((c) => ({ c: c.c, v: c.v.map((v, i) => (i % 2 ? vy + (v - pg.y) * zoom : vx + (v - pg.x) * zoom)) }));
        ov.push(<path key="outline" d={serializePath(outline, { precision: 1 })} fill="none" stroke={accent} strokeWidth={1} />);
        const total = subs.reduce((n, s) => n + s.nodes.length, 0);
        subs.forEach((s, si) =>
          s.nodes.forEach((n, k) => {
            const sel = ed.nodeSel.some((x) => x.s === si && x.k === k);
            const a = S(n);
            if (sel || total <= 300) {
              for (const which of ["in", "out"] as const) {
                const hp = n[which];
                if (!hp) continue;
                const h = S(hp);
                ov.push(<line key={`l${si}-${k}-${which}`} x1={a.x} y1={a.y} x2={h.x} y2={h.y} stroke={accent} strokeOpacity={0.6} />);
                ov.push(<circle key={`h${si}-${k}-${which}`} data-h={`${which}:${si}:${k}`} cx={h.x} cy={h.y} r={HS / 2 - 0.5} className="fill-surface-card" stroke={accent} style={{ pointerEvents: "all", cursor: "move" }} />);
              }
            }
            ov.push(
              <rect
                key={`n${si}-${k}`}
                data-h={`node:${si}:${k}`}
                x={a.x - HS / 2}
                y={a.y - HS / 2}
                width={HS}
                height={HS}
                rx={n.smooth ? HS / 2 : 1}
                fill={sel ? accent : undefined}
                className={sel ? undefined : "fill-surface-card"}
                stroke={accent}
                strokeWidth={1.25}
                style={{ pointerEvents: "all", cursor: "move" }}
              />,
            );
          }),
        );
      }
    }
    // Pen draft
    const P = pen.current;
    if (P && P.nodes.length) {
      const last = P.nodes[P.nodes.length - 1];
      const m = mouse.current;
      if (m && !drag.current) {
        const a = toScreen(last),
          b = toScreen(m),
          c = last.out ? toScreen(last.out) : a;
        ov.push(<path key="rubber" d={`M${a.x} ${a.y}C${c.x} ${c.y} ${b.x} ${b.y} ${b.x} ${b.y}`} fill="none" stroke={accent} strokeDasharray="4 3" />);
      }
      P.nodes.forEach((n, k) => {
        const a = toScreen(n);
        for (const which of ["in", "out"] as const) {
          const hp = n[which];
          if (!hp || k < P.nodes.length - 2) continue;
          const h = toScreen(hp);
          ov.push(<line key={`pl${k}${which}`} x1={a.x} y1={a.y} x2={h.x} y2={h.y} stroke={accent} strokeOpacity={0.6} />);
          ov.push(<circle key={`ph${k}${which}`} cx={h.x} cy={h.y} r={3} fill={accent} />);
        }
        ov.push(<rect key={`pn${k}`} x={a.x - HS / 2} y={a.y - HS / 2} width={HS} height={HS} rx={1} fill={k === 0 && P.nodes.length > 1 ? accent : undefined} className={k === 0 && P.nodes.length > 1 ? undefined : "fill-surface-card"} stroke={accent} />);
      });
    }
    // Marquee / zoom box
    if (d && (d.kind === "marquee" || d.kind === "zoombox")) {
      const a = toScreen({ x: Math.min(d.start.x, d.cur.x), y: Math.min(d.start.y, d.cur.y) });
      ov.push(<rect key="marq" x={a.x} y={a.y} width={Math.abs(d.cur.x - d.start.x) * zoom} height={Math.abs(d.cur.y - d.start.y) * zoom} fill={accent} fillOpacity={0.08} stroke={accent} strokeDasharray={d.kind === "zoombox" ? "4 3" : undefined} />);
    }
    // Smart guides
    for (const [i, g] of guides.current.entries()) {
      if (g.x !== undefined) {
        const sx = toScreen({ x: g.x, y: 0 }).x;
        ov.push(<line key={"gx" + i} x1={sx} x2={sx} y1={0} y2={ed.vp.h} stroke="#ec4899" strokeWidth={1} />);
      }
      if (g.y !== undefined) {
        const sy = toScreen({ x: 0, y: g.y }).y;
        ov.push(<line key={"gy" + i} x1={0} x2={ed.vp.w} y1={sy} y2={sy} stroke="#ec4899" strokeWidth={1} />);
      }
    }
    // Rotation readout
    if (d?.kind === "rotate") {
      const c = toScreen(d.c);
      ov.push(
        <text key="ang" x={c.x} y={c.y} textAnchor="middle" className="fill-text-primary text-[11px] font-medium" direction="ltr">
          {`${Math.round(d.angle)}\u00b0`}
        </text>,
      );
    }
  }

  const cursor =
    space || ed.tool === "hand" ? (drag.current?.kind === "pan" ? "grabbing" : "grab") : ed.tool === "zoom" ? "zoom-in" : ed.tool === "text" ? "text" : ed.tool === "select" || ed.tool === "direct" ? "default" : "crosshair";

  const pageScreen = { left: vx, top: vy, width: pg.w * zoom, height: pg.h * zoom };
  const vars = { "--l": `${vx}px`, "--t": `${vy}px`, "--w": `${pg.w * zoom}px`, "--h": `${pg.h * zoom}px` } as CSSProperties;

  return (
    <div className="relative flex h-full min-h-0 w-full min-w-0 flex-col" dir="ltr">
      <style>{`.svged-host>svg{position:absolute!important;left:var(--l)!important;top:var(--t)!important;width:var(--w)!important;height:var(--h)!important;max-width:none!important;max-height:none!important;overflow:visible!important;display:block!important;margin:0!important;transform:none!important}.svged-host [data-svged-editing]{opacity:0}`}</style>
      {ed.opts.rulers && root && <Rulers ed={ed} />}
      <div
        ref={vpRef}
        tabIndex={-1}
        aria-label={t.canvas}
        role="application"
        className={cn("relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-surface-section outline-none", ed.opts.rulers && root && "ml-5 mt-5")}
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId);
          pinch.current = null;
          cancelDrag();
        }}
        onPointerLeave={() => {
          ed.setCursor(null);
          if (hover.current) {
            hover.current = null;
            tick();
          }
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        {root && <div aria-hidden="true" className="absolute bg-white shadow-card" style={pageScreen} />}
        <div ref={hostRef} className="svged-host absolute inset-0" style={vars} />
        {root && (
          <div aria-hidden="true" className="pointer-events-none absolute outline outline-1 outline-border" style={pageScreen} />
        )}
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          {ov}
        </svg>
        {editing && textBox && (
          <textarea
            ref={taRef}
            aria-label={t.editText}
            dir="auto"
            rows={Math.max(1, textLines(editing).length)}
            className="absolute z-10 resize-none overflow-hidden whitespace-pre border border-dashed border-brand-primary bg-transparent p-0 outline-none [field-sizing:content]"
            style={{ ...textBox, minHeight: (textBox.fontSize as number) * 1.3 }}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={() => endTextEdit(true)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) {
                e.preventDefault();
                endTextEdit(true);
              }
            }}
            onInput={(e) => {
              const ta = e.currentTarget;
              ta.rows = Math.max(1, ta.value.split("\n").length);
            }}
          />
        )}
      </div>
    </div>
  );
}

/** Top and left rulers in document units, following the view. */
function Rulers({ ed }: { ed: Editor }) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => ed.onCursor(force), [ed]);
  const { zoom, x, y } = ed.view;
  const pg = ed.page;
  const steps = [1, 2, 5];
  let step = 1;
  for (let e = -3; e < 7; e++) {
    const s = steps.find((k) => k * Math.pow(10, e) * zoom >= 60);
    if (s) {
      step = s * Math.pow(10, e);
      break;
    }
  }
  const W = ed.vp.w,
    H = ed.vp.h;
  const ticks = (len: number, off: number, origin: number) => {
    const out: { p: number; v: number; major: boolean }[] = [];
    const start = Math.floor((origin + (0 - off) / zoom) / step) * step;
    const end = origin + (len - off) / zoom;
    const minor = step / 5;
    for (let v = start; v <= end + step; v += minor) {
      const p = off + (v - origin) * zoom;
      if (p < -20 || p > len + 20) continue;
      const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
      out.push({ p, v, major });
    }
    return out;
  };
  const cur = ed.cursor;
  const sb = ed.box();
  const fmtV = (v: number) => num(v, step < 1 ? 2 : 0);
  return (
    <>
      <svg aria-hidden="true" className="pointer-events-none absolute left-5 top-0 z-10 h-5 border-b border-border bg-surface-card text-text-tertiary" style={{ width: W }}>
        {sb && <rect x={x + (sb.x - pg.x) * zoom} y={0} width={Math.max(1, sb.w * zoom)} height={20} fill="var(--color-brand-primary)" fillOpacity={0.12} />}
        {ticks(W, x, pg.x).map((k, i) => (
          <g key={i}>
            <line x1={k.p} x2={k.p} y1={k.major ? 6 : 14} y2={20} stroke="currentColor" strokeOpacity={0.5} />
            {k.major && (
              <text x={k.p + 3} y={10} fontSize={9} fill="currentColor" direction="ltr">
                {fmtV(k.v)}
              </text>
            )}
          </g>
        ))}
        {cur && <line x1={x + (cur.x - pg.x) * zoom} x2={x + (cur.x - pg.x) * zoom} y1={0} y2={20} stroke="var(--color-brand-primary)" />}
      </svg>
      <svg aria-hidden="true" className="pointer-events-none absolute left-0 top-5 z-10 w-5 border-r border-border bg-surface-card text-text-tertiary" style={{ height: H }}>
        {sb && <rect x={0} y={y + (sb.y - pg.y) * zoom} width={20} height={Math.max(1, sb.h * zoom)} fill="var(--color-brand-primary)" fillOpacity={0.12} />}
        {ticks(H, y, pg.y).map((k, i) => (
          <g key={i}>
            <line y1={k.p} y2={k.p} x1={k.major ? 6 : 14} x2={20} stroke="currentColor" strokeOpacity={0.5} />
            {k.major && (
              <text x={10} y={k.p + 3} fontSize={9} fill="currentColor" transform={`rotate(-90 10 ${k.p + 3})`} textAnchor="end" direction="ltr">
                {fmtV(k.v)}
              </text>
            )}
          </g>
        ))}
        {cur && <line y1={y + (cur.y - pg.y) * zoom} y2={y + (cur.y - pg.y) * zoom} x1={0} x2={20} stroke="var(--color-brand-primary)" />}
      </svg>
      <div aria-hidden="true" className="absolute left-0 top-0 z-10 h-5 w-5 border-b border-r border-border bg-surface-card" />
    </>
  );
}

