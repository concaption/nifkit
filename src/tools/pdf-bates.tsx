"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Download, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, MoreOptions, ErrorText, FileDrop, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { openPdfLib, pdfBlob } from "./_pdf/core";
import { zipFiles } from "./_pdf/ops";
import { move } from "./_pdf/pages";
import { isPdf, readPdf } from "./_pdf/PdfFile";
import { pdfSamples } from "./_pdf/sample";
import { Cover } from "./_pdf/Cover";
import { PositionPicker, StampLayout, StampPreview, StyleControls, defaultStyle, stampPages, type Pos, type Style } from "./_pdf/stamp";

type Item = { id: number; file: File; bytes?: Uint8Array; pages: number; bad?: boolean };
let ids = 0;

export const batesLabel = (prefix: string, n: number, digits: number, suffix: string) => `${prefix}${String(n).padStart(digits, "0")}${suffix}`;

export default function PdfBates({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [prefix, setPrefix] = useState("ACME-");
  const [suffix, setSuffix] = useState("");
  const [start, setStart] = useState<number | null>(1);
  const [digits, setDigits] = useState<number | null>(6);
  const [pos, setPos] = useState<Pos>("br");
  const [style, setStyle] = useState<Style>({ ...defaultStyle, size: 10, bold: true, margin: 20 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const add = async (files: File[]) => {
    for (const file of files.filter(isPdf)) {
      const id = ++ids;
      setItems((xs) => [...xs, { id, file, pages: 0 }]);
      try {
        const { bytes } = await readPdf(file);
        const pages = (await openPdfLib(bytes)).getPageCount();
        setItems((xs) => xs.map((x) => (x.id === id ? { ...x, bytes, pages } : x)));
      } catch {
        setItems((xs) => xs.map((x) => (x.id === id ? { ...x, bad: true } : x)));
      }
    }
  };
  const s0 = Math.max(0, start ?? 1),
    dg = Math.max(1, Math.min(12, digits ?? 6));
  const ok = items.filter((x) => x.bytes);
  const firsts: number[] = [];
  ok.reduce((n, x) => (firsts.push(n), n + x.pages), s0);
  const label = (n: number) => batesLabel(prefix, n, dg, suffix);

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      const out: { name: string; data: Uint8Array }[] = [];
      const csv = ["file,pages,first,last"];
      for (const [k, it] of ok.entries()) {
        const doc = await openPdfLib(it.bytes!);
        const idx = doc.getPageIndices();
        await stampPages(doc, idx, (j) => [{ pos, text: label(firsts[k] + j) }], style);
        const first = label(firsts[k]),
          last = label(firsts[k] + it.pages - 1);
        out.push({ name: `${first}_${baseName(it.file.name)}.pdf`, data: await doc.save({ useObjectStreams: true }) });
        csv.push(`"${it.file.name.replace(/"/g, '""')}",${it.pages},${first},${last}`);
      }
      if (out.length === 1) download(pdfBlob(out[0].data), out[0].name);
      else download(await zipFiles([...out, { name: "bates-index.csv", data: new TextEncoder().encode(csv.join("\n")) }]), `${prefix.replace(/[^\w-]+/g, "") || "bates"}-set.zip`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple compact={items.length > 0} accept="application/pdf,.pdf" hint={t.dropHint} onFiles={add} sample={items.length ? undefined : pdfSamples} />
      {items.length > 0 && (
        <>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
            {items.map((it, i) => {
              const k = ok.indexOf(it);
              return (
                <li key={it.id} className="flex items-center gap-3 p-3">
                  <Cover bytes={it.bytes} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-text-primary">{it.file.name}</div>
                    <div className="text-xs text-text-secondary tabular-nums">
                      {formatBytes(it.file.size)}
                      {it.pages > 0 && ` · ${fmt(t.pageCount, { n: it.pages })}`}
                      {it.bad && <span className="text-semantic-error"> · {t.badPdf}</span>}
                    </div>
                  </div>
                  {k >= 0 && (
                    <span className="hidden font-mono text-xs text-text-secondary sm:block" dir="ltr">
                      {label(firsts[k])} - {label(firsts[k] + it.pages - 1)}
                    </span>
                  )}
                  <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => setItems(move(items, i, i - 1))}>
                    <ArrowUp aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.moveDown} size="sm" disabled={i === items.length - 1} onClick={() => setItems(move(items, i, i + 1))}>
                    <ArrowDown aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.remove} size="sm" variant="danger" onClick={() => setItems(items.filter((x) => x.id !== it.id))}>
                    <X aria-hidden="true" />
                  </IconButton>
                </li>
              );
            })}
          </ul>
          <StampLayout
            preview={ok[0] && <StampPreview bytes={ok[0].bytes!} pageIndex={0} label={t.preview} deps={[prefix, suffix, s0, dg, pos, style]} apply={(doc) => stampPages(doc, [0], () => [{ pos, text: label(s0) }], style)} />}
            action={
              <div className="flex flex-wrap items-center justify-end gap-3">
                {ok.length > 0 && (
                  <span className="text-sm text-text-secondary tabular-nums">
                    {fmt(t.range, { first: label(s0), last: label(s0 + ok.reduce((a, x) => a + x.pages, 0) - 1) })}
                  </span>
                )}
                <Button variant="ghost" onClick={() => setItems([])}>
                  {c.clear}
                </Button>
                <Button className="flex-1 gap-1.5" isLoading={busy} disabled={!ok.length || items.some((x) => !x.bytes && !x.bad)} onClick={run}>
                  <Download size={16} aria-hidden="true" />
                  {ok.length > 1 ? t.saveZip : t.save}
                </Button>
              </div>
            }
          >
            <Controls>
              <div className="w-40">
                <Input label={t.prefix} dir="ltr" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
              </div>
              <NumberField label={t.startAt} value={start} onChange={setStart} min={0} max={999999999} step={1} className="w-36" />
              <NumberField label={t.digits} value={digits} onChange={setDigits} min={1} max={12} step={1} className="w-28" />
              <div className="w-32">
                <Input label={t.suffix} dir="ltr" value={suffix} onChange={(e) => setSuffix(e.target.value)} />
              </div>
              <div className="text-sm text-text-secondary">
                <span className="label">{t.example}</span>
                <span className="font-mono" dir="ltr">
                  {label(s0)}
                </span>
              </div>
              <PositionPicker value={pos} onChange={setPos} label={t.position} labels={t} />
              <MoreOptions c={c} className="w-full">
                <StyleControls style={style} set={setStyle} t={t} />
              </MoreOptions>
            </Controls>
          </StampLayout>
        </>
      )}
      <ErrorText msg={err} />
    </div>
  );
}
