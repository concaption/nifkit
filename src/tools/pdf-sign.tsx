"use client";
import { useEffect, useRef, useState } from "react";
import { CalendarDays, Close, Copy, Download, MousePointerClick, Plus, Trash2, Type, Undo2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";
import { ErrorText, FileResult, baseName, fmt, type ToolProps } from "./kit";
import { openPdfLib, pdfBlob } from "./_pdf/core";
import { formatDate } from "./_pdf/datefmt";
import { OverlayPage, OverlayShell, applyObjects, measureText, oid, useObjects, type Obj } from "./_pdf/overlay";
import { usePdfjs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { SignaturePad, type Sig } from "./_pdf/SignaturePad";

// Signatures are kept only in this browser (localStorage), and only while "Remember" is on.
const STORE = "nifkit:pdf-sign:sigs";
const KEEP = "nifkit:pdf-sign:remember";
const MAX_SIGS = 6;
const isSig = (x: unknown): x is Sig => !!x && typeof (x as Sig).src === "string" && (x as Sig).src.startsWith("data:image/") && (x as Sig).w > 0 && (x as Sig).h > 0;

type Armed = { kind: "sig"; sig: Sig } | { kind: "text"; text: string; size: number } | null;

export default function PdfSign({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const o = useObjects();
  const [page, setPage] = useState(0);
  const [sigs, setSigs] = useState<Sig[]>([]);
  const [making, setMaking] = useState(true);
  const [remember, setRemember] = useState(true);
  const [armed, setArmed] = useState<Armed>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [result]);

  // Saved signatures from earlier visits.
  useEffect(() => {
    try {
      const keep = localStorage.getItem(KEEP) !== "0";
      setRemember(keep);
      const saved = keep ? (JSON.parse(localStorage.getItem(STORE) ?? "[]") as unknown[]) : [];
      const ok = Array.isArray(saved) ? saved.filter(isSig).slice(0, MAX_SIGS) : [];
      if (ok.length) {
        setSigs(ok);
        setMaking(false);
      }
    } catch {
      /* storage blocked */
    }
  }, []);
  const persist = (list: Sig[], keep = remember) => {
    try {
      if (keep) localStorage.setItem(STORE, JSON.stringify(list.slice(0, MAX_SIGS)));
      else localStorage.removeItem(STORE);
      localStorage.setItem(KEEP, keep ? "1" : "0");
    } catch {
      /* storage full or blocked: signatures still work for this visit */
    }
  };
  const addSig = (s0: Sig) =>
    setSigs((x) => {
      const next = [s0, ...x.filter((y) => y.src !== s0.src)].slice(0, MAX_SIGS);
      persist(next);
      return next;
    });
  const dropSig = (i: number) =>
    setSigs((x) => {
      const next = x.filter((_, k) => k !== i);
      persist(next);
      if (!next.length) setMaking(true);
      return next;
    });
  const toggleRemember = (v: boolean) => {
    setRemember(v);
    persist(sigs, v);
  };
  useEffect(() => setResult(null), [o.objs]);
  useEffect(() => {
    if (!armed) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setArmed(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [armed]);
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
  /** Click-to-place: the armed signature or text lands centred where the page was clicked. */
  const createAt = (g: { x: number; y: number }): Obj | null => {
    if (!armed) return null;
    let obj: Obj;
    if (armed.kind === "sig") {
      const w = 160,
        h = (w * armed.sig.h) / armed.sig.w;
      obj = { id: oid(), page, kind: "image", role: "sign", x: g.x - w / 2, y: g.y - h / 2, w, h, src: armed.sig.src };
    } else {
      const m = measureText(armed.text, armed.size);
      obj = { id: oid(), page, kind: "text", x: g.x - m.w / 2, y: g.y - m.h / 2, w: m.w, h: m.h, text: armed.text, size: armed.size, color: "#000000" };
    }
    setArmed(null);
    return obj;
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
      setResult({ blob: pdfBlob(await d.save({ useObjectStreams: true })), name: `${baseName(pdf.file.name)}-signed.pdf` });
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
                        addSig(s);
                        setMaking(false);
                        setArmed({ kind: "sig", sig: s });
                      }}
                    />
                  )}
                  {sigs.length > 0 && (
                    <ul className="grid grid-cols-2 gap-2">
                      {sigs.map((s, i) => {
                        const on = armed?.kind === "sig" && armed.sig.src === s.src;
                        return (
                          <li key={s.src.length + ":" + i} className="group relative">
                            <button
                              type="button"
                              onClick={() => setArmed(on ? null : { kind: "sig", sig: s })}
                              onDoubleClick={() => (setArmed(null), place(s))}
                              aria-pressed={on}
                              className={cn("grid h-16 w-full place-items-center rounded-lg border bg-white p-1", on ? "border-brand-primary shadow-focus" : "border-border hover:border-brand-primary")}
                              aria-label={t.placeSignature}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={s.src} alt="" className="max-h-full max-w-full" />
                            </button>
                            <button
                              type="button"
                              onClick={() => dropSig(i)}
                              aria-label={t.deleteSignature}
                              title={t.deleteSignature}
                              className="absolute -end-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-border bg-surface-card text-text-secondary opacity-0 shadow-xs transition-opacity hover:text-semantic-error focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100"
                            >
                              <Close size={11} aria-hidden="true" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {sigs.length > 0 && <p className="text-xs text-text-tertiary">{t.placeHint}</p>}
                  <Switch checked={remember} onChange={toggleRemember} label={t.remember} />
                  <p className="-mt-1 text-xs text-text-tertiary">{t.rememberHint}</p>
                </div>
                <div className="panel space-y-3">
                  <p className="text-sm font-medium text-text-primary">{t.addText}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setArmed({ kind: "text", text: formatDate(new Date(), "long"), size: 12 })}>
                      <CalendarDays size={14} aria-hidden="true" />
                      {t.addDate}
                    </Button>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <Input label={t.textLabel} placeholder={t.textPlaceholder} value={label} dir="auto" onChange={(e) => setLabel(e.target.value)} />
                    </div>
                    <IconButton label={t.addText} variant="secondary" disabled={!label.trim()} onClick={() => (setArmed({ kind: "text", text: label.trim(), size: 12 }), setLabel(""))}>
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
            {armed && (
              <div className="mb-2 flex items-center gap-2 rounded-lg border border-brand-primary/40 bg-brand-primary-light px-3 py-2 text-sm text-text-primary" role="status">
                <MousePointerClick size={16} aria-hidden="true" className="shrink-0 text-brand-primary" />
                <span className="me-auto">{armed.kind === "sig" ? t.clickToPlace : fmt(t.clickToPlaceText, { text: armed.text })}</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => setArmed(null)}>
                  {t.cancel}
                </Button>
              </div>
            )}
            <OverlayPage doc={doc} page={page} objs={o.objs.filter((x) => x.page === page)} selected={o.selected} onSelect={o.setSelected} onChange={o.change} onAdd={o.add} mode={armed ? "click" : "select"} create={createAt} lockAspect={(x) => x.kind === "image"} />
          </OverlayShell>
          <ErrorText msg={err} />
          <div ref={resultRef}>{result && <FileResult c={c} blob={result.blob} filename={result.name} />}</div>
        </>
      )}
    </div>
  );
}
