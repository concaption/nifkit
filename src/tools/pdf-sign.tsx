"use client";
import { useState } from "react";
import { CalendarDays, Copy, Download, Plus, Trash2, Type, Undo2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { ErrorText, baseName, download, fmt, type ToolProps } from "./kit";
import { openPdfLib, pdfBlob } from "./_pdf/core";
import { formatDate } from "./_pdf/datefmt";
import { OverlayPage, OverlayShell, applyObjects, measureText, oid, useObjects, type Obj } from "./_pdf/overlay";
import { usePdfjs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { SignaturePad, type Sig } from "./_pdf/SignaturePad";

export default function PdfSign({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const o = useObjects();
  const [page, setPage] = useState(0);
  const [sigs, setSigs] = useState<Sig[]>([]);
  const [making, setMaking] = useState(true);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const center = async () => {
    if (!doc) return { x: 200, y: 400, W: 600, H: 800 };
    const p = await doc.getPage(page + 1);
    const vp = p.getViewport({ scale: 1 });
    return { x: vp.width / 2, y: vp.height * 0.75, W: vp.width, H: vp.height };
  };
  const place = async (s: Sig) => {
    const { x, y, W } = await center();
    const w = Math.min(W * 0.3, 180),
      h = (w * s.h) / s.w;
    const obj: Obj = { id: oid(), page, kind: "image", role: "sign", x: x - w / 2, y: y - h / 2, w, h, src: s.src };
    o.add(obj);
    o.setSelected(obj.id);
  };
  const placeText = async (text: string, size = 12) => {
    if (!text.trim()) return;
    const { x, y } = await center();
    const m = measureText(text, size);
    const obj: Obj = { id: oid(), page, kind: "text", x: x - m.w / 2, y: y + 40, w: m.w, h: m.h, text, size, color: "#000000" };
    o.add(obj);
    o.setSelected(obj.id);
  };
  const toAllPages = () => {
    const s = o.sel;
    if (!s) return;
    const copies = Array.from({ length: pdf.pages }, (_, i) => i)
      .filter((i) => i !== s.page)
      .map((i) => ({ ...s, id: oid(), page: i }));
    o.setObjs((x) => [...x, ...copies]);
  };

  const save = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const d = await openPdfLib(pdf.bytes);
      await applyObjects(d, o.objs);
      download(pdfBlob(await d.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-signed.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {doc && pdf.ready && (
        <>
          <OverlayShell
            page={page}
            setPage={(n) => (setPage(n), o.setSelected(null))}
            total={pdf.pages}
            t={t}
            selected={o.selected}
            onDelete={() => o.remove()}
            onDeselect={() => o.setSelected(null)}
            side={
              <>
                <div className="panel space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-text-primary">{t.signatures}</p>
                    {!making && (
                      <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setMaking(true)}>
                        <Plus size={14} aria-hidden="true" />
                        {t.newSignature}
                      </Button>
                    )}
                  </div>
                  {making && (
                    <SignaturePad
                      t={t}
                      c={c}
                      onDone={(s) => {
                        setSigs((x) => [s, ...x]);
                        setMaking(false);
                        place(s);
                      }}
                    />
                  )}
                  {sigs.length > 0 && (
                    <ul className="grid grid-cols-2 gap-2">
                      {sigs.map((s, i) => (
                        <li key={i}>
                          <button type="button" onClick={() => place(s)} className="grid h-16 w-full place-items-center rounded-lg border border-border bg-white p-1 hover:border-brand-primary" aria-label={t.placeSignature}>
                            <img src={s.src} alt="" className="max-h-full max-w-full" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {sigs.length > 0 && <p className="text-xs text-text-tertiary">{t.placeHint}</p>}
                </div>
                <div className="panel space-y-3">
                  <p className="text-sm font-medium text-text-primary">{t.addText}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => placeText(formatDate(new Date(), "long"))}>
                      <CalendarDays size={14} aria-hidden="true" />
                      {t.addDate}
                    </Button>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <Input label={t.textLabel} placeholder={t.textPlaceholder} value={label} dir="auto" onChange={(e) => setLabel(e.target.value)} />
                    </div>
                    <IconButton label={t.addText} variant="secondary" onClick={() => (placeText(label), setLabel(""))}>
                      <Type aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
                {o.sel && (
                  <div className="panel flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" className="gap-1.5" onClick={toAllPages}>
                      <Copy size={14} aria-hidden="true" />
                      {t.allPages}
                    </Button>
                    <Button size="sm" variant="danger" className="gap-1.5" onClick={() => o.remove()}>
                      <Trash2 size={14} aria-hidden="true" />
                      {c.remove}
                    </Button>
                  </div>
                )}
                <div className="panel flex flex-wrap items-center gap-2">
                  <span className="me-auto text-sm text-text-secondary tabular-nums" aria-live="polite">
                    {fmt(t.placedCount, { n: o.objs.length })}
                  </span>
                  <IconButton label={t.undo} variant="secondary" disabled={!o.canUndo} onClick={o.undo}>
                    <Undo2 aria-hidden="true" />
                  </IconButton>
                  <Button className="w-full gap-1.5" isLoading={busy} disabled={!o.objs.length} onClick={save}>
                    <Download size={16} aria-hidden="true" />
                    {t.save}
                  </Button>
                </div>
              </>
            }
          >
            <OverlayPage doc={doc} page={page} objs={o.objs.filter((x) => x.page === page)} selected={o.selected} onSelect={o.setSelected} onChange={o.change} onAdd={o.add} mode="select" create={() => null} lockAspect={(x) => x.kind === "image"} />
          </OverlayShell>
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
