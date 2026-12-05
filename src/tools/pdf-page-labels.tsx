"use client";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { samplePdf } from "./_pdf/sample";
import { labelFor, open, readLabels, writeLabels, type LabelRule, type LabelStyle } from "./_pdf-5/core";
import { Note, PagesPreview, PdfResult, useJob } from "./_pdf-5/ui";

export default function PdfPageLabels({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [rules, setRules] = useState<LabelRule[]>([]);
  const [existing, setExisting] = useState(0);
  const [front, setFront] = useState<number | null>(4);
  const job = useJob<Uint8Array>([pdf.bytes, rules]);

  useEffect(() => {
    setRules([]);
    setExisting(0);
    if (!pdf.bytes) return;
    open(pdf.bytes)
      .then(readLabels)
      .then((r) => {
        setExisting(r.length);
        setRules(r.length ? r : [{ start: 0, style: "D", prefix: "", first: 1 }]);
      })
      .catch(() => setRules([{ start: 0, style: "D", prefix: "", first: 1 }]));
  }, [pdf.bytes]);

  const styles: { value: LabelStyle; label: string }[] = [
    { value: "D", label: t.decimal },
    { value: "r", label: t.romanLower },
    { value: "R", label: t.romanUpper },
    { value: "a", label: t.lettersLower },
    { value: "A", label: t.lettersUpper },
    { value: "none", label: t.prefixOnly },
  ];
  const set = (i: number, patch: Partial<LabelRule>) => setRules(rules.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const sorted = [...rules].sort((a, b) => a.start - b.start);
  const dupes = new Set(rules.map((r) => r.start)).size !== rules.length;
  const presetFront = () => {
    const n = Math.min(Math.max(1, front ?? 1), Math.max(1, pdf.pages - 1));
    setRules([
      { start: 0, style: "r", prefix: "", first: 1 },
      { start: n, style: "D", prefix: "", first: 1 },
    ]);
  };
  const add = () => {
    const last = sorted[sorted.length - 1]?.start ?? -1;
    setRules([...rules, { start: Math.min(pdf.pages - 1, last + 1), style: "D", prefix: "", first: 1 }]);
  };

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={async () => [await samplePdf({ pages: 10, title: "Annual report" })]} />
      {pdf.ready && (
        <>
          <Note>{existing ? fmt(t.found, { n: existing }) : t.noneFound}</Note>
          <Controls>
            <div className="w-36">
              <NumberField label={t.frontPages} value={front} onChange={setFront} min={1} max={Math.max(1, pdf.pages - 1)} step={1} />
            </div>
            <Button variant="secondary" className="mb-0.5" onClick={presetFront}>
              {t.presetFront}
            </Button>
            <Button variant="secondary" className="mb-0.5" onClick={() => setRules([{ start: 0, style: "D", prefix: "", first: 1 }])}>
              {t.presetPlain}
            </Button>
          </Controls>
          <div className="space-y-2">
            {rules.map((r, i) => (
              <div key={i} className="panel flex flex-wrap items-end gap-3">
                <div className="w-32">
                  <NumberField label={t.fromPage} value={r.start + 1} onChange={(v) => set(i, { start: Math.min(pdf.pages, Math.max(1, v ?? 1)) - 1 })} min={1} max={pdf.pages} step={1} />
                </div>
                <Select label={t.style} value={r.style} onChange={(v) => set(i, { style: v as LabelStyle })} options={styles} containerClassName="w-44" />
                <div className="w-36">
                  <Input label={t.prefix} value={r.prefix} onChange={(e) => set(i, { prefix: e.target.value })} placeholder="A-" dir="auto" />
                </div>
                {r.style !== "none" && (
                  <div className="w-32">
                    <NumberField label={t.startAt} value={r.first} onChange={(v) => set(i, { first: Math.max(1, v ?? 1) })} min={1} step={1} />
                  </div>
                )}
                <span className="mb-2 text-sm text-text-secondary" dir="ltr">
                  {labelFor(r.start, rules)}, {labelFor(r.start + 1, rules)}…
                </span>
                <IconButton label={c.remove} variant="ghost" className="ms-auto" disabled={rules.length < 2} onClick={() => setRules(rules.filter((_, k) => k !== i))}>
                  <Trash2 aria-hidden="true" />
                </IconButton>
              </div>
            ))}
            <Button variant="secondary" className="gap-1.5" onClick={add} disabled={rules.length >= pdf.pages}>
              <Plus size={15} aria-hidden="true" />
              {t.addRange}
            </Button>
          </div>
          {dupes && <ErrorText msg={t.dupes} />}
          <div className="flex flex-wrap gap-2">
            <Button size="lg" isLoading={job.busy} disabled={dupes} onClick={() => job.run(() => writeLabels(pdf.bytes!, rules), t.failed)}>
              {t.run}
            </Button>
            {existing > 0 && (
              <Button size="lg" variant="ghost" onClick={() => job.run(() => writeLabels(pdf.bytes!, null), t.failed)}>
                {t.removeAll}
              </Button>
            )}
          </div>
          <Note>{t.viewerNote}</Note>
        </>
      )}
      <ErrorText msg={job.err} />
      <PdfResult c={c} t={t} bytes={job.res} filename={`${baseName(pdf.file?.name ?? "document")}-labelled.pdf`} preview={false} />
      {pdf.ready && <PagesPreview bytes={pdf.bytes} t={t} max={40} labels={(i) => <span dir="ltr">{labelFor(i, rules)}</span>} />}
    </div>
  );
}
