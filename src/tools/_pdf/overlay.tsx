"use client";
// Page overlay editor shared by the annotate, sign, edit and redact tools.
// Objects live in visual page points (page as displayed, origin top-left, scale 1).
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PDFDocument, PDFImage } from "pdf-lib";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { canvasBlob, loadPdfLib, pageFrame, toUser, type PdfjsDoc } from "./core";
import { drawImageV, drawPolylineV, drawRectV, embedImage, textPainter, type FontFamily } from "./draw";

export type Role = "highlight" | "redact" | "whiteout" | "box" | "underline" | "strike" | "ink" | "line" | "sign";
export type Obj = {
  id: string;
  page: number;
  kind: "rect" | "line" | "path" | "text" | "image" | "note";
  x: number;
  y: number;
  w: number;
  h: number;
  role?: Role;
  fill?: string;
  stroke?: string;
  color?: string;
  width?: number;
  opacity?: number;
  pts?: number[];
  text?: string;
  size?: number;
  font?: FontFamily;
  bold?: boolean;
  src?: string;
};

export type Mode = "select" | "drag" | "line" | "click" | "pen";
export type Geom = { x: number; y: number; w: number; h: number; x1: number; y1: number; x2: number; y2: number; pts?: number[] };

let seq = 0;
export const oid = () => `o${Date.now().toString(36)}${++seq}`;

const CSS_FONT: Record<FontFamily, string> = { Helvetica: "Helvetica, Arial, sans-serif", Times: '"Times New Roman", Times, serif', Courier: '"Courier New", Courier, monospace' };
let mctx: CanvasRenderingContext2D | null = null;
/** Size of a (multi-line) text object in points. */
export function measureText(text: string, size: number, font: FontFamily = "Helvetica", bold = false) {
  mctx ??= document.createElement("canvas").getContext("2d")!;
  mctx.font = `${bold ? "bold " : ""}${size}px ${CSS_FONT[font]}`;
  const lines = text.split("\n");
  return { w: Math.max(4, ...lines.map((l) => mctx!.measureText(l).width)), h: size * (1 + 1.25 * (lines.length - 1)) };
}

/** Normalise box to positive width/height. */
const norm = (o: Obj) => ({ x: Math.min(o.x, o.x + o.w), y: Math.min(o.y, o.y + o.h), w: Math.abs(o.w), h: Math.abs(o.h) });

function ObjShape({ o, selected }: { o: Obj; selected: boolean }) {
  const b = norm(o);
  const common = { "data-id": o.id, style: { cursor: "move" } } as const;
  let el: ReactNode = null;
  if (o.kind === "rect")
    el = <rect {...common} x={b.x} y={b.y} width={b.w} height={b.h} fill={o.fill ?? "none"} stroke={o.stroke ?? "none"} strokeWidth={o.width ?? 1} opacity={o.opacity ?? 1} style={{ cursor: "move", mixBlendMode: o.role === "highlight" ? "multiply" : undefined }} />;
  else if (o.kind === "line")
    el = (
      <>
        <line x1={o.x} y1={o.y} x2={o.x + o.w} y2={o.y + o.h} stroke="transparent" strokeWidth={Math.max(10, (o.width ?? 1) + 8)} {...common} />
        <line x1={o.x} y1={o.y} x2={o.x + o.w} y2={o.y + o.h} stroke={o.color} strokeWidth={o.width ?? 1} strokeLinecap="round" opacity={o.opacity ?? 1} pointerEvents="none" />
      </>
    );
  else if (o.kind === "path") {
    const d = (o.pts ?? []).reduce((s, v, i) => s + (i % 2 ? `,${v + o.y}` : `${i ? " L" : "M"}${v + o.x}`), "");
    el = (
      <>
        <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(10, (o.width ?? 2) + 8)} {...common} />
        <path d={d} fill="none" stroke={o.color} strokeWidth={o.width ?? 2} strokeLinecap="round" strokeLinejoin="round" opacity={o.opacity ?? 1} pointerEvents="none" />
      </>
    );
  } else if (o.kind === "text") {
    const lines = (o.text ?? "").split("\n");
    el = (
      <text {...common} x={o.x} y={o.y} fill={o.color ?? "#000"} fontSize={o.size} fontFamily={CSS_FONT[o.font ?? "Helvetica"]} fontWeight={o.bold ? 700 : 400} opacity={o.opacity ?? 1} style={{ cursor: "move", userSelect: "none", whiteSpace: "pre" }}>
        {lines.map((l, i) => (
          <tspan key={i} x={o.x} dy={i === 0 ? (o.size ?? 12) * 0.8 : (o.size ?? 12) * 1.25}>
            {l || " "}
          </tspan>
        ))}
      </text>
    );
  } else if (o.kind === "image") el = <image {...common} href={o.src} x={b.x} y={b.y} width={b.w} height={b.h} preserveAspectRatio="none" opacity={o.opacity ?? 1} />;
  else if (o.kind === "note")
    el = (
      <g {...common}>
        <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={2} fill={o.color ?? "#facc15"} stroke="#00000055" strokeWidth={0.75} />
        <path d={`M${o.x + o.w * 0.22} ${o.y + o.h * 0.35} h${o.w * 0.56} M${o.x + o.w * 0.22} ${o.y + o.h * 0.55} h${o.w * 0.4}`} stroke="#00000099" strokeWidth={1.2} />
      </g>
    );
  return (
    <g>
      {el}
      {selected && <rect x={b.x - 2} y={b.y - 2} width={b.w + 4} height={b.h + 4} fill="none" stroke="rgb(var(--fx-brand-primary))" strokeWidth={1} strokeDasharray="4 3" pointerEvents="none" />}
    </g>
  );
}

