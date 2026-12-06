"use client";
// One page of the editor: the rendered PDF page, the object layer (SVG), the text-run layer used
// by "edit existing text" and the markup tools, in-place form fields and the inline text editor.
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/Select";
import { ASCENT, bounds, CSS_FONT, intersects, isLineLike, norm, rotatable, resizable, rotPt, shownSize, type Box, type EdObj, type PageRef } from "./model";
import { pageRuns, words, type Run, type Source } from "./textlayer";

export type Tool = "select" | "edittext" | "text" | "highlight" | "underline" | "strike" | "pen" | "highlighter" | "eraser" | "hand" | "rect" | "ellipse" | "line" | "arrow" | "note" | "link" | "whiteout" | "redact";

export const DRAG_TOOLS: Tool[] = ["rect", "ellipse", "line", "arrow", "link", "whiteout", "redact"];
export const RUN_TOOLS: Tool[] = ["edittext", "highlight", "underline", "strike"];

export type Widget = { name: string; type: "text" | "check" | "radio" | "choice"; box: Box; on?: string; options: { v: string; l: string }[]; multiline: boolean; readOnly: boolean; combo: boolean };

export type Ctl = {
  tool: Tool;
  zoom: number;
  selected: string[];
  editing: string | null;
  select: (ids: string[]) => void;
  create: (page: PageRef, tool: Tool, g: { x: number; y: number; w: number; h: number; pts?: number[] }) => void;
  mark: (page: PageRef, boxes: Box[]) => void;
  editWord: (page: PageRef, run: Run, box: Box, str: string) => void;
  begin: () => void;
  commit: () => void;
  patch: (patches: { id: string; p: Partial<EdObj> }[]) => void;
  remove: (ids: string[]) => void;
  setEditing: (id: string | null) => void;
  scrollBy: (dx: number, dy: number) => void;
  formValue: (name: string) => string | boolean | undefined;
  setForm: (name: string, v: string | boolean) => void;
  wordMode: "word" | "line";
};

const BRAND = "rgb(var(--fx-brand-primary))";

