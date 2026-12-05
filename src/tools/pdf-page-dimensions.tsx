"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Segmented, Stat, Stats, baseName, type ToolProps } from "./kit";
import { loadPdfLib } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { pageList } from "./_pdf-2/inspect";
import { DataTable } from "./_pdf-2/ui";
import { fromPt, orientationOf, paperName, round } from "./_pdf-2/util";

type Unit = "mm" | "in" | "pt";
type B = [number, number, number, number] | null;
type PageRow = { n: number; w: number; h: number; rot: number; media: B; crop: B; trim: B; bleed: B; art: B };

export default function PdfPageDimensions({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [rows, setRows] = useState<PageRow[]>([]);
  const [unit, setUnit] = useState<Unit>("mm");
  const [boxes, setBoxes] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setRows([]);
    setErr("");
    if (!pdf.bytes) return;
    (async () => {
      const L = await loadPdfLib();
      const doc = await L.PDFDocument.load(pdf.bytes!, { updateMetadata: false });
      const read = (p: import("pdf-lib").PDFPage, key: string): B => {
        const a = p.node.lookup(L.PDFName.of(key));
        if (!(a instanceof L.PDFArray) || a.size() < 4) return null;
        const v = a.asArray().map((x) => (x instanceof L.PDFNumber ? x.asNumber() : 0));
        return [v[0], v[1], v[2], v[3]];
      };
      setRows(
        doc.getPages().map((p, i) => {
          const cb = p.getCropBox();
          const rot = ((p.getRotation().angle % 360) + 360) % 360;
          const m = p.getMediaBox();
          return {
            n: i + 1,
            w: rot % 180 ? cb.height : cb.width,
            h: rot % 180 ? cb.width : cb.height,
            rot,
            media: [m.x, m.y, m.x + m.width, m.y + m.height],
            crop: read(p, "CropBox"),
            trim: read(p, "TrimBox"),
            bleed: read(p, "BleedBox"),
            art: read(p, "ArtBox"),
          };
        }),
      );
    })().catch(() => setErr(t.failed));
  }, [pdf.bytes, t]);

  const u = (pt: number) => round(fromPt(pt, unit), unit === "pt" ? 1 : unit === "in" ? 2 : 1);
  const dims = (w: number, h: number) => `${u(w)} × ${u(h)} ${unit}`;
  const boxStr = (b: B) => (b ? dims(b[2] - b[0], b[3] - b[1]) : "-");

  const groups = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const r of rows) {
      const k = `${round(r.w, 1)}x${round(r.h, 1)}`;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r.n);
    }
    return [...map.entries()].map(([k, pages]) => {
      const [w, h] = k.split("x").map(Number);
      return { w, h, pages };
    });
  }, [rows]);

  const csv = [["page", `width_${unit}`, `height_${unit}`, "paper", "orientation", "rotation", "mediabox", "cropbox", "trimbox", "bleedbox", "artbox"].join(","), ...rows.map((r) => [r.n, u(r.w), u(r.h), paperName(r.w, r.h), orientationOf(r.w, r.h), r.rot, ...[r.media, r.crop, r.trim, r.bleed, r.art].map((b) => (b ? `"${b.map((v) => round(v, 2)).join(" ")}"` : ""))].join(","))].join("\n");

  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      <ErrorText msg={err} />
      {rows.length > 0 && (
        <>
          <Stats>
            <Stat label={t.pagesLabel} value={rows.length} />
            <Stat label={t.distinctSizes} value={groups.length} />
            <Stat label={t.portrait} value={rows.filter((r) => orientationOf(r.w, r.h) !== "landscape").length} />
            <Stat label={t.landscape} value={rows.filter((r) => orientationOf(r.w, r.h) === "landscape").length} />
          </Stats>
          <Controls>
            <Segmented
              label={t.unit}
              value={unit}
              onChange={setUnit}
              options={[
                { value: "mm", label: "mm" },
                { value: "in", label: "in" },
                { value: "pt", label: "pt" },
              ]}
            />
            <Check label={t.showBoxes} v={boxes} set={setBoxes} />
            <div className="ms-auto flex gap-2">
              <CopyButton text={csv} c={c} />
              <DownloadButton data={csv} filename={`${baseName(pdf.file?.name ?? "pdf")}-page-sizes.csv`} type="text/csv" c={c} />
            </div>
          </Controls>
          <DataTable
            head={[t.size, t.paper, t.orientation, t.onPages]}
            rows={groups.map((g) => [
              <span key="d" dir="ltr">
                {dims(g.w, g.h)}
              </span>,
              paperName(g.w, g.h) || t.custom,
              t[orientationOf(g.w, g.h)],
              <span key="p" dir="ltr">
                {pageList(g.pages)}
              </span>,
            ])}
          />
          <DataTable
            numeric={[0]}
            head={[t.page, t.size, t.paper, t.orientation, t.rotation, ...(boxes ? ["MediaBox", "CropBox", "TrimBox", "BleedBox", "ArtBox"] : [])]}
            rows={rows.map((r) => [
              r.n,
              <span key="d" dir="ltr">
                {dims(r.w, r.h)}
              </span>,
              paperName(r.w, r.h) || t.custom,
              t[orientationOf(r.w, r.h)],
              `${r.rot}°`,
              ...(boxes
                ? [r.media, r.crop, r.trim, r.bleed, r.art].map((b, i) => (
                    <span key={i} dir="ltr" title={b ? b.map((v) => round(v, 2)).join(" ") : ""}>
                      {boxStr(b)}
                    </span>
                  ))
                : []),
            ])}
          />
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      )}
    </div>
  );
}
