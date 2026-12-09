"use client";
import { useState } from "react";
import { Download, MessageSquare, MousePointer, PenLine, Square, ToolPdfHighlighter, Strikethrough, Trash2, Type, Underline, Undo2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { ErrorText, Field, baseName, fmt, type ToolProps, useResultCard } from "./kit";
import { openPdfLib, pdfBlob } from "./_pdf/core";
import { OverlayPage, OverlayShell, applyObjects, measureText, oid, useObjects, type Geom, type Mode, type Obj } from "./_pdf/overlay";
import { usePdfjs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

type Tool = "select" | "highlight" | "underline" | "strike" | "pen" | "box" | "text" | "note";
const MODES: Record<Tool, Mode> = { select: "select", highlight: "drag", underline: "line", strike: "line", pen: "pen", box: "drag", text: "click", note: "click" };
const SWATCHES = ["#facc15", "#4ade80", "#38bdf8", "#f472b6", "#ef4444", "#000000"];

export default function PdfAnnotate({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const { doc } = usePdfjs(pdf.bytes);
  const o = useObjects();
  const [page, setPage] = useState(0);
  const [tool, setTool] = useState<Tool>("highlight");
  const [color, setColor] = useState("#facc15");
  const [width, setWidth] = useState(2);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const create = (g: Geom): Obj | null => {
    const base = { id: oid(), page };
    if (tool === "highlight") return g.w > 3 && g.h > 3 ? { ...base, kind: "rect", role: "highlight", x: g.x, y: g.y, w: g.w, h: g.h, fill: color, opacity: 0.4 } : null;
    if (tool === "box") return g.w > 3 && g.h > 3 ? { ...base, kind: "rect", role: "box", x: g.x, y: g.y, w: g.w, h: g.h, stroke: color, width } : null;
    if (tool === "underline" || tool === "strike") return Math.abs(g.x2 - g.x1) > 3 ? { ...base, kind: "line", role: tool, x: g.x1, y: g.y1, w: g.x2 - g.x1, h: 0, color, width: Math.max(1, width) } : null;
    if (tool === "pen" && g.pts && g.pts.length >= 4) {
      const xs = g.pts.filter((_, i) => i % 2 === 0),
        ys = g.pts.filter((_, i) => i % 2 === 1);
      const x0 = Math.min(...xs),
        y0 = Math.min(...ys);
      return { ...base, kind: "path", role: "ink", x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0, pts: g.pts.map((v, i) => v - (i % 2 ? y0 : x0)), color, width };
    }
    if (tool === "text") {
      const text = t.defaultText;
      const m = measureText(text, 14);
      return { ...base, kind: "text", x: g.x, y: g.y - 7, w: m.w, h: m.h, text, size: 14, color: color === "#facc15" ? "#000000" : color };
    }
    if (tool === "note") return { ...base, kind: "note", x: g.x - 10, y: g.y - 10, w: 20, h: 20, color, text: "" };
    return null;
  };

  const save = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const d = await openPdfLib(pdf.bytes);
      await applyObjects(d, o.objs);
      res.show(pdfBlob(await d.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-annotated.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };

  const tools: { k: Tool; icon: typeof Type; label: string }[] = [
    { k: "select", icon: MousePointer, label: t.toolSelect },
    { k: "highlight", icon: ToolPdfHighlighter, label: t.toolHighlight },
    { k: "underline", icon: Underline, label: t.toolUnderline },
    { k: "strike", icon: Strikethrough, label: t.toolStrike },
    { k: "pen", icon: PenLine, label: t.toolPen },
    { k: "box", icon: Square, label: t.toolBox },
    { k: "text", icon: Type, label: t.toolText },
    { k: "note", icon: MessageSquare, label: t.toolNote },
  ];
  const sel = o.sel;
  const onPage = o.objs.filter((x) => x.page === page);

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {doc && pdf.ready && (
        <>
          <div className="panel flex flex-wrap items-center gap-2">
            <div role="toolbar" aria-label={t.tools} className="flex flex-wrap gap-1">
              {tools.map(({ k, icon: I, label }) => (
                <IconButton key={k} label={label} variant="secondary" active={tool === k} aria-pressed={tool === k} onClick={() => setTool(k)}>
                  <I aria-hidden="true" />
                </IconButton>
              ))}
            </div>
            <span className="mx-1 hidden h-6 w-px bg-border sm:block" />
            <div className="flex items-center gap-1" role="radiogroup" aria-label={t.color}>
              {SWATCHES.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={color === s} aria-label={s} onClick={() => (setColor(s), sel && o.change(sel.id, sel.kind === "rect" && sel.role === "box" ? { stroke: s } : sel.kind === "rect" ? { fill: s } : { color: s }))} className={`h-7 w-7 rounded-full border ${color === s ? "border-text-primary ring-2 ring-brand-primary/40" : "border-border"}`} style={{ background: s }} />
              ))}
              <input type="color" className="color-input h-8 w-10" aria-label={t.customColor} value={color} onChange={(e) => setColor(e.target.value)} />
            </div>
            <div className="w-40">
              <Slider label={t.thickness} value={width} onChange={setWidth} min={1} max={12} showValue formatValue={(v) => `${v}pt`} thumbLabel={t.thickness} />
            </div>
            <span className="min-w-0 flex-1 truncate text-sm text-text-secondary" aria-live="polite">
              {tools.find((x) => x.k === tool)?.label}
            </span>
            <IconButton label={t.undo} variant="secondary" disabled={!o.canUndo} onClick={o.undo}>
              <Undo2 aria-hidden="true" />
            </IconButton>
            <Button className="gap-1.5" isLoading={busy} disabled={!o.objs.length} onClick={save}>
              <Download size={16} aria-hidden="true" />
              {t.save}
            </Button>
          </div>
          <OverlayShell
            page={page}
            setPage={(n) => (setPage(n), o.setSelected(null))}
            total={pdf.pages}
            t={t}
            selected={o.selected}
            onDelete={() => o.remove()}
            onDeselect={() => o.setSelected(null)}
            side={
              <div className="panel space-y-3">
                <p className="text-sm font-medium text-text-primary">{fmt(t.annotationCount, { n: o.objs.length })}</p>
                {sel ? (
                  <>
                    {(sel.kind === "text" || sel.kind === "note") && (
                      <Field label={sel.kind === "note" ? t.comment : t.text}>
                        <Textarea
                          rows={4}
                          dir="auto"
                          value={sel.text ?? ""}
                          aria-label={sel.kind === "note" ? t.comment : t.text}
                          onChange={(e) => {
                            const text = e.target.value;
                            o.change(sel.id, sel.kind === "text" ? { text, ...measureText(text || " ", sel.size ?? 14) } : { text });
                          }}
                        />
                      </Field>
                    )}
                    {sel.kind === "note" && <p className="text-xs text-text-tertiary">{t.noteHint}</p>}
                    <Button variant="danger" size="sm" className="gap-1.5" onClick={() => o.remove()}>
                      <Trash2 size={15} aria-hidden="true" />
                      {c.remove}
                    </Button>
                  </>
                ) : (
                  <p className="text-sm text-text-secondary">{t.hint}</p>
                )}
                {o.objs.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={o.clear}>
                    {c.clear}
                  </Button>
                )}
                <ul className="max-h-60 space-y-1 overflow-auto text-xs">
                  {o.objs.map((x) => (
                    <li key={x.id}>
                      <button type="button" className={`w-full truncate rounded-lg px-2 py-1 text-start hover:bg-surface-section ${x.id === o.selected ? "bg-brand-primary-light text-text-primary" : "text-text-secondary"}`} onClick={() => (setPage(x.page), o.setSelected(x.id))}>
                        {fmt(t.page, { n: x.page + 1 })} · {t[`kind_${x.role ?? x.kind}`] ?? x.kind}
                        {x.text ? `: ${x.text}` : ""}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            }
          >
            <OverlayPage doc={doc} page={page} objs={onPage} selected={o.selected} onSelect={o.setSelected} onChange={o.change} onAdd={o.add} mode={MODES[tool]} create={create} preview={{ color, fill: tool === "highlight" ? color : undefined, opacity: tool === "highlight" ? 0.4 : 1, width }} />
          </OverlayShell>
          <ErrorText msg={err} />
          {res.card}
        </>
      )}
    </div>
  );
}