function ObjView({ o, hideText }: { o: EdObj; hideText: boolean }) {
  const b = norm(o);
  const tr = o.rot ? `rotate(${o.rot} ${b.x + b.w / 2} ${b.y + b.h / 2})` : undefined;
  const id = { "data-id": o.id };
  switch (o.kind) {
    case "rect": {
      const fill = o.role === "redact" ? "#000" : (o.fill ?? "none");
      return (
        <g transform={tr}>
          <rect {...id} x={b.x} y={b.y} width={b.w} height={b.h} fill={fill === "none" ? "transparent" : fill} fillOpacity={fill === "none" ? 0 : undefined} stroke={o.role === "redact" ? "#ef4444" : (o.stroke ?? "none")} strokeWidth={o.role === "redact" ? 1 : (o.sw ?? 1)} strokeDasharray={o.role === "redact" || o.dash ? "4 3" : undefined} opacity={o.role === "redact" ? 0.8 : (o.opacity ?? 1)} style={{ pointerEvents: "all" }} />
        </g>
      );
    }
    case "ellipse":
      return (
        <g transform={tr}>
          <ellipse {...id} cx={b.x + b.w / 2} cy={b.y + b.h / 2} rx={b.w / 2} ry={b.h / 2} fill={o.fill ?? "transparent"} stroke={o.stroke ?? "none"} strokeWidth={o.sw ?? 1} strokeDasharray={o.dash ? "4 3" : undefined} opacity={o.opacity ?? 1} style={{ pointerEvents: "all" }} />
        </g>
      );
    case "mark":
      if (o.role === "highlight") return <rect {...id} x={b.x} y={b.y} width={b.w} height={b.h} fill={o.color ?? "#facc15"} opacity={o.opacity ?? 0.45} style={{ mixBlendMode: "multiply" }} />;
      return (
        <g {...id}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="transparent" />
          <rect x={b.x} y={(o.role === "underline" ? b.y + b.h * 0.94 : b.y + b.h * 0.56) - Math.max(0.75, b.h * 0.07) / 2} width={b.w} height={Math.max(0.75, b.h * 0.07)} fill={o.color ?? "#dc2626"} opacity={o.opacity ?? 1} />
        </g>
      );
    case "line":
    case "arrow": {
      const x2 = o.x + o.w,
        y2 = o.y + o.h,
        sw = o.sw ?? 2;
      const a = Math.atan2(o.h, o.w),
        L = Math.max(8, sw * 4);
      return (
        <g>
          <line {...id} x1={o.x} y1={o.y} x2={x2} y2={y2} stroke="transparent" strokeWidth={Math.max(10, sw + 8)} />
          <line x1={o.x} y1={o.y} x2={x2} y2={y2} stroke={o.stroke ?? "#000"} strokeWidth={sw} strokeLinecap="round" strokeDasharray={o.dash ? `${sw * 3} ${sw * 2}` : undefined} opacity={o.opacity ?? 1} pointerEvents="none" />
          {o.kind === "arrow" && <polygon points={`${x2},${y2} ${x2 - L * Math.cos(a - 0.45)},${y2 - L * Math.sin(a - 0.45)} ${x2 - L * Math.cos(a + 0.45)},${y2 - L * Math.sin(a + 0.45)}`} fill={o.stroke ?? "#000"} opacity={o.opacity ?? 1} pointerEvents="none" />}
        </g>
      );
    }
    case "ink": {
      const p = o.pts ?? [];
      let d = "";
      for (let i = 0; i + 1 < p.length; i += 2) d += `${i ? "L" : "M"}${p[i] + o.x} ${p[i + 1] + o.y}`;
      return (
        <g>
          <path {...id} d={d} fill="none" stroke="transparent" strokeWidth={Math.max(10, (o.sw ?? 2) + 8)} strokeLinecap="round" />
          <path d={d} fill="none" stroke={o.stroke ?? "#000"} strokeWidth={o.sw ?? 2} strokeLinecap="round" strokeLinejoin="round" opacity={o.opacity ?? 1} pointerEvents="none" style={{ mixBlendMode: o.role === "highlighter" ? "multiply" : undefined }} />
        </g>
      );
    }
    case "image":
      return (
        <g transform={tr}>
          <image {...id} href={o.src} x={b.x} y={b.y} width={b.w} height={b.h} preserveAspectRatio="none" opacity={o.opacity ?? 1} />
        </g>
      );
    case "note":
      return (
        <g {...id} style={{ cursor: "pointer" }}>
          <rect x={o.x} y={o.y} width={20} height={20} rx={3} fill={o.color ?? "#facc15"} stroke="#00000066" strokeWidth={0.75} />
          <path d={`M${o.x + 5} ${o.y + 7} h10 M${o.x + 5} ${o.y + 11} h10 M${o.x + 5} ${o.y + 15} h6`} stroke="#00000099" strokeWidth={1.2} />
        </g>
      );
    case "link":
      return <rect {...id} x={b.x} y={b.y} width={b.w} height={b.h} fill="#2563eb" fillOpacity={0.08} stroke="#2563eb" strokeWidth={1} strokeDasharray="3 2" />;
    case "text": {
      const size = o.size ?? 12,
        lh = o.lh ?? 1.2;
      const lines = (o.text ?? "").split("\n");
      const ax = o.align === "center" ? b.x + b.w / 2 : o.align === "end" ? b.x + b.w : b.x;
      const deco = [o.underline && "underline", o.strike && "line-through"].filter(Boolean).join(" ");
      return (
        <>
          {o.cover && <rect x={o.cover.x} y={o.cover.y} width={o.cover.w} height={o.cover.h} fill={o.bg ?? "#ffffff"} pointerEvents="none" />}
          <g transform={tr}>
            <rect {...id} x={b.x - 1} y={b.y - 1} width={b.w + 2} height={b.h + 2} fill={o.bg ?? "transparent"} opacity={o.bg ? (o.opacity ?? 1) : 1} style={{ pointerEvents: "all" }} />
            {!hideText && (
              <text fill={o.color ?? "#000"} fontSize={size} fontFamily={CSS_FONT[o.font ?? "Helvetica"]} fontWeight={o.bold ? 700 : 400} fontStyle={o.italic ? "italic" : undefined} letterSpacing={o.ls || undefined} textAnchor={o.align === "center" ? "middle" : o.align === "end" ? "end" : "start"} opacity={o.opacity ?? 1} style={{ whiteSpace: "pre", textDecoration: deco || undefined, userSelect: "none" }} pointerEvents="none">
                {lines.map((l, i) => (
                  <tspan key={i} x={ax} y={b.y + size * ASCENT + i * size * lh}>
                    {l || " "}
                  </tspan>
                ))}
              </text>
            )}
          </g>
        </>
      );
    }
  }
  return null;
}

