"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, EyeOff, Hash, MousePointer, PenLine, Redo2, Square, Trash2, Type, Undo2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { baseName, FileDrop, fmt, type ToolProps } from "./kit";
import { PngActions, Sl, canvasBlob, fileImage } from "./_creator/ui";
import { SANS, rr } from "./_creator/draw";

type Kind = "arrow" | "box" | "step" | "text" | "highlight" | "blur";
type Tool = Kind | "select";
type Shape = { id: number; kind: Kind; x1: number; y1: number; x2: number; y2: number; color: string; w: number; text?: string; n?: number };
type Src = { img: CanvasImageSource; w: number; h: number; name: string };

const COLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#a855f7", "#111827", "#ffffff"];

function k(src: Src) {
  return Math.max(1, Math.max(src.w, src.h) / 1000);
}
function textBox(ctx: CanvasRenderingContext2D, s: Shape, kk: number) {
  const fs = (12 + s.w * 2.5) * kk;
  ctx.font = `600 ${fs}px ${SANS}`;
  const tw = ctx.measureText(s.text || " ").width;
  return { fs, x: s.x1, y: s.y1, w: tw + fs * 0.9, h: fs * 1.6 };
}
function bbox(ctx: CanvasRenderingContext2D, s: Shape, kk: number) {
  if (s.kind === "text") return textBox(ctx, s, kk);
  if (s.kind === "step") {
    const r = (12 + s.w * 1.6) * kk;
    return { x: s.x1 - r, y: s.y1 - r, w: r * 2, h: r * 2 };
  }
  const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2);
  return { x, y, w: Math.abs(s.x2 - s.x1), h: Math.abs(s.y2 - s.y1) };
}

