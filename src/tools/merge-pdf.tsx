"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Lock, Merge, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { ErrorText, FileResult, MoreOptions, fmt, formatBytes, type ToolProps } from "./kit";
import { Cover } from "./_pdf/Cover";
import { loadPdfLib, openPdfLib, pdfBlob, tryRanges } from "./_pdf/core";
import { PasswordError } from "./_pdf/decrypt";
import { move } from "./_pdf/pages";
import { PdfDrop, isPdf, readPdf } from "./_pdf/PdfFile";

type Item = { id: number; file: File; raw: Uint8Array; bytes?: Uint8Array; pages: number; range: string; pw: string; locked: boolean; wrong?: boolean; bad?: boolean };
let ids = 0;

export default function MergePdf({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [name, setName] = useState("merged");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<Blob | null>(null);
  const patch = (id: number, p: Partial<Item>) => {
    setResult(null);
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  };
  const reorder = (next: Item[]) => {
    setResult(null);
    setItems(next);
  };

  const load = async (it: Item, pw = "") => {
    try {
      const { bytes } = await readPdf(it.raw, pw);
      const doc = await openPdfLib(bytes);
      patch(it.id, { bytes, pages: doc.getPageCount(), locked: false, wrong: false });
    } catch (e) {
      if (e instanceof PasswordError) patch(it.id, { locked: true, wrong: !!pw });
      else patch(it.id, { bad: true });
    }
  };
  const add = async (files: File[]) => {
    const fresh: Item[] = [];
    for (const file of files.filter(isPdf)) fresh.push({ id: ++ids, file, raw: new Uint8Array(await file.arrayBuffer()), pages: 0, range: "", pw: "", locked: false });
    setResult(null);
    setItems((xs) => [...xs, ...fresh]);
    fresh.forEach((it) => load(it));
  };
  const ready = items.filter((x) => x.bytes && !x.bad);
  const rangesOk = ready.every((x) => tryRanges(x.range, x.pages)?.length);
  const total = ready.reduce((a, x) => a + (tryRanges(x.range, x.pages)?.length ?? 0), 0);

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument } = await loadPdfLib();
      const out = await PDFDocument.create();
      for (const it of ready) {
        const src = await openPdfLib(it.bytes!);
        const pages = await out.copyPages(src, tryRanges(it.range, it.pages)!);
        pages.forEach((p) => out.addPage(p));
      }
      setResult(pdfBlob(await out.save({ useObjectStreams: true })));
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <PdfDrop c={c} multiple compact={items.length > 0} hint={items.length ? undefined : t.dropHint} onFiles={add} />
      {items.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
          {items.map((it, i) => (
            <li key={it.id} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="w-4 shrink-0 text-center text-xs tabular-nums text-text-tertiary">{i + 1}</span>
                <Cover bytes={it.bytes} />
                <div className="min-w-0 flex-1 basis-32">
                  <div className="truncate text-sm font-medium text-text-primary">{it.file.name}</div>
                  <div className="text-xs text-text-secondary tabular-nums">
                    {formatBytes(it.file.size)}
                    {it.pages > 0 && ` · ${fmt(t.pageCount, { n: it.pages })}`}
                    {it.bad && <span className="text-semantic-error"> · {t.badPdf}</span>}
                  </div>
                </div>
                {it.pages > 0 && !it.locked && (
                  <div className="order-last w-full ps-[4.75rem] sm:order-none sm:w-40 sm:ps-0">
                    <Input
                      aria-label={t.pagesToInclude}
                      placeholder={t.allPages}
                      title={t.pagesToInclude}
                      dir="ltr"
                      className="h-9 py-1.5 font-mono text-xs"
                      value={it.range}
                      onChange={(e) => patch(it.id, { range: e.target.value })}
                      error={tryRanges(it.range, it.pages)?.length ? undefined : t.badRange}
                    />
                  </div>
                )}
                <div className="flex shrink-0 items-center">
                <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => reorder(move(items, i, i - 1))}>
                  <ArrowUp aria-hidden="true" />
                </IconButton>
                <IconButton label={c.moveDown} size="sm" disabled={i === items.length - 1} onClick={() => reorder(move(items, i, i + 1))}>
                  <ArrowDown aria-hidden="true" />
                </IconButton>
                <IconButton label={c.remove} size="sm" variant="danger" onClick={() => reorder(items.filter((x) => x.id !== it.id))}>
                  <X aria-hidden="true" />
                </IconButton>
                </div>
              </div>
              {it.locked ? (
                <form
                  className="flex flex-wrap items-end gap-2 ps-[4.75rem]"
                  onSubmit={(e) => {
                    e.preventDefault();
                    load(it, it.pw);
                  }}
                >
                  <div className="min-w-48 flex-1">
                    <Input type="password" label={t.needPassword} value={it.pw} error={it.wrong ? t.wrongPassword : undefined} onChange={(e) => patch(it.id, { pw: e.target.value, wrong: false })} />
                  </div>
                  <Button type="submit" size="sm" className="gap-1.5" disabled={!it.pw}>
                    <Lock size={14} aria-hidden="true" />
                    {t.unlock}
                  </Button>
                </form>
              ) : (
                null
              )}
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="me-auto text-sm text-text-secondary tabular-nums" aria-live="polite">
              {ready.length < 2 ? t.addOneMore : fmt(t.totalPages, { n: total })}
            </span>
            <Button variant="ghost" onClick={() => reorder([])}>
              {c.clear}
            </Button>
            <Button size="lg" className="gap-1.5" isLoading={busy} disabled={ready.length < 2 || !rangesOk} onClick={run}>
              <Merge size={16} aria-hidden="true" />
              {t.merge}
            </Button>
          </div>
          <MoreOptions c={c}>
            <div className="w-full max-w-sm">
              <Input label={t.fileName} value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
            </div>
          </MoreOptions>
        </div>
      )}
      <FileResult c={c} blob={result} filename={`${name.trim() || "merged"}.pdf`} />
      <ErrorText msg={err} />
    </div>
  );
}