/** Selection frame with resize and rotate handles, drawn in the object's own rotated frame. */
function Handles({ o, zoom }: { o: EdObj; zoom: number }) {
  const r = 5 / zoom;
  const sw = 1.2 / zoom;
  if (isLineLike(o))
    return (
      <g>
        {[
          ["p1", o.x, o.y],
          ["p2", o.x + o.w, o.y + o.h],
        ].map(([k, x, y]) => (
          <circle key={k as string} data-handle={k} cx={x as number} cy={y as number} r={r * 1.1} fill="#fff" stroke={BRAND} strokeWidth={sw * 1.5} style={{ cursor: "move" }} />
        ))}
      </g>
    );
  const b = o.kind === "ink" || o.kind === "note" ? bounds(o) : norm(o);
  const note = o.kind === "note";
  const bx = note ? { x: o.x, y: o.y, w: 20, h: 20 } : b;
  const cx = bx.x + bx.w / 2;
  const tr = o.rot ? `rotate(${o.rot} ${cx} ${bx.y + bx.h / 2})` : undefined;
  const hs: [string, number, number, string][] = resizable(o)
    ? [
        ["nw", bx.x, bx.y, "nwse-resize"],
        ["n", cx, bx.y, "ns-resize"],
        ["ne", bx.x + bx.w, bx.y, "nesw-resize"],
        ["e", bx.x + bx.w, bx.y + bx.h / 2, "ew-resize"],
        ["se", bx.x + bx.w, bx.y + bx.h, "nwse-resize"],
        ["s", cx, bx.y + bx.h, "ns-resize"],
        ["sw", bx.x, bx.y + bx.h, "nesw-resize"],
        ["w", bx.x, bx.y + bx.h / 2, "ew-resize"],
      ]
    : [];
  return (
    <g transform={tr}>
      <rect x={bx.x - 2 / zoom} y={bx.y - 2 / zoom} width={bx.w + 4 / zoom} height={bx.h + 4 / zoom} fill="none" stroke={BRAND} strokeWidth={sw} pointerEvents="none" />
      {rotatable(o) && (
        <>
          <line x1={cx} y1={bx.y - 2 / zoom} x2={cx} y2={bx.y - 22 / zoom} stroke={BRAND} strokeWidth={sw} pointerEvents="none" />
          <circle data-handle="rot" cx={cx} cy={bx.y - 24 / zoom} r={r * 1.2} fill={BRAND} stroke="#fff" strokeWidth={sw} style={{ cursor: "grab" }} />
        </>
      )}
      {hs.map(([k, x, y, cur]) => (
        <rect key={k} data-handle={k} x={x - r} y={y - r} width={r * 2} height={r * 2} rx={1.5 / zoom} fill="#fff" stroke={BRAND} strokeWidth={sw * 1.3} style={{ cursor: cur }} />
      ))}
    </g>
  );
}

type Act =
  | { t: "move"; sx: number; sy: number; orig: EdObj[]; moved: boolean }
  | { t: "resize"; h: string; sx: number; sy: number; o: EdObj }
  | { t: "rotate"; o: EdObj }
  | { t: "draw"; sx: number; sy: number }
  | { t: "pen"; pts: number[] }
  | { t: "mark"; sx: number; sy: number }
  | { t: "pan"; cx: number; cy: number }
  | { t: "erase" };

