"use client";
import { useState } from "react";
import type { PDFDocument } from "pdf-lib";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, Controls, ErrorText, baseName, type ToolProps, useResultCard } from "./kit";
import { openPdfLib, pdfBlob, tryRanges } from "./_pdf/core";
import { DATE_FORMATS, formatDate, formatTime } from "./_pdf/datefmt";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { RangeField, StampLayout, StampPreview, StyleControls, defaultStyle, stampPages, type Pos, type Style } from "./_pdf/stamp";

const SLOTS: Pos[] = ["tl", "tc", "tr", "bl", "bc", "br"];

export default function PdfHeaderFooter({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const [slots, setSlots] = useState<Record<string, string>>({ tl: "{file}", tc: "", tr: "{date}", bl: "", bc: "", br: "{page} / {total}" });
  const [dateFmt, setDateFmt] = useState<string>("YYYY-MM-DD");
  const [start, setStart] = useState<number | null>(1);
  const [skipFirst, setSkipFirst] = useState(false);
  const [range, setRange] = useState("");
  const [style, setStyle] = useState<Style>({ ...defaultStyle, size: 9, color: "#444444", margin: 24 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const parsed = tryRanges(range, pdf.pages);
  const targets = parsed?.filter((i) => !(skipFirst && i === 0)) ?? null;
  const now = new Date();
  const fill = (tpl: string, k: number, title: string) =>
    tpl
      .replaceAll("{page}", String((start ?? 1) + k))
      .replaceAll("{total}", String((targets?.length ?? 0) + (start ?? 1) - 1))
      .replaceAll("{file}", baseName(pdf.file?.name ?? ""))
      .replaceAll("{title}", title)
      .replaceAll("{date}", formatDate(now, dateFmt))
      .replaceAll("{time}", formatTime(now));
  const apply = async (doc: PDFDocument, idx: number[], kOf: (j: number) => number, title: string) =>
    stampPages(doc, idx, (j) => SLOTS.map((pos) => ({ pos, text: fill(slots[pos], kOf(j), title) })), style);

  const run = async () => {
    if (!pdf.bytes || !pdf.file || !targets) return;
    setBusy(true);
    setErr("");
    try {
      const doc = await openPdfLib(pdf.bytes);
      await apply(doc, targets, (j) => j, doc.getTitle() ?? "");
      res.show(pdfBlob(await doc.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-header-footer.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  const slot = (p: Pos) => (
    <div key={p} className="min-w-0">
      <Input label={t[p]} dir="auto" value={slots[p]} onChange={(e) => setSlots({ ...slots, [p]: e.target.value })} />
    </div>
  );
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <StampLayout
            preview={<StampPreview bytes={pdf.bytes} pageIndex={targets?.[0] ?? -1} label={t.preview} deps={[slots, dateFmt, start, style, range, skipFirst]} apply={(doc) => apply(doc, [0], () => 0, "")} />}
            action={
              <div className="flex justify-end">
                <Button className="w-full gap-1.5" isLoading={busy} disabled={!targets?.length || SLOTS.every((p) => !slots[p].trim())} onClick={run}>
                  <Download size={16} aria-hidden="true" />
                  {t.save}
                </Button>
              </div>
            }
          >
            <div className="panel space-y-4">
              <p className="text-sm font-medium text-text-primary">{t.header}</p>
              <div className="grid gap-3 sm:grid-cols-3">{(["tl", "tc", "tr"] as Pos[]).map(slot)}</div>
              <p className="text-sm font-medium text-text-primary">{t.footer}</p>
              <div className="grid gap-3 sm:grid-cols-3">{(["bl", "bc", "br"] as Pos[]).map(slot)}</div>
              <p className="font-mono text-xs text-text-tertiary" dir="ltr">
                {"{page} {total} {file} {title} {date} {time}"}
              </p>
              <p className="text-xs text-text-tertiary">{t.tokensHint}</p>
            </div>
            <Controls>
              <Select label={t.dateFormat} value={dateFmt} onChange={setDateFmt} containerClassName="w-52" options={DATE_FORMATS.map((f) => ({ value: f, label: formatDate(now, f) }))} />
              <NumberField label={t.startAt} value={start} onChange={setStart} min={0} max={99999} step={1} className="w-28" />
              <RangeField value={range} onChange={setRange} t={t} ok={!!parsed} />
              <Check label={t.skipFirst} v={skipFirst} set={setSkipFirst} />
              <MoreOptions c={c} className="w-full">
                <StyleControls style={style} set={setStyle} t={t} />
              </MoreOptions>
            </Controls>
          </StampLayout>
          <ErrorText msg={err} />
          {res.card}
        </>
      )}
    </div>
  );
}