/** Bounding box used for hit-testing / moving / selection outline. */
export function bbox(o: Obj) {
  if (o.kind === "path" && o.pts) {
    const xs = o.pts.filter((_, i) => i % 2 === 0).map((v) => v + o.x),
      ys = o.pts.filter((_, i) => i % 2 === 1).map((v) => v + o.y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }
  return norm(o);
}

export function OverlayPage({
  doc,
  page,
  objs,
  selected,
  onSelect,
  onChange,
  onAdd,
  mode,
  create,
  preview,
  lockAspect,
}: {
  doc: PdfjsDoc;
  page: number;
  objs: Obj[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (id: string, patch: Partial<Obj>) => void;
  onAdd: (o: Obj) => void;
  mode: Mode;
  create: (g: Geom) => Obj | null;
  /** Style for the rubber-band preview while dragging. */
  preview?: { color?: string; fill?: string; opacity?: number; width?: number };
  lockAspect?: (o: Obj) => boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [avail, setAvail] = useState(800);
  const [draft, setDraft] = useState<Geom | null>(null);
  const act = useRef<{ type: "move" | "resize" | "draw" | "pen"; id?: string; sx: number; sy: number; o?: Obj; pts?: number[] } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = size ? Math.min(avail / size.w, 2.5) : 1;

  useEffect(() => {
    let live = true;
    let task: { cancel(): void; promise: Promise<unknown> } | null = null;
    (async () => {
      const p = await doc.getPage(page + 1);
      const base = p.getViewport({ scale: 1 });
      if (!live) return;
      setSize({ w: base.width, h: base.height });
      const s = Math.min(avail / base.width, 2.5);
      const vp = p.getViewport({ scale: s });
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 2.5);
      const cv = canvas.current;
      if (!cv) return;
      cv.width = Math.floor(vp.width * dpr);
      cv.height = Math.floor(vp.height * dpr);
      const ctx = cv.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, cv.width, cv.height);
      task = p.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      await task.promise.catch(() => undefined);
    })();
    return () => {
      live = false;
      task?.cancel();
    };
  }, [doc, page, avail]);

  const pt = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const geom = (a: { x: number; y: number }, b: { x: number; y: number }): Geom => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), x1: a.x, y1: a.y, x2: b.x, y2: b.y });

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const p = pt(e);
    const target = e.target as Element;
    const handle = target.getAttribute("data-handle");
    const id = target.closest("[data-id]")?.getAttribute("data-id");
    if (handle && selected) {
      const o = objs.find((x) => x.id === selected)!;
      act.current = { type: "resize", id: selected, sx: p.x, sy: p.y, o };
    } else if (id && (mode === "select" || mode === "click")) {
      onSelect(id);
      act.current = { type: "move", id, sx: p.x, sy: p.y, o: objs.find((x) => x.id === id) };
    } else if (mode === "pen") {
      act.current = { type: "pen", sx: p.x, sy: p.y, pts: [p.x, p.y] };
      setDraft({ ...geom(p, p), pts: [p.x, p.y] });
    } else if (mode === "drag" || mode === "line") {
      act.current = { type: "draw", sx: p.x, sy: p.y };
      setDraft(geom(p, p));
    } else if (mode === "click") {
      const o = create(geom(p, p));
      if (o) {
        onAdd(o);
        onSelect(o.id);
      }
      return;
    } else {
      onSelect(null);
      return;
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const moveEv = (e: React.PointerEvent) => {
    const a = act.current;
    if (!a || !size) return;
    const p = pt(e);
    const dx = p.x - a.sx,
      dy = p.y - a.sy;
    if (a.type === "move" && a.o) onChange(a.id!, { x: a.o.x + dx, y: a.o.y + dy });
    else if (a.type === "resize" && a.o) {
      let w = Math.max(4, a.o.w + dx),
        h = Math.max(4, a.o.h + dy);
      if (lockAspect?.(a.o) && a.o.w && a.o.h) h = (w * a.o.h) / a.o.w;
      const patch: Partial<Obj> = { w, h };
      if (a.o.kind === "text" && a.o.size) {
        patch.size = Math.max(4, (a.o.size * h) / a.o.h);
        w = a.o.w * (patch.size / a.o.size);
        patch.w = w;
      }
      onChange(a.id!, patch);
    } else if (a.type === "draw") setDraft(geom({ x: a.sx, y: a.sy }, p));
    else if (a.type === "pen" && a.pts) {
      a.pts.push(p.x, p.y);
      setDraft({ ...geom({ x: a.sx, y: a.sy }, p), pts: [...a.pts] });
    }
  };
  const up = () => {
    const a = act.current;
    act.current = null;
    if (!a) return;
    if ((a.type === "draw" || a.type === "pen") && draft) {
      const o = create(draft);
      if (o) onAdd(o);
    }
    setDraft(null);
  };

  const sel = objs.find((o) => o.id === selected);
  const sb = sel ? bbox(sel) : null;
  const resizable = sel && sel.kind !== "line" && sel.kind !== "path";
  return (
    <div ref={wrap} className="w-full">
      <div className="relative mx-auto bg-white shadow-card" style={{ width: size ? size.w * scale : "100%", height: size ? size.h * scale : 400 }}>
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
        {size && (
          <svg
            ref={svg}
            viewBox={`0 0 ${size.w} ${size.h}`}
            className={cn("absolute inset-0 h-full w-full touch-none select-none", mode === "select" ? "cursor-default" : "cursor-crosshair")}
            onPointerDown={down}
            onPointerMove={moveEv}
            onPointerUp={up}
            onPointerCancel={up}
          >
            {objs.map((o) => (
              <ObjShape key={o.id} o={o} selected={o.id === selected} />
            ))}
            {sb && resizable && <rect data-handle="se" x={sb.x + sb.w - 4} y={sb.y + sb.h - 4} width={9} height={9} rx={2} fill="rgb(var(--fx-brand-primary))" stroke="#fff" strokeWidth={1} style={{ cursor: "nwse-resize" }} />}
            {draft && !draft.pts && mode === "line" && <line x1={draft.x1} y1={draft.y1} x2={draft.x2} y2={draft.y2} stroke={preview?.color ?? "#000"} strokeWidth={preview?.width ?? 2} opacity={preview?.opacity ?? 1} strokeLinecap="round" />}
            {draft && !draft.pts && mode === "drag" && <rect x={draft.x} y={draft.y} width={draft.w} height={draft.h} fill={preview?.fill ?? "none"} stroke={preview?.color ?? "rgb(var(--fx-brand-primary))"} strokeWidth={preview?.width ?? 1} opacity={preview?.opacity ?? 0.6} strokeDasharray={preview?.fill ? undefined : "4 3"} />}
            {draft?.pts && <polyline points={draft.pts.join(" ")} fill="none" stroke={preview?.color ?? "#000"} strokeWidth={preview?.width ?? 2} opacity={preview?.opacity ?? 1} strokeLinecap="round" strokeLinejoin="round" />}
          </svg>
        )}
      </div>
    </div>
  );
}