function PageViewImpl({ page, src, objs, ctl, needRuns, matches, widgets, label }: { page: PageRef; src?: Source; objs: EdObj[]; ctl: Ctl; needRuns: boolean; matches: { box: Box; current: boolean }[]; widgets: Widget[]; label: string }) {
  const { zoom, tool } = ctl;
  const outer = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [visible, setVisible] = useState(false);
  const [runs, setRuns] = useState<Run[]>([]);
  const [hover, setHover] = useState<Box | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number; w: number; h: number; x1: number; y1: number; x2: number; y2: number; pts?: number[] } | null>(null);
  const act = useRef<Act | null>(null);
  const shown = shownSize(page);

  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Render the page bitmap when visible; re-render (debounced) on zoom changes.
  const rendered = useRef<string>("");
  useEffect(() => {
    if (!visible) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    let scale = zoom * dpr;
    const maxPx = 14e6;
    if (page.w * page.h * scale * scale > maxPx) scale = Math.sqrt(maxPx / (page.w * page.h));
    const k = `${page.src}:${page.n}:${scale.toFixed(3)}`;
    if (rendered.current === k) return;
    let live = true;
    let task: { cancel(): void; promise: Promise<unknown> } | null = null;
    const timer = setTimeout(async () => {
      const cv = canvas.current;
      if (!cv) return;
      if (!src || page.src < 0) {
        cv.width = Math.ceil(page.w * scale);
        cv.height = Math.ceil(page.h * scale);
        const c = cv.getContext("2d")!;
        c.fillStyle = "#fff";
        c.fillRect(0, 0, cv.width, cv.height);
        rendered.current = k;
        return;
      }
      try {
        const p = await src.js.getPage(page.n + 1);
        if (!live) return;
        const vp = p.getViewport({ scale });
        const off = document.createElement("canvas");
        off.width = Math.ceil(vp.width);
        off.height = Math.ceil(vp.height);
        const c = off.getContext("2d")!;
        c.fillStyle = "#fff";
        c.fillRect(0, 0, off.width, off.height);
        task = p.render({ canvasContext: c, viewport: vp, annotationMode: 0 } as Parameters<typeof p.render>[0]);
        await task.promise;
        if (!live) return;
        cv.width = off.width;
        cv.height = off.height;
        cv.getContext("2d")!.drawImage(off, 0, 0);
        off.width = off.height = 0;
        rendered.current = k;
      } catch {
        /* cancelled */
      }
    }, rendered.current ? 140 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [visible, zoom, page, src]);

  useEffect(() => {
    if (!needRuns || !visible) return;
    let live = true;
    pageRuns(src, page).then((r) => live && setRuns(r));
    return () => {
      live = false;
    };
  }, [needRuns, visible, src, page]);

  const pt = (e: { clientX: number; clientY: number }) => {
    const s = svg.current!;
    const m = s.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  const wordAt = (p: { x: number; y: number }) => {
    for (const r of runs) {
      if (p.x < r.x - 1 || p.x > r.x + r.w + 1 || p.y < r.y - 1 || p.y > r.y + r.h + 1) continue;
      if (ctl.wordMode === "line") return { run: r, box: { x: r.x, y: r.y, w: r.w, h: r.h }, str: r.str };
      const ws = words(r);
      const w = ws.find((x) => p.x >= x.box.x - 1 && p.x <= x.box.x + x.box.w + 1) ?? ws.reduce((a, z) => (Math.abs(z.box.x + z.box.w / 2 - p.x) < Math.abs(a.box.x + a.box.w / 2 - p.x) ? z : a), ws[0]);
      if (w) return { run: r, box: w.box, str: w.str };
    }
    return null;
  };

  const marksFor = (a: { x: number; y: number }, z: { x: number; y: number }) => {
    const sel: Box = { x: Math.min(a.x, z.x), y: Math.min(a.y, z.y), w: Math.max(1, Math.abs(z.x - a.x)), h: Math.max(1, Math.abs(z.y - a.y)) };
    const out: Box[] = [];
    for (const r of runs) {
      if (!intersects(sel, r)) continue;
      const ws = words(r).filter((w) => intersects(sel, { ...w.box, y: r.y, h: r.h }));
      if (!ws.length) continue;
      const x0 = ws[0].box.x,
        x1 = ws[ws.length - 1].box.x + ws[ws.length - 1].box.w;
      out.push({ x: x0, y: r.y, w: x1 - x0, h: r.h });
    }
    return out;
  };

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    const p = pt(e);
    const target = e.target as Element;
    const handle = target.getAttribute("data-handle");
    const id = target.closest("[data-id]")?.getAttribute("data-id") ?? null;
    const capture = () => {
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    if (tool === "hand" || e.button === 1) {
      act.current = { t: "pan", cx: e.clientX, cy: e.clientY };
      return capture();
    }
    if (handle && ctl.selected.length === 1) {
      const o = objs.find((x) => x.id === ctl.selected[0]);
      if (o) {
        ctl.begin();
        act.current = handle === "rot" ? { t: "rotate", o } : { t: "resize", h: handle, sx: p.x, sy: p.y, o };
        return capture();
      }
    }
    if (tool === "eraser") {
      ctl.begin();
      act.current = { t: "erase" };
      if (id) ctl.remove([id]);
      return capture();
    }
    const selectable = tool === "select" || tool === "edittext" || tool === "text";
    if (id && selectable) {
      const o = objs.find((x) => x.id === id);
      if (o && tool === "edittext" && o.kind !== "text") {
        /* fall through to word pick */
      } else if (o) {
        if (e.detail >= 2 && o.kind === "text") {
          ctl.select([id]);
          ctl.setEditing(id);
          return;
        }
        const ids = e.shiftKey ? (ctl.selected.includes(id) ? ctl.selected.filter((x) => x !== id) : [...ctl.selected, id]) : ctl.selected.includes(id) ? ctl.selected : [id];
        ctl.select(ids);
        ctl.begin();
        act.current = { t: "move", sx: p.x, sy: p.y, orig: objs.filter((x) => ids.includes(x.id)), moved: false };
        return capture();
      }
    }
    if (ctl.editing) ctl.setEditing(null);
    if (tool === "edittext") {
      const w = wordAt(p);
      if (w) ctl.editWord(page, w.run, w.box, w.str);
      else ctl.select([]);
      return;
    }
    if (tool === "text" || tool === "note") {
      ctl.create(page, tool, { x: p.x, y: p.y, w: 0, h: 0 });
      return;
    }
    if (tool === "highlight" || tool === "underline" || tool === "strike") {
      act.current = { t: "mark", sx: p.x, sy: p.y };
      setDraft({ x: p.x, y: p.y, w: 0, h: 0, x1: p.x, y1: p.y, x2: p.x, y2: p.y });
      return capture();
    }
    if (tool === "pen" || tool === "highlighter") {
      act.current = { t: "pen", pts: [p.x, p.y] };
      setDraft({ x: p.x, y: p.y, w: 0, h: 0, x1: p.x, y1: p.y, x2: p.x, y2: p.y, pts: [p.x, p.y] });
      return capture();
    }
    if (DRAG_TOOLS.includes(tool)) {
      act.current = { t: "draw", sx: p.x, sy: p.y };
      setDraft({ x: p.x, y: p.y, w: 0, h: 0, x1: p.x, y1: p.y, x2: p.x, y2: p.y });
      return capture();
    }
    ctl.select([]);
  };

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const a = act.current;
    const p = pt(e);
    if (!a) {
      if (tool === "edittext" && runs.length) {
        const w = wordAt(p);
        setHover(w ? w.box : null);
      }
      return;
    }
    if (a.t === "pan") {
      ctl.scrollBy(a.cx - e.clientX, a.cy - e.clientY);
      a.cx = e.clientX;
      a.cy = e.clientY;
    } else if (a.t === "move") {
      let dx = p.x - a.sx,
        dy = p.y - a.sy;
      if (!a.moved && Math.hypot(dx, dy) * zoom < 3) return;
      a.moved = true;
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      ctl.patch(a.orig.map((o) => ({ id: o.id, p: { x: o.x + dx, y: o.y + dy } })));
    } else if (a.t === "rotate") {
      const b = norm(a.o);
      let ang = (Math.atan2(p.y - (b.y + b.h / 2), p.x - (b.x + b.w / 2)) * 180) / Math.PI + 90;
      if (e.shiftKey) ang = Math.round(ang / 15) * 15;
      ang = ((ang % 360) + 360) % 360;
      if (Math.abs(ang) < 2 || Math.abs(ang - 360) < 2) ang = 0;
      ctl.patch([{ id: a.o.id, p: { rot: ang } }]);
    } else if (a.t === "resize") {
      const o = a.o;
      if (a.h === "p1" || a.h === "p2") {
        const ex = o.x + o.w,
          ey = o.y + o.h;
        ctl.patch([{ id: o.id, p: a.h === "p1" ? { x: p.x, y: p.y, w: ex - p.x, h: ey - p.y } : { w: p.x - o.x, h: p.y - o.y } }]);
        return;
      }
      const b = norm(o);
      const rot = o.rot ?? 0;
      const ld = rotPt(p.x - a.sx, p.y - a.sy, -rot);
      let l = -b.w / 2,
        t = -b.h / 2,
        r = b.w / 2,
        bt = b.h / 2;
      if (a.h.includes("w")) l += ld.x;
      if (a.h.includes("e")) r += ld.x;
      if (a.h.includes("n")) t += ld.y;
      if (a.h.includes("s")) bt += ld.y;
      let w = Math.max(4, r - l),
        h = Math.max(4, bt - t);
      const keep = o.kind === "text" || ((o.kind === "image") !== e.shiftKey && a.h.length === 2);
      if (keep && b.w && b.h) {
        const k = a.h.length === 1 ? (a.h === "n" || a.h === "s" ? h / b.h : w / b.w) : Math.max(w / b.w, h / b.h);
        w = b.w * k;
        h = b.h * k;
        if (a.h.includes("w")) l = r - w;
        else r = l + w;
        if (a.h.includes("n")) t = bt - h;
        else bt = t + h;
        if (a.h === "n" || a.h === "s") {
          l = -w / 2;
          r = w / 2;
        }
        if (a.h === "e" || a.h === "w") {
          t = -h / 2;
          bt = h / 2;
        }
      }
      const c = rotPt((l + r) / 2, (t + bt) / 2, rot);
      const ncx = b.x + b.w / 2 + c.x,
        ncy = b.y + b.h / 2 + c.y;
      const patch: Partial<EdObj> = { x: ncx - w / 2, y: ncy - h / 2, w, h };
      if (o.kind === "text" && o.size) patch.size = Math.max(3, Math.round(o.size * (h / b.h) * 10) / 10);
      ctl.patch([{ id: o.id, p: patch }]);
    } else if (a.t === "draw" || a.t === "mark") {
      let x2 = p.x,
        y2 = p.y;
      if (e.shiftKey && a.t === "draw") {
        if (tool === "line" || tool === "arrow") {
          const ang = Math.round(Math.atan2(y2 - a.sy, x2 - a.sx) / (Math.PI / 4)) * (Math.PI / 4),
            len = Math.hypot(x2 - a.sx, y2 - a.sy);
          x2 = a.sx + len * Math.cos(ang);
          y2 = a.sy + len * Math.sin(ang);
        } else {
          const s = Math.max(Math.abs(x2 - a.sx), Math.abs(y2 - a.sy));
          x2 = a.sx + Math.sign(x2 - a.sx || 1) * s;
          y2 = a.sy + Math.sign(y2 - a.sy || 1) * s;
        }
      }
      setDraft({ x: Math.min(a.sx, x2), y: Math.min(a.sy, y2), w: Math.abs(x2 - a.sx), h: Math.abs(y2 - a.sy), x1: a.sx, y1: a.sy, x2, y2 });
    } else if (a.t === "pen") {
      const n = a.pts.length;
      if (Math.hypot(p.x - a.pts[n - 2], p.y - a.pts[n - 1]) * zoom < 1.5) return;
      a.pts.push(p.x, p.y);
      setDraft({ x: 0, y: 0, w: 0, h: 0, x1: 0, y1: 0, x2: 0, y2: 0, pts: [...a.pts] });
    } else if (a.t === "erase") {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const id = el?.closest("[data-id]")?.getAttribute("data-id");
      if (id && objs.some((o) => o.id === id)) ctl.remove([id]);
    }
  };

  const up = () => {
    const a = act.current;
    act.current = null;
    if (!a) return;
    if (a.t === "move" || a.t === "resize" || a.t === "rotate" || a.t === "erase") ctl.commit();
    else if (a.t === "draw" && draft) {
      if (draft.w > 2 || draft.h > 2) ctl.create(page, tool, tool === "line" || tool === "arrow" ? { x: draft.x1, y: draft.y1, w: draft.x2 - draft.x1, h: draft.y2 - draft.y1 } : draft);
    } else if (a.t === "pen" && a.pts.length >= 2) ctl.create(page, tool, { x: 0, y: 0, w: 0, h: 0, pts: a.pts });
    else if (a.t === "mark" && draft) {
      const boxes = marksFor({ x: draft.x1, y: draft.y1 }, { x: draft.x2, y: draft.y2 });
      if (boxes.length) ctl.mark(page, boxes);
    }
    setDraft(null);
  };

  const sel = ctl.selected.length === 1 ? objs.find((o) => o.id === ctl.selected[0]) : undefined;
  const multi = ctl.selected.length > 1 ? objs.filter((o) => ctl.selected.includes(o.id)) : [];
  const editingObj = ctl.editing ? objs.find((o) => o.id === ctl.editing) : undefined;
  const drawing = tool !== "select" && tool !== "hand" && tool !== "edittext";
  const cursor = tool === "hand" ? "grab" : tool === "edittext" ? "text" : tool === "eraser" ? "cell" : drawing ? "crosshair" : "default";
  const inner: CSSProperties = {
    position: "absolute",
    width: page.w * zoom,
    height: page.h * zoom,
    left: ((shown.w - page.w) / 2) * zoom,
    top: ((shown.h - page.h) / 2) * zoom,
    transform: page.rot ? `rotate(${page.rot}deg)` : undefined,
  };
  const formActive = tool === "select";

  return (
    <div ref={outer} data-page={page.id} role="region" aria-label={label} className="relative mx-auto bg-white shadow-card ring-1 ring-black/5" style={{ width: shown.w * zoom, height: shown.h * zoom }}>
      <div style={inner}>
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
        <svg ref={svg} viewBox={`0 0 ${page.w} ${page.h}`} className="absolute inset-0 h-full w-full touch-none select-none" style={{ cursor }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setHover(null)}>
          {needRuns && tool === "edittext" && runs.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="#e5484d" strokeOpacity={0.55} strokeWidth={0.6 / zoom} pointerEvents="none" />)}
          {matches.map((m, i) => <rect key={`m${i}`} x={m.box.x} y={m.box.y} width={m.box.w} height={m.box.h} fill={m.current ? "#f97316" : "#facc15"} opacity={0.45} pointerEvents="none" style={{ mixBlendMode: "multiply" }} />)}
          {objs.map((o) => (
            <ObjView key={o.id} o={o} hideText={o.id === ctl.editing} />
          ))}
          {hover && !act.current && <rect x={hover.x - 0.5} y={hover.y - 0.5} width={hover.w + 1} height={hover.h + 1} fill="#e5484d" fillOpacity={0.12} stroke="#e5484d" strokeWidth={1 / zoom} pointerEvents="none" />}
          {sel && sel.id !== ctl.editing && <Handles o={sel} zoom={zoom} />}
          {multi.map((o) => {
            const b = bounds(o);
            return <rect key={`s${o.id}`} x={b.x - 2} y={b.y - 2} width={b.w + 4} height={b.h + 4} fill="none" stroke={BRAND} strokeWidth={1 / zoom} strokeDasharray={`${4 / zoom} ${3 / zoom}`} pointerEvents="none" />;
          })}
          {draft && <Draft d={draft} tool={tool} zoom={zoom} />}
        </svg>
        {widgets.length > 0 && (
          <div className={cn("absolute inset-0", !formActive && "pointer-events-none")}>
            {widgets.map((w, i) => (
              <FormWidget key={`${w.name}-${i}`} w={w} zoom={zoom} ctl={ctl} />
            ))}
          </div>
        )}
        {editingObj && <InlineText o={editingObj} zoom={zoom} ctl={ctl} />}
      </div>
    </div>
  );
}

