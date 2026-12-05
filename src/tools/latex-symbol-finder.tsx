"use client";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Undo2 } from "@/components/icons";
import { CopyButton, Panel, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { classify, loadTemplates, type Stroke, type Template } from "./_latex/classifier";
import { CATS, SYMBOLS, searchSymbols, type Cat } from "./_latex/symbols";
import { MathSpan, useKatex } from "./_latex/ui";

const PKG_NOTE: Record<string, string> = { amssymb: "\\usepackage{amssymb}", amsmath: "\\usepackage{amsmath}", mathtools: "\\usepackage{mathtools}", gensymb: "\\usepackage{gensymb}", textcomp: "\\usepackage{textcomp}", eurosym: "\\usepackage{eurosym}" };

function pkgOf(cmd: string) {
  return SYMBOLS.find((s) => s.cmd === cmd)?.pkg;
}

export default function LatexSymbolFinder({ t, c }: ToolProps) {
  const k = useKatex();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const drawing = useRef<Stroke | null>(null);
  const [templates, setTemplates] = useState<Template[] | null>(null);
  const [progress, setProgress] = useState(0);
  const [loadErr, setLoadErr] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<"all" | Cat>("all");

  // Templates are built from the glyph outlines the first time someone draws.
  const ensure = () => {
    if (templates || progress > 0) return;
    setProgress(0.01);
    loadTemplates(setProgress)
      .then(setTemplates)
      .catch(() => setLoadErr(true));
  };

  const results = useMemo(() => (templates && strokes.length ? classify(strokes, templates, 12) : []), [templates, strokes]);

  // Redraw the canvas from strokes (crisp at device pixel ratio, colours from the theme).
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    const ctx = cv.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, r.width, r.height);
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = getComputedStyle(cv).color;
    for (const st of strokes) {
      ctx.beginPath();
      st.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (st.length === 1) ctx.lineTo(st[0].x + 0.1, st[0].y);
      ctx.stroke();
    }
  }, [strokes]);

  const pos = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    ensure();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = [pos(e)];
    setStrokes((s) => [...s, drawing.current!]);
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const p = pos(e);
    const last = drawing.current[drawing.current.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) < 2) return;
    drawing.current = [...drawing.current, p];
    const cur = drawing.current;
    setStrokes((s) => [...s.slice(0, -1), cur]);
  };
  const up = () => {
    drawing.current = null;
  };

  const list = useMemo(() => searchSymbols(q, cat === "all" ? SYMBOLS : SYMBOLS.filter((s) => s.cat === cat)), [q, cat]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.draw}>
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" disabled={!strokes.length} onClick={() => setStrokes((s) => s.slice(0, -1))}>
              <Undo2 size={15} aria-hidden="true" />
              {t.undo}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!strokes.length} onClick={() => setStrokes([])}>
              {c.clear}
            </Button>
          </PaneHeader>
          <canvas
            ref={canvas}
            className="block aspect-square w-full max-w-[22rem] touch-none rounded-2xl border border-border bg-surface-card text-text-primary"
            style={{ cursor: "crosshair" }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            aria-label={t.canvasLabel}
            role="img"
          />
          <p className="mt-2 text-xs text-text-tertiary">{t.drawHint}</p>
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.matches} />
          {!strokes.length && <p className="text-sm text-text-tertiary">{t.drawFirst}</p>}
          {strokes.length > 0 && !templates && !loadErr && (
            <p className="text-sm text-text-secondary" aria-live="polite">
              {fmt(t.preparing, { pct: Math.round(progress * 100) })}
            </p>
          )}
          {loadErr && <p className="text-sm text-semantic-error">{t.loadError}</p>}
          <ul className="grid gap-2" aria-live="polite">
            {results.map(({ t: tp }, i) => (
              <li key={tp.ch} className="flex items-center gap-3 rounded-xl border border-border bg-surface-card p-2">
                <span className="w-5 text-end text-xs text-text-tertiary tabular-nums">{i + 1}</span>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-section text-xl">
                  <MathSpan k={k} tex={tp.cmds[0]} />
                </span>
                <div className="min-w-0 flex-1" dir="ltr">
                  <code className="block truncate text-sm text-text-primary">{tp.cmds.join("  ")}</code>
                  {pkgOf(tp.cmds[0]) && <span className="text-xs text-text-tertiary">{PKG_NOTE[pkgOf(tp.cmds[0])!] ?? pkgOf(tp.cmds[0])}</span>}
                </div>
                <CopyButton text={tp.cmds[0]} c={c} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <SearchInput value={q} onChange={setQ} placeholder={t.searchPlaceholder} ariaLabel={t.search} />
          </div>
        </div>
        <Segmented label={t.category} value={cat} onChange={setCat} options={[{ value: "all", label: t.all }, ...CATS.map((x) => ({ value: x, label: t["cat_" + x] ?? x }))]} />
        <p className="text-xs text-text-tertiary">{fmt(t.count, { n: list.length })}</p>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((s) => (
            <li key={s.cat + s.cmd} className="flex items-center gap-3 rounded-xl border border-border p-2">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-section text-lg">{s.mode === "text" ? s.ch : <MathSpan k={k} tex={s.cmd} />}</span>
              <div className="min-w-0 flex-1" dir="ltr">
                <code className="block truncate text-sm text-text-primary">{s.cmd}</code>
                <span className="text-xs text-text-tertiary">
                  {s.ch} U+{s.ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}
                  {s.pkg ? ` · ${s.pkg}` : ""}
                  {s.mode === "text" ? ` · ${t.textMode}` : ""}
                </span>
              </div>
              <CopyButton text={s.cmd} c={c} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
