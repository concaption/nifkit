"use client";
import { useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, ErrorText, Segmented, baseName, download, fmt, type ToolProps } from "./kit";
import { parseRanges, pdfBlob } from "./_pdf/core";
import { pickPages, zipFiles } from "./_pdf/ops";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { usePdfjs, useThumbs } from "./_pdf/pages";

type Mode = "ranges" | "each" | "every";

export function splitGroups(mode: Mode, total: number, ranges: string, n: number): number[][] {
  const all = Array.from({ length: total }, (_, i) => i);
  if (mode === "each") return all.map((i) => [i]);
  if (mode === "every") {
    const out: number[][] = [];
    for (let i = 0; i < total; i += n) out.push(all.slice(i, i + n));
    return out;
  }
  return ranges
    .split(/[,;]+/)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => parseRanges(r, total))
    .filter((g) => g.length);
}

export default function SplitPdf({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [mode, setMode] = useState<Mode>("ranges");
  const [ranges, setRanges] = useState("1-2, 3-");
  const [every, setEvery] = useState<number | null>(2);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(pdf.pages <= 300 ? doc : null, 72);
  let groups: number[][] | null = null;
  try {
    groups = pdf.pages ? splitGroups(mode, pdf.pages, ranges, Math.max(1, every ?? 1)) : [];
  } catch {
    groups = null;
  }
  const run = async () => {
    if (!pdf.bytes || !pdf.file || !groups?.length) return;
    setBusy(true);
    setErr("");
    try {
      const name = baseName(pdf.file.name);
      const files = [];
      for (const g of groups) {
        const label = g.length === 1 ? `${g[0] + 1}` : `${g[0] + 1}-${g[g.length - 1] + 1}`;
        files.push({ name: `${name}-p${label}.pdf`, data: await pickPages(pdf.bytes, g) });
      }
      if (files.length === 1) download(pdfBlob(files[0].data), files[0].name);
      else download(await zipFiles(files), `${name}-split.zip`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <Controls>
            <div className="w-full">
              <Segmented
                label={t.mode}
                value={mode}
                onChange={setMode}
                options={[
                  { value: "ranges", label: t.byRanges },
                  { value: "every", label: t.everyN },
                  { value: "each", label: t.everyPage },
                ]}
              />
            </div>
            {mode === "ranges" && (
              <div className="min-w-56 flex-1">
                <Input label={t.rangesLabel} dir="ltr" className="font-mono" value={ranges} onChange={(e) => setRanges(e.target.value)} error={groups ? undefined : t.badRange} />
                <p className="mt-1 text-xs text-text-tertiary">{t.rangesHint}</p>
              </div>
            )}
            {mode === "every" && <NumberField label={t.pagesPerFile} value={every} onChange={setEvery} min={1} max={pdf.pages} step={1} className="w-40" />}
          </Controls>
          {groups && groups.length > 0 && (
            <div className="panel space-y-3">
              <p className="text-sm text-text-secondary" aria-live="polite">{fmt(t.willCreate, { n: groups.length })}</p>
              <ul className="grid max-h-[26rem] grid-cols-2 gap-3 overflow-auto sm:grid-cols-3 lg:grid-cols-4">
                {groups.slice(0, 120).map((g, i) => (
                  <li key={i} className="rounded-xl border border-border bg-surface-section p-2.5">
                    <div className="flex h-24 items-center justify-center">
                      {g.slice(0, 4).map((p, k) => (
                        <span
                          key={p}
                          className="-ms-5 h-[88px] w-[64px] overflow-hidden rounded-md border border-border bg-surface-card shadow-xs first:ms-0"
                          style={{ zIndex: 4 - k, transform: `rotate(${(k - (Math.min(g.length, 4) - 1) / 2) * 4}deg)` }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {thumbs[p] && <img src={thumbs[p]} alt="" className="h-full w-full object-contain" />}
                        </span>
                      ))}
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-text-primary">{fmt(t.fileN, { n: i + 1 })}</span>
                      <span className="font-mono text-text-secondary" dir="ltr">
                        {g.length === 1 ? g[0] + 1 : `${g[0] + 1}-${g[g.length - 1] + 1}`}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end">
                <Button size="lg" className="gap-1.5" isLoading={busy} onClick={run}>
                  <Download size={16} aria-hidden="true" />
                  {groups.length > 1 ? t.splitZip : t.split}
                </Button>
              </div>
            </div>
          )}
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