function Draft({ d, tool, zoom }: { d: { x: number; y: number; w: number; h: number; x1: number; y1: number; x2: number; y2: number; pts?: number[] }; tool: Tool; zoom: number }) {
  const sw = 1 / zoom;
  if (d.pts) return <polyline points={d.pts.join(" ")} fill="none" stroke={tool === "highlighter" ? "#facc15" : "#111"} strokeWidth={tool === "highlighter" ? 12 : 2} opacity={tool === "highlighter" ? 0.45 : 1} strokeLinecap="round" strokeLinejoin="round" />;
  if (tool === "line" || tool === "arrow") return <line x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} stroke={BRAND} strokeWidth={2 * sw} />;
  if (tool === "ellipse") return <ellipse cx={d.x + d.w / 2} cy={d.y + d.h / 2} rx={d.w / 2} ry={d.h / 2} fill="none" stroke={BRAND} strokeWidth={sw} strokeDasharray={`${4 * sw} ${3 * sw}`} />;
  const fill = tool === "redact" ? "#000" : tool === "whiteout" ? "#fff" : tool === "highlight" ? "#facc15" : "none";
  return <rect x={d.x} y={d.y} width={d.w} height={d.h} fill={fill} fillOpacity={fill === "none" ? 0 : 0.5} stroke={BRAND} strokeWidth={sw} strokeDasharray={`${4 * sw} ${3 * sw}`} />;
}