/** Page navigator + page editor + Delete-key handling. */
export function OverlayShell({ page, setPage, total, t, children, selected, onDelete, onDeselect, side }: { page: number; setPage: (n: number) => void; total: number; t: Record<string, string>; children: ReactNode; selected: string | null; onDelete: () => void; onDeselect: () => void; side?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selected) {
        e.preventDefault();
        onDelete();
      } else if (e.key === "Escape") onDeselect();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [selected, onDelete, onDeselect]);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-3">
        <div className="flex items-center justify-center gap-2">
          <IconButton label={t.prevPage} variant="secondary" size="sm" className="rtl:rotate-180" disabled={page <= 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft aria-hidden="true" />
          </IconButton>
          <span className="text-sm text-text-secondary tabular-nums">{fmt(t.pageOf, { n: page + 1, total })}</span>
          <IconButton label={t.nextPage} variant="secondary" size="sm" className="rtl:rotate-180" disabled={page >= total - 1} onClick={() => setPage(page + 1)}>
            <ChevronRight aria-hidden="true" />
          </IconButton>
        </div>
        <div className="rounded-2xl border border-border bg-surface-section p-3">{children}</div>
      </div>
      {side && <div className="space-y-4 self-start lg:sticky lg:top-20">{side}</div>}
    </div>
  );
}