function drawShape(ctx: CanvasRenderingContext2D, s: Shape, src: Src, kk: number) {
  const lw = s.w * kk;
  ctx.save();
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (s.kind === "arrow") {
    const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    const head = Math.max(lw * 3.2, 12 * kk);
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 4 * kk;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    const back = Math.max(0, len - head * 0.8);
    ctx.lineTo(s.x1 + Math.cos(ang) * back, s.y1 + Math.sin(ang) * back);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s.x2, s.y2);
    ctx.lineTo(s.x2 - head * Math.cos(ang - 0.45), s.y2 - head * Math.sin(ang - 0.45));
    ctx.lineTo(s.x2 - head * Math.cos(ang + 0.45), s.y2 - head * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
  } else if (s.kind === "box") {
    const b = bbox(ctx, s, kk);
    ctx.shadowColor = "rgba(0,0,0,0.2)";
    ctx.shadowBlur = 4 * kk;
    rr(ctx, b.x, b.y, b.w, b.h, 6 * kk);
    ctx.stroke();
  } else if (s.kind === "highlight") {
    const b = bbox(ctx, s, kk);
    ctx.globalAlpha = 0.38;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillRect(b.x, b.y, b.w, b.h);
  } else if (s.kind === "blur") {
    const b = bbox(ctx, s, kk);
    if (b.w > 2 && b.h > 2) {
      // Pixelate the region of the original image (works in every browser, unlike ctx.filter).
      const cell = Math.max(6, 10 * kk);
      const sw = Math.max(1, Math.round(b.w / cell)), sh = Math.max(1, Math.round(b.h / cell));
      const tmp = document.createElement("canvas");
      tmp.width = sw;
      tmp.height = sh;
      const tc = tmp.getContext("2d")!;
      tc.drawImage(src.img, b.x, b.y, b.w, b.h, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, sw, sh, b.x, b.y, b.w, b.h);
    }
  } else if (s.kind === "step") {
    const r = (12 + s.w * 1.6) * kk;
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 5 * kk;
    ctx.beginPath();
    ctx.arc(s.x1, s.y1, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = Math.max(2, r * 0.14);
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = s.color === "#ffffff" ? "#111827" : "#ffffff";
    ctx.font = `700 ${r * 1.05}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(s.n ?? 1), s.x1, s.y1 + r * 0.05);
  } else if (s.kind === "text") {
    const b = textBox(ctx, s, kk);
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 4 * kk;
    rr(ctx, b.x, b.y, b.w, b.h, b.fs * 0.3);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = s.color === "#ffffff" || s.color === "#eab308" ? "#111827" : "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(s.text || "", b.x + b.fs * 0.45, b.y + b.h / 2 + b.fs * 0.04);
  }
  ctx.restore();
}

function compose(src: Src, shapes: Shape[], sel?: number | null) {
  const cv = document.createElement("canvas");
  cv.width = src.w;
  cv.height = src.h;
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(src.img, 0, 0, src.w, src.h);
  const kk = k(src);
  for (const s of shapes) drawShape(ctx, s, src, kk);
  const cur = shapes.find((s) => s.id === sel);
  if (cur) {
    const b = bbox(ctx, cur, kk);
    const p = 6 * kk;
    ctx.save();
    ctx.setLineDash([6 * kk, 4 * kk]);
    ctx.lineWidth = 1.5 * kk;
    ctx.strokeStyle = "#3b82f6";
    ctx.strokeRect(b.x - p, b.y - p, b.w + p * 2, b.h + p * 2);
    ctx.restore();
  }
  return cv;
}

/** A sample "app screenshot" so the editor is not empty on first visit. */
function sampleSrc(t: Record<string, string>): Src {
  const W = 1200, H = 720;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const c = cv.getContext("2d")!;
  c.fillStyle = "#f8fafc";
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, 220, H);
  c.fillStyle = "#e2e8f0";
  c.fillRect(220, 0, 1, H);
  c.fillRect(220, 64, W - 220, 1);
  c.fillStyle = "#6366f1";
  rr(c, 24, 20, 28, 28, 8);
  c.fill();
  c.fillStyle = "#0f172a";
  c.font = `700 17px ${SANS}`;
  c.textBaseline = "middle";
  c.fillText("Acme", 62, 35);
  const nav = [t.sNav1, t.sNav2, t.sNav3, t.sNav4];
  nav.forEach((n, i) => {
    if (i === 0) {
      c.fillStyle = "#eef2ff";
      rr(c, 12, 84 + i * 44, 196, 36, 8);
      c.fill();
    }
    c.fillStyle = i === 0 ? "#4338ca" : "#475569";
    c.font = `${i === 0 ? 600 : 500} 15px ${SANS}`;
    c.fillText(n, 28, 102 + i * 44);
  });
  c.fillStyle = "#0f172a";
  c.font = `700 22px ${SANS}`;
  c.fillText(t.sTitle, 252, 33);
  const cards = [
    [t.sCard1, "12,480"],
    [t.sCard2, "3.2%"],
    [t.sCard3, "$48.9K"],
  ];
  cards.forEach(([label, val], i) => {
    const x = 252 + i * 306;
    c.fillStyle = "#ffffff";
    rr(c, x, 96, 284, 120, 12);
    c.fill();
    c.strokeStyle = "#e2e8f0";
    c.stroke();
    c.fillStyle = "#64748b";
    c.font = `500 14px ${SANS}`;
    c.fillText(label, x + 20, 126);
    c.fillStyle = "#0f172a";
    c.font = `700 30px ${SANS}`;
    c.fillText(val, x + 20, 172);
  });
  c.fillStyle = "#ffffff";
  rr(c, 252, 240, 896, 420, 12);
  c.fill();
  c.strokeStyle = "#e2e8f0";
  c.stroke();
  c.strokeStyle = "#6366f1";
  c.lineWidth = 3;
  c.beginPath();
  [80, 120, 100, 170, 150, 210, 190, 260, 240, 300, 280, 330].forEach((v, i) => {
    const x = 290 + i * 74, y = 620 - v;
    if (i) c.lineTo(x, y);
    else c.moveTo(x, y);
  });
  c.stroke();
  c.fillStyle = "#6366f1";
  rr(c, W - 172, 16, 140, 34, 8);
  c.fill();
  c.fillStyle = "#ffffff";
  c.font = `600 14px ${SANS}`;
  c.textAlign = "center";
  c.fillText(t.sButton, W - 102, 34);
  return { img: cv, w: W, h: H, name: "screenshot.png" };
}

let nextId = 1;

export default function ScreenshotAnnotator({ t, c }: ToolProps) {
  const [src, setSrc] = useState<Src | null>(null);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [past, setPast] = useState<Shape[][]>([]);
  const [future, setFuture] = useState<Shape[][]>([]);
  const [tool, setTool] = useState<Tool>("arrow");
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(5);
  const [text, setText] = useState(t.defaultText);
  const [sel, setSel] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const live = useRef<Shape[]>([]);
  live.current = shapes;
  const drag = useRef<{ id: number; mode: "draw" | "move"; ox: number; oy: number; start: Shape[] } | null>(null);

  // Sample on first load, with a few annotations already placed.
  useEffect(() => {
    const s = sampleSrc(t);
    setSrc(s);
    setShapes([
      { id: nextId++, kind: "box", x1: 552, y1: 88, x2: 844, y2: 224, color: "#ef4444", w: 5 },
      { id: nextId++, kind: "arrow", x1: 760, y1: 40, x2: 1010, y2: 34, color: "#ef4444", w: 5 },
      { id: nextId++, kind: "step", x1: 728, y1: 40, x2: 728, y2: 40, color: "#3b82f6", w: 5, n: 1 },
      { id: nextId++, kind: "text", x1: 846, y1: 250, x2: 846, y2: 250, color: "#111827", w: 5, text: t.sampleNote },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redraw.
  useEffect(() => {
    const cv = view.current;
    if (!cv || !src) return;
    const out = compose(src, shapes, sel);
    cv.width = out.width;
    cv.height = out.height;
    cv.getContext("2d")!.drawImage(out, 0, 0);
  }, [src, shapes, sel]);

  const commit = useCallback((next: Shape[], prev: Shape[]) => {
    setPast((p) => [...p.slice(-99), prev]);
    setFuture([]);
    setShapes(next);
  }, []);
  const undo = useCallback(() => {
    if (!past.length) return;
    setFuture([shapes, ...future]);
    setShapes(past[past.length - 1]);
    setPast(past.slice(0, -1));
    setSel(null);
  }, [past, future, shapes]);
  const redo = useCallback(() => {
    if (!future.length) return;
    setPast([...past, shapes]);
    setShapes(future[0]);
    setFuture(future.slice(1));
    setSel(null);
  }, [past, future, shapes]);
  const removeSel = useCallback(() => {
    if (sel == null) return;
    commit(
      shapes.filter((s) => s.id !== sel),
      shapes,
    );
    setSel(null);
  }, [sel, shapes, commit]);

  const load = useCallback(
    async (file: File) => {
      setErr(null);
      try {
        const img = await fileImage(file);
        const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        setSrc({ img, w, h, name: file.name || "screenshot.png" });
        setShapes([]);
        setPast([]);
        setFuture([]);
        setSel(null);
      } catch {
        setErr(t.badImage);
      }
    },
    [t.badImage],
  );

  // Paste an image from the clipboard; keyboard shortcuts.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        load(f);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && /INPUT|TEXTAREA/.test(el.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && sel != null) {
        e.preventDefault();
        removeSel();
      }
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("keydown", onKey);
    };
  }, [load, undo, redo, removeSel, sel]);

  const pt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * e.currentTarget.width) / r.width, y: ((e.clientY - r.top) * e.currentTarget.height) / r.height };
  };
  const hit = (x: number, y: number) => {
    if (!src) return null;
    const ctx = document.createElement("canvas").getContext("2d")!;
    const kk = k(src);
    for (let i = shapes.length - 1; i >= 0; i--) {
      const b = bbox(ctx, shapes[i], kk);
      const p = 10 * kk;
      if (x >= b.x - p && x <= b.x + b.w + p && y >= b.y - p && y <= b.y + b.h + p) return shapes[i];
    }
    return null;
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!src) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = pt(e);
    if (tool === "select") {
      const s = hit(x, y);
      setSel(s?.id ?? null);
      if (s) drag.current = { id: s.id, mode: "move", ox: x, oy: y, start: live.current };
      return;
    }
    const id = nextId++;
    const steps = live.current.filter((s) => s.kind === "step").length;
    const s: Shape = { id, kind: tool, x1: x, y1: y, x2: x, y2: y, color, w: width, text: tool === "text" ? text || t.defaultText : undefined, n: tool === "step" ? steps + 1 : undefined };
    drag.current = { id, mode: "draw", ox: x, oy: y, start: live.current };
    setSel(null);
    live.current = [...live.current, s];
    setShapes(live.current);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const { x, y } = pt(e);
    const next = live.current.map((s) => {
        if (s.id !== d.id) return s;
        if (d.mode === "move") {
          const orig = d.start.find((o) => o.id === s.id)!;
          const dx = x - d.ox, dy = y - d.oy;
          return { ...s, x1: orig.x1 + dx, y1: orig.y1 + dy, x2: orig.x2 + dx, y2: orig.y2 + dy };
        }
        if (s.kind === "step" || s.kind === "text") return { ...s, x1: x, y1: y, x2: x, y2: y };
        return { ...s, x2: x, y2: y };
      });
    live.current = next;
    setShapes(next);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const s = live.current.find((o) => o.id === d.id);
    if (!s) return;
    // Drop accidental clicks for drag shapes.
    const tiny = (s.kind === "arrow" || s.kind === "box" || s.kind === "highlight" || s.kind === "blur") && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 4;
    if (d.mode === "draw" && tiny) return setShapes(d.start);
    const orig = d.start.find((o) => o.id === s.id);
    if (d.mode === "move" && orig && orig.x1 === s.x1 && orig.y1 === s.y1) return;
    setPast([...past.slice(-99), d.start]);
    setFuture([]);
    if (d.mode === "draw" && (s.kind === "text" || s.kind === "step")) setSel(null);
  };
  const tools: { id: Tool; icon: typeof ArrowUpRight; label: string }[] = [
    { id: "select", icon: MousePointer, label: t.select },
    { id: "arrow", icon: ArrowUpRight, label: t.arrow },
    { id: "box", icon: Square, label: t.box },
    { id: "step", icon: Hash, label: t.step },
    { id: "text", icon: Type, label: t.text },
    { id: "highlight", icon: PenLine, label: t.highlight },
    { id: "blur", icon: EyeOff, label: t.blur },
  ];
  const fileName = src ? `${baseName(src.name)}-annotated.png` : "annotated.png";

  return (
    <div className="space-y-4">
      <div>
        <FileDrop c={c} accept="image/*" onFiles={(f) => load(f[0])} hint={t.dropHint} compact />
        {err && (
          <p role="alert" className="mt-2 text-sm text-semantic-error">
            {err}
          </p>
        )}
      </div>
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label={t.tools}>
          {tools.map(({ id, icon: Icon, label }) => (
            <Button key={id} type="button" size="sm" variant={tool === id ? "primary" : "secondary"} aria-pressed={tool === id} className="gap-1.5" onClick={() => setTool(id)}>
              <Icon size={15} aria-hidden="true" />
              {label}
            </Button>
          ))}
          <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
          <IconButton label={t.undo} size="sm" variant="ghost" disabled={!past.length} onClick={undo}>
            <Undo2 size={15} aria-hidden="true" />
          </IconButton>
          <IconButton label={t.redo} size="sm" variant="ghost" disabled={!future.length} onClick={redo}>
            <Redo2 size={15} aria-hidden="true" />
          </IconButton>
          <IconButton label={t.deleteSelected} size="sm" variant="ghost" disabled={sel == null} onClick={removeSel}>
            <Trash2 size={15} aria-hidden="true" />
          </IconButton>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <span className="label">{t.color}</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t.color}>
              {COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  role="radio"
                  aria-checked={color === col}
                  aria-label={col}
                  onClick={() => {
                    setColor(col);
                    if (sel != null) commit(shapes.map((s) => (s.id === sel ? { ...s, color: col } : s)), shapes);
                  }}
                  className={cn("h-8 w-8 rounded-full border-2 shadow-xs", color === col ? "border-brand-primary" : "border-border")}
                  style={{ background: col }}
                />
              ))}
            </div>
          </div>
          <Sl label={t.size} v={width} set={setWidth} min={2} max={14} className="w-48" />
          {tool === "text" && (
            <div className="w-64 max-w-full">
              <Input label={t.textToAdd} value={text} onChange={(e) => setText(e.target.value)} dir="auto" />
            </div>
          )}
        </div>
        <p className="text-xs text-text-tertiary">{t.hint}</p>
      </div>
      {src && (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface-section p-2 sm:p-3">
          <canvas
            ref={view}
            role="img"
            aria-label={t.previewAlt}
            className={cn("mx-auto block h-auto max-h-[75vh] max-w-full touch-none select-none", tool === "select" ? "cursor-default" : "cursor-crosshair")}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          />
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        {src && <PngActions make={() => canvasBlob(compose(src, shapes))} filename={fileName} t={t} c={c} />}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={!shapes.length} onClick={() => (commit([], shapes), setSel(null))}>
            {t.clearAll}
          </Button>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {fmt(t.count, { n: shapes.length })}
      </p>
    </div>
  );
}