/** In-place PDF form fields sit on the white page itself, so they keep a light "fillable field" look in every theme (content colours). */
const FORM_FIELD = "rounded-sm border border-sky-500/50 bg-sky-100/40 text-black outline-none focus:border-sky-600 focus:bg-white/80 disabled:opacity-60";

function FormWidget({ w, zoom, ctl }: { w: Widget; zoom: number; ctl: Ctl }) {
  const v = ctl.formValue(w.name);
  const style: CSSProperties = { position: "absolute", left: w.box.x * zoom, top: w.box.y * zoom, width: w.box.w * zoom, height: w.box.h * zoom };
  const fs = Math.max(8, Math.min(w.box.h * 0.65, 14)) * zoom;
  const cls = FORM_FIELD;
  if (w.type === "check" || w.type === "radio") {
    const on = w.type === "check" ? !!v : v === w.on;
    return (
      <button type="button" role={w.type === "check" ? "checkbox" : "radio"} aria-checked={on} aria-label={w.name} title={w.name} disabled={w.readOnly} style={style} className={cn(cls, "grid place-items-center")} onClick={() => ctl.setForm(w.name, w.type === "check" ? !on : on ? "" : (w.on ?? ""))}>
        {on && (
          <svg viewBox="0 0 16 16" className="h-[80%] w-[80%]" aria-hidden="true">
            {w.type === "check" ? <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="#111" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /> : <circle cx={8} cy={8} r={4} fill="#111" />}
          </svg>
        )}
      </button>
    );
  }
  if (w.type === "choice")
    return (
      <div style={{ ...style, fontSize: fs }} title={w.name}>
        <Select
          size="sm"
          aria-label={w.name}
          disabled={w.readOnly}
          containerClassName="block h-full w-full"
          className={cn(FORM_FIELD, "h-full w-full gap-0.5 px-1 text-[length:inherit] shadow-none touch:h-full [&>svg]:h-3 [&>svg]:w-3")}
          value={String(v ?? "")}
          options={[{ value: "", label: "" }, ...w.options.map((o) => ({ value: o.v, label: o.l }))]}
          onChange={(nv) => ctl.setForm(w.name, nv)}
        />
      </div>
    );
  if (w.multiline) return <textarea aria-label={w.name} title={w.name} disabled={w.readOnly} dir="auto" style={{ ...style, fontSize: fs, resize: "none", padding: 2 * zoom }} className={cls} value={String(v ?? "")} onChange={(e) => ctl.setForm(w.name, e.target.value)} />;
  return <input aria-label={w.name} title={w.name} disabled={w.readOnly} dir="auto" style={{ ...style, fontSize: fs, padding: `0 ${2 * zoom}px` }} className={cls} value={String(v ?? "")} onChange={(e) => ctl.setForm(w.name, e.target.value)} />;
}

