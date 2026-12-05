"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, ErrorText, Field, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { samplePdf } from "./_pdf/sample";
import { alternateMix, mixOrder } from "./_pdf-5/core";
import { PdfResult, useJob } from "./_pdf-5/ui";

export default function AlternateMixPdf({ t, c }: ToolProps) {
  const a = usePdfFile();
  const b = usePdfFile();
  const [takeA, setTakeA] = useState<number | null>(1);
  const [takeB, setTakeB] = useState<number | null>(1);
  const [reverseA, setReverseA] = useState(false);
  const [reverseB, setReverseB] = useState(false);
  const [startB, setStartB] = useState(false);
  const [leftover, setLeftover] = useState<"append" | "drop">("append");
  const opts = { takeA: takeA ?? 1, takeB: takeB ?? 1, reverseA, reverseB, startB, leftover };
  const job = useJob<Uint8Array>([a.bytes, b.bytes, takeA, takeB, reverseA, reverseB, startB, leftover]);
  const order = useMemo(() => (a.pages && b.pages ? mixOrder(a.pages, b.pages, opts) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [a.pages, b.pages, takeA, takeB, reverseA, reverseB, startB, leftover]);

  const sampleA = async () => {
    if (!b.file) samplePdf({ pages: 3, hue: 150, title: "Document B", file: "document-b.pdf" }).then((f) => b.pick(f));
    return [await samplePdf({ pages: 4, hue: 210, title: "Document A", file: "document-a.pdf" })];
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label={t.fileA}>
          <PdfInput pdf={a} t={t} c={c} sample={sampleA} />
        </Field>
        <Field label={t.fileB}>
          <PdfInput pdf={b} t={t} c={c} sample={async () => [await samplePdf({ pages: 3, hue: 150, title: "Document B", file: "document-b.pdf" })]} />
        </Field>
      </div>
      <Controls>
        <div className="w-36">
          <NumberField label={t.takeA} value={takeA} onChange={setTakeA} min={1} max={50} step={1} />
        </div>
        <div className="w-36">
          <NumberField label={t.takeB} value={takeB} onChange={setTakeB} min={1} max={50} step={1} />
        </div>
        <Segmented
          showLabel
          label={t.startWith}
          value={startB ? "b" : "a"}
          onChange={(v) => setStartB(v === "b")}
          options={[
            { value: "a", label: t.startA },
            { value: "b", label: t.startB },
          ]}
        />
        <Segmented
          showLabel
          label={t.leftover}
          value={leftover}
          onChange={setLeftover}
          options={[
            { value: "append", label: t.append },
            { value: "drop", label: t.drop },
          ]}
        />
        <div className="flex w-full flex-wrap gap-x-6 gap-y-2">
          <Check label={t.reverseA} v={reverseA} set={setReverseA} />
          <Check label={t.reverseB} v={reverseB} set={setReverseB} />
        </div>
      </Controls>
      {order.length > 0 && (
        <div className="panel space-y-2">
          <p className="text-sm font-medium text-text-primary">{fmt(t.orderTitle, { n: order.length })}</p>
          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {order.slice(0, 120).map(([s, i], k) => (
              <span key={k} className={s === 0 ? "rounded-md bg-brand-primary-light px-1.5 py-0.5 text-xs tabular-nums text-brand-primary" : "rounded-md border border-border bg-surface-section px-1.5 py-0.5 text-xs tabular-nums text-text-secondary"}>
                {s === 0 ? "A" : "B"}
                {i + 1}
              </span>
            ))}
            {order.length > 120 && <span className="text-xs text-text-tertiary">…</span>}
          </div>
        </div>
      )}
      {a.ready && b.ready && (
        <Button size="lg" isLoading={job.busy} onClick={() => job.run(async () => (await alternateMix(a.bytes!, b.bytes!, opts)).bytes, t.failed)}>
          {t.run}
        </Button>
      )}
      <ErrorText msg={job.err} />
      <PdfResult c={c} t={t} bytes={job.res} filename={`${baseName(a.file?.name ?? "document")}-mixed.pdf`} extra={fmt(t.pageCount, { n: order.length })} />
    </div>
  );
}