/** Draw overlay objects onto a pdf-lib document. Notes become real comment annotations. */
export async function applyObjects(doc: PDFDocument, objs: Obj[], skipRoles: Role[] = []) {
  const { PDFName, PDFString, PDFHexString, PDFNumber } = await loadPdfLib();
  const painters = new Map<string, Awaited<ReturnType<typeof textPainter>>>();
  const images = new Map<string, PDFImage>();
  const pages = doc.getPages();
  for (const o of objs) {
    if (o.role && skipRoles.includes(o.role)) continue;
    const page = pages[o.page];
    if (!page) continue;
    const b = norm(o);
    if (o.kind === "rect") await drawRectV(page, b.x, b.y, b.w, b.h, { fill: o.fill, stroke: o.stroke, strokeWidth: o.width, opacity: o.opacity, multiply: o.role === "highlight" });
    else if (o.kind === "line") await drawPolylineV(page, [o.x, o.y, o.x + o.w, o.y + o.h], { color: o.color ?? "#000000", width: o.width ?? 1, opacity: o.opacity });
    else if (o.kind === "path" && o.pts)
      await drawPolylineV(
        page,
        o.pts.map((v, i) => v + (i % 2 ? o.y : o.x)),
        { color: o.color ?? "#000000", width: o.width ?? 2, opacity: o.opacity },
      );
    else if (o.kind === "text" && o.text) {
      const key = `${o.font ?? "Helvetica"}|${o.bold ? 1 : 0}`;
      let p = painters.get(key);
      if (!p) painters.set(key, (p = await textPainter(doc, o.font ?? "Helvetica", !!o.bold)));
      const size = o.size ?? 12;
      for (const [i, line] of o.text.split("\n").entries()) await p.draw(page, line, { x: o.x, y: o.y + i * size * 1.25, size, color: o.color, opacity: o.opacity });
    } else if (o.kind === "image" && o.src) {
      let img = images.get(o.src);
      if (!img) images.set(o.src, (img = await embedImage(doc, o.src)));
      await drawImageV(page, img, b.x, b.y, b.w, b.h, o.opacity ?? 1);
    } else if (o.kind === "note") {
      const a = toUser(page, o.x, o.y),
        c = toUser(page, o.x + 20, o.y + 20);
      const [r, g, bl] = (o.color ?? "#facc15").match(/[0-9a-f]{2}/gi)!.map((h) => parseInt(h, 16) / 255);
      const annot = doc.context.obj({
        Type: "Annot",
        Subtype: "Text",
        Rect: [Math.min(a.x, c.x), Math.min(a.y, c.y), Math.max(a.x, c.x), Math.max(a.y, c.y)],
        Name: "Comment",
        C: [r, g, bl],
        F: 4,
        Open: false,
      });
      annot.set(PDFName.of("Contents"), PDFHexString.fromText(o.text ?? ""));
      annot.set(PDFName.of("M"), PDFString.fromDate(new Date()));
      annot.set(PDFName.of("CA"), PDFNumber.of(1));
      page.node.addAnnot(doc.context.register(annot));
    }
  }
}