function InlineText({ o, zoom, ctl }: { o: EdObj; zoom: number; ctl: Ctl }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Focus after the click that created it has finished moving focus around.
    const id = setTimeout(() => {
      el.focus({ preventScroll: true });
      el.select();
    }, 30);
    ctl.begin();
    return () => {
      clearTimeout(id);
      ctl.commit();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.id]);
  const b = norm(o);
  const size = o.size ?? 12;
  return (
    <textarea
      ref={ref}
      dir="auto"
      aria-label="Text"
      spellCheck={false}
      value={o.text ?? ""}
      onChange={(e) => ctl.patch([{ id: o.id, p: { text: e.target.value } }])}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) ctl.setEditing(null);
      }}
      onBlur={(e) => e.relatedTarget !== null || document.hasFocus() ? ctl.setEditing(null) : undefined}
      style={{
        position: "absolute",
        left: (b.x - 1) * zoom,
        top: (b.y - 1) * zoom,
        width: (b.w + 6) * zoom,
        height: (b.h + 4) * zoom,
        font: `${o.italic ? "italic " : ""}${o.bold ? 700 : 400} ${size * zoom}px ${CSS_FONT[o.font ?? "Helvetica"]}`,
        lineHeight: o.lh ?? 1.2,
        letterSpacing: o.ls ? o.ls * zoom : undefined,
        textAlign: o.align === "center" ? "center" : o.align === "end" ? "end" : "start",
        color: o.color ?? "#000",
        background: o.bg ?? "rgba(255,255,255,0.6)",
        transform: o.rot ? `rotate(${o.rot}deg)` : undefined,
        transformOrigin: `${(b.w / 2 + 1) * zoom}px ${(b.h / 2 + 1) * zoom}px`,
        padding: `${zoom}px`,
        paddingTop: Math.max(0, (ASCENT - 0.8) * size * zoom + zoom),
        overflow: "hidden",
        resize: "none",
        whiteSpace: "pre",
        outline: "1.5px solid rgb(var(--fx-brand-primary))",
        border: "none",
        zIndex: 5,
      }}
    />
  );
}

export const PageView = memo(PageViewImpl);

/** Small wrapper so the parent can render a label under each page. */
export function PageFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      {children}
      <span className="text-[11px] tabular-nums text-text-tertiary">{label}</span>
    </div>
  );
}

export const useStable = <T,>(v: T) => useMemo(() => v, [v]);
