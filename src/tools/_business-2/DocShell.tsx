"use client";
// Editor + live paginated preview shell for the business-2 document tools.
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Download, FolderOpen, Plus, Print, RotateCcw, Save, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ErrorText, download, fmt, type Common } from "../kit";
import { canvasMeasure, layout, type Doc } from "./layout";
import { printPages, svgMarkup } from "./render";

export function DocShell({
  t,
  c,
  doc,
  fileBase,
  title,
  author,
  editor,
  extraActions,
  onSave,
  onLoad,
  onReset,
}: {
  t: Record<string, string>;
  c: Common;
  doc: Doc;
  fileBase: string;
  title: string;
  author?: string;
  editor: ReactNode;
  extraActions?: ReactNode;
  onSave: () => unknown;
  onLoad: (data: unknown) => boolean;
  onReset: () => void;
}) {
  const deferred = useDeferredValue(doc);
  const measure = useRef<ReturnType<typeof canvasMeasure> | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    measure.current = canvasMeasure();
    setReady(true);
  }, []);
  const pages = useMemo(() => (ready && measure.current ? layout(deferred, measure.current) : []), [deferred, ready]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const pdf = async () => {
    setBusy(true);
    setErr(null);
    setNote(null);
    try {
      const { pdfBytes } = await import("./render");
      const { bytes, lossy } = await pdfBytes(doc, title, author);
      download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${fileBase}.pdf`);
      if (lossy) setNote(t.pdfLossy);
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  };

  const load = async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    try {
      if (!onLoad(JSON.parse(await f.text()))) setErr(t.badJson);
    } catch {
      setErr(t.badJson);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={pdf}>
          <Download size={15} aria-hidden="true" />
          {t.downloadPdf}
        </Button>
        <Button variant="secondary" className="gap-1.5" onClick={() => printPages(pages, doc.paper, title)} disabled={!pages.length}>
          <Print size={15} aria-hidden="true" />
          {t.print}
        </Button>
        {extraActions}
        <Button variant="secondary" className="gap-1.5" onClick={() => download(JSON.stringify(onSave(), null, 2), `${fileBase}.json`, "application/json")}>
          <Save size={15} aria-hidden="true" />
          {t.saveJson}
        </Button>
        <Button variant="secondary" className="gap-1.5" onClick={() => picker.current?.click()}>
          <FolderOpen size={15} aria-hidden="true" />
          {t.loadJson}
        </Button>
        <input ref={picker} type="file" accept="application/json,.json" hidden onChange={(e) => (load(e.target.files?.[0]), (e.target.value = ""))} />
        <Button variant="ghost" className="gap-1.5" onClick={() => window.confirm(t.resetConfirm) && onReset()}>
          <RotateCcw size={15} aria-hidden="true" />
          {t.reset}
        </Button>
      </div>
      {note && <p className="text-sm text-semantic-warning">{note}</p>}
      <ErrorText msg={err} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">{editor}</div>
        <div className="min-w-0 space-y-3 xl:sticky xl:top-20">
          <div className="flex items-center justify-between text-xs text-text-tertiary">
            <span>{t.preview}</span>
            <span>{fmt(pages.length === 1 ? t.onePage : t.pages, { n: pages.length })}</span>
          </div>
          <div className="max-h-[80vh] space-y-4 overflow-auto rounded-xl border border-border bg-surface-section p-3" dir="ltr">
            {pages.map((p, i) => (
              <div key={i} className="mx-auto w-full max-w-[640px] overflow-hidden rounded-sm shadow-card" dangerouslySetInnerHTML={{ __html: svgMarkup(p) }} />
            ))}
          </div>
          <p className="text-xs text-text-tertiary">{t.printHint}</p>
        </div>
      </div>
    </div>
  );
}

/** Repeating entries (jobs, schools, phases...) with move, remove and add. */
export function ListEditor<T>({
  items,
  onChange,
  make,
  render,
  addLabel,
  titleOf,
  c,
}: {
  items: T[];
  onChange: (v: T[]) => void;
  make: () => T;
  render: (it: T, set: (patch: Partial<T>) => void, i: number) => ReactNode;
  addLabel: string;
  titleOf: (it: T, i: number) => string;
  c: Common;
}) {
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const n = items.slice();
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n);
  };
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={i} className="space-y-3 rounded-xl border border-border bg-surface-card p-3">
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary" dir="auto">
              {titleOf(it, i)}
            </p>
            <IconButton size="sm" label={c.moveUp} onClick={() => move(i, -1)} disabled={i === 0}>
              <ArrowUp size={14} />
            </IconButton>
            <IconButton size="sm" label={c.moveDown} onClick={() => move(i, 1)} disabled={i === items.length - 1}>
              <ArrowDown size={14} />
            </IconButton>
            <IconButton size="sm" variant="danger" label={c.remove} onClick={() => onChange(items.filter((_, k) => k !== i))}>
              <Trash2 size={14} />
            </IconButton>
          </div>
          {render(it, (patch) => onChange(items.map((x, k) => (k === i ? { ...x, ...patch } : x))), i)}
        </div>
      ))}
      <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => onChange([...items, make()])}>
        <Plus size={14} aria-hidden="true" />
        {addLabel}
      </Button>
    </div>
  );
}

/** State persisted as a draft in localStorage (best effort; private windows simply start fresh). */
export function useDraft<T>(key: string, init: () => T, valid: (v: unknown) => v is T) {
  const [v, setV] = useState<T>(init);
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (valid(parsed)) setV(parsed);
      }
    } catch {
      /* ignore */
    }
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!loaded.current) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* ignore */
      }
    }, 400);
    return () => clearTimeout(id);
  }, [key, v]);
  return [v, setV] as const;
}

export const ACCENTS = ["#111827", "#1d4ed8", "#0f766e", "#7c3aed", "#b91c1c", "#c2410c", "#0e7490", "#4d7c0f"];