/**
 * Securely redact: every page with redaction boxes is replaced by a flat image of itself with the
 * boxes burned in, so the covered text, images and vectors are gone from the file.
 */
export async function burnRedactions(doc: PDFDocument, pdfjsDoc: PdfjsDoc, boxes: Obj[], o: { dpi: number; color: string; pages?: number[] }) {
  const byPage = new Map<number, Obj[]>();
  for (const b of boxes) byPage.set(b.page, [...(byPage.get(b.page) ?? []), b]);
  for (const p of o.pages ?? []) if (!byPage.has(p)) byPage.set(p, []);
  for (const [idx, list] of [...byPage.entries()].sort((a, b) => a[0] - b[0])) {
    const page = await pdfjsDoc.getPage(idx + 1);
    const s = o.dpi / 72;
    const vp = page.getViewport({ scale: s });
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(vp.width);
    cv.height = Math.ceil(vp.height);
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    ctx.fillStyle = o.color;
    for (const b of list) {
      const n = norm(b);
      ctx.fillRect(Math.floor(n.x * s) - 1, Math.floor(n.y * s) - 1, Math.ceil(n.w * s) + 2, Math.ceil(n.h * s) + 2);
    }
    page.cleanup();
    const jpg = new Uint8Array(await (await canvasBlob(cv, "image/jpeg", 0.92)).arrayBuffer());
    const img = await doc.embedJpg(jpg);
    const old = doc.getPage(idx);
    const { width, height } = pageFrame(old);
    const np = doc.insertPage(idx, [width, height]);
    np.drawImage(img, { x: 0, y: 0, width, height });
    doc.removePage(idx + 1);
    cv.width = cv.height = 0;
  }
}


/** Objects state with selection, undo and per-page helpers. */
export function useObjects() {
  const [objs, setObjsRaw] = useState<Obj[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const history = useRef<Obj[][]>([]);
  const setObjs = (f: (o: Obj[]) => Obj[], record = true) =>
    setObjsRaw((cur) => {
      if (record) history.current = [...history.current.slice(-49), cur];
      return f(cur);
    });
  const add = (o: Obj) => setObjs((x) => [...x, o]);
  // Moves and resizes come in a stream of events; only the first of a burst is recorded for undo.
  const last = useRef(0);
  const change = (id: string, patch: Partial<Obj>) => {
    const now = Date.now();
    const rec = now - last.current > 400;
    last.current = now;
    setObjs((x) => x.map((o) => (o.id === id ? { ...o, ...patch } : o)), rec);
  };
  const remove = (id = selected) => {
    if (!id) return;
    setObjs((x) => x.filter((o) => o.id !== id));
    setSelected(null);
  };
  const undo = () => {
    const prev = history.current.pop();
    if (prev) setObjsRaw(prev);
    setSelected(null);
  };
  const clear = () => {
    setObjs(() => []);
    setSelected(null);
  };
  return { objs, setObjs, selected, setSelected, add, change, remove, undo, clear, canUndo: history.current.length > 0, sel: objs.find((o) => o.id === selected) ?? null };
}
