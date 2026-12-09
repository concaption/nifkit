"use client";
import { useState } from "react";
import type { PDFDocument } from "pdf-lib";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { Check, MoreOptions, Controls, ErrorText, baseName, type ToolProps, useResultCard } from "./kit";
import { openPdfLib, pdfBlob, tryRanges } from "./_pdf/core";
import { DATE_FORMATS, formatDate, formatTime, parseInputDate } from "./_pdf/datefmt";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { PositionPicker, RangeField, StampLayout, StampPreview, StyleControls, defaultStyle, stampPages, type Pos, type Style } from "./_pdf/stamp";
import { toInput } from "./dates";

export default function PdfAddDate({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const [date, setDate] = useState(() => toInput(new Date()));
  const [fmtKey, setFmtKey] = useState<string>("long");
  const [prefix, setPrefix] = useState("");
  const [withTime, setWithTime] = useState(false);
  const [pos, setPos] = useState<Pos>("tr");
  const [range, setRange] = useState("");
  const [style, setStyle] = useState<Style>({ ...defaultStyle, size: 10 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const targets = tryRanges(range, pdf.pages);
  const d = parseInputDate(date);
  const text = `${prefix ? prefix + " " : ""}${formatDate(d, fmtKey)}${withTime ? ` ${formatTime(new Date())}` : ""}`;
  const apply = (doc: PDFDocument, idx: number[]) => stampPages(doc, idx, () => [{ pos, text }], style);
  const run = async () => {
    if (!pdf.bytes || !pdf.file || !targets) return;
    setBusy(true);
    setErr("");
    try {
      const doc = await openPdfLib(pdf.bytes);
      await apply(doc, targets);
      res.show(pdfBlob(await doc.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-dated.pdf`);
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
          <StampLayout
            preview={<StampPreview bytes={pdf.bytes} pageIndex={targets?.[0] ?? -1} label={t.preview} deps={[text, pos, style]} apply={(doc) => apply(doc, [0])} />}
            action={
              <div className="flex justify-end">
                <Button className="w-full gap-1.5" isLoading={busy} disabled={!targets?.length} onClick={run}>
                  <Download size={16} aria-hidden="true" />
                  {t.save}
                </Button>
              </div>
            }
          >
            <Controls>
              <div className="w-44">
                <DatePicker label={t.date} value={date} onChange={setDate} />
              </div>
              <Select label={t.dateFormat} value={fmtKey} onChange={setFmtKey} containerClassName="w-56" options={DATE_FORMATS.map((f) => ({ value: f, label: formatDate(d, f) }))} />
              <div className="min-w-44 flex-1">
                <Input label={t.prefix} placeholder={t.prefixPlaceholder} dir="auto" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
              </div>
              <Check label={t.withTime} v={withTime} set={setWithTime} />
              <PositionPicker value={pos} onChange={setPos} label={t.position} labels={t} />
              <MoreOptions c={c} className="w-full">
                <StyleControls style={style} set={setStyle} t={t} />
                <RangeField value={range} onChange={setRange} t={t} ok={!!targets} />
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
