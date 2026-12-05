"use client";
import { useEffect, useState } from "react";
import { ErrorText, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { loadPdfLib, openPdfLib } from "./_pdf/core";
import { pdfSample } from "./_pdf/sample";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

type Cat = "images" | "fonts" | "content" | "forms" | "attachments" | "metadata" | "icc" | "other";
type ImageRow = { ref: string; w: number; h: number; filter: string; size: number; pages: number[] };
type FontRow = { name: string; type: string; size: number };
type Report = { total: number; cats: Record<Cat, number>; images: ImageRow[]; fonts: FontRow[]; pages: { n: number; content: number; images: number }[]; overhead: number };

const COLORS: Record<Cat, string> = { images: "#3b82f6", fonts: "#a855f7", content: "#10b981", forms: "#f59e0b", attachments: "#ef4444", metadata: "#64748b", icc: "#ec4899", other: "#94a3b8" };

async function analyze(bytes: Uint8Array, fileSize: number): Promise<Report> {
  const { PDFName, PDFDict, PDFRawStream, PDFRef, PDFArray, PDFNumber } = await loadPdfLib();
  const doc = await openPdfLib(bytes);
  const ctx = doc.context;
  const N = (s: string) => PDFName.of(s);
  const sizeOf = new Map<string, number>();
  const cat = new Map<string, Cat>();
  for (const [ref, o] of ctx.enumerateIndirectObjects()) if (o instanceof PDFRawStream) sizeOf.set(ref.toString(), o.contents.length);

  const fonts: FontRow[] = [];
  const images: ImageRow[] = [];
  const imgByRef = new Map<string, ImageRow>();
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    const k = ref.toString();
    const d = o instanceof PDFRawStream ? o.dict : o instanceof PDFDict ? o : null;
    if (!d) continue;
    const type = d.get(N("Type")),
      sub = d.get(N("Subtype"));
    if (o instanceof PDFRawStream) {
      if (sub === N("Image")) {
        cat.set(k, "images");
        const num = (key: string) => {
          const v = d.lookup(N(key));
          return v instanceof PDFNumber ? v.asNumber() : 0;
        };
        const f = d.lookup(N("Filter"));
        const filter = f instanceof PDFName ? f.asString().slice(1) : f instanceof PDFArray ? f.asArray().map((x) => x.toString().slice(1)).join("+") : "raw";
        const row = { ref: k, w: num("Width"), h: num("Height"), filter, size: o.contents.length, pages: [] };
        images.push(row);
        imgByRef.set(k, row);
      } else if (sub === N("Form")) cat.set(k, "forms");
      else if (type === N("EmbeddedFile")) cat.set(k, "attachments");
      else if (type === N("Metadata")) cat.set(k, "metadata");
      else if (d.get(N("N")) && d.get(N("Alternate")) !== undefined) cat.set(k, "icc");
    }
    if (type === N("FontDescriptor")) {
      for (const key of ["FontFile", "FontFile2", "FontFile3"]) {
        const ff = d.get(N(key));
        if (ff instanceof PDFRef) {
          const s = sizeOf.get(ff.toString()) ?? 0;
          cat.set(ff.toString(), "fonts");
          const fn = d.get(N("FontName"));
          fonts.push({ name: fn ? fn.toString().slice(1).replace(/^[A-Z]{6}\+/, "") : "?", type: key === "FontFile" ? "Type 1" : key === "FontFile2" ? "TrueType" : "CFF/OpenType", size: s });
        }
      }
    }
  }

  // Page content streams, and which images each page uses (one level of form XObjects).
  const pages = doc.getPages().map((p, i) => {
    let content = 0,
      imgs = 0;
    const c = p.node.get(N("Contents"));
    const refs = c instanceof PDFRef ? [c] : c instanceof PDFArray ? c.asArray() : [];
    for (const r of refs)
      if (r instanceof PDFRef) {
        content += sizeOf.get(r.toString()) ?? 0;
        if (!cat.has(r.toString())) cat.set(r.toString(), "content");
      }
    const seen = new Set<string>();
    const walkRes = (res: unknown, depth: number) => {
      if (!(res instanceof PDFDict) || depth > 3) return;
      const xo = res.lookup(N("XObject"));
      if (!(xo instanceof PDFDict)) return;
      for (const [, v] of xo.entries()) {
        if (!(v instanceof PDFRef) || seen.has(v.toString())) continue;
        seen.add(v.toString());
        const row = imgByRef.get(v.toString());
        if (row) {
          imgs += row.size;
          if (!row.pages.includes(i + 1)) row.pages.push(i + 1);
        } else {
          const f = ctx.lookup(v);
          if (f instanceof PDFRawStream) walkRes(f.dict.lookup(N("Resources")), depth + 1);
        }
      }
    };
    walkRes(p.node.Resources(), 0);
    return { n: i + 1, content, images: imgs };
  });

  const cats: Record<Cat, number> = { images: 0, fonts: 0, content: 0, forms: 0, attachments: 0, metadata: 0, icc: 0, other: 0 };
  let streams = 0;
  for (const [k, s] of sizeOf) {
    cats[cat.get(k) ?? "other"] += s;
    streams += s;
  }
  return { total: fileSize, cats, images: images.sort((a, b) => b.size - a.size), fonts: fonts.sort((a, b) => b.size - a.size), pages, overhead: Math.max(0, fileSize - streams) };
}

export default function PdfSizeAnalyzer({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [r, setR] = useState<Report | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    setR(null);
    if (!pdf.bytes || !pdf.file) return;
    analyze(pdf.bytes, pdf.bytes.length)
      .then(setR)
      .catch(() => setErr(t.failed));
  }, [pdf.bytes, pdf.file, t.failed]);
  const parts = r ? (Object.entries(r.cats) as [Cat, number][]).map(([k, v]): [Cat, number] => [k, k === "other" ? v + r.overhead : v]).filter(([, v]) => v > 0) : [];
  const sum = parts.reduce((a, [, v]) => a + v, 0) || 1;
  const heavy = r ? [...r.pages].sort((a, b) => b.content + b.images - (a.content + a.images)).slice(0, 10) : [];
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={pdfSample({ photo: true, pages: 3 })} />
      <ErrorText msg={err} />
      {r && (
        <>
          <Stats>
            <Stat label={t.fileSize} value={formatBytes(r.total)} />
            <Stat label={t.pagesStat} value={pdf.pages} hint={fmt(t.perPage, { size: formatBytes(r.total / Math.max(1, pdf.pages)) })} />
            <Stat label={t.images} value={r.images.length} hint={formatBytes(r.cats.images)} />
            <Stat label={t.fonts} value={r.fonts.length} hint={formatBytes(r.cats.fonts)} />
          </Stats>
          <div className="panel space-y-3">
            <p className="text-sm font-medium text-text-primary">{t.breakdown}</p>
            <div className="flex h-4 w-full overflow-hidden rounded-full bg-surface-section" role="img" aria-label={t.breakdown}>
              {parts.map(([k, v]) => (
                <span key={k} style={{ width: `${(v / sum) * 100}%`, background: COLORS[k] }} />
              ))}
            </div>
            <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
              {parts
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => (
                  <li key={k} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLORS[k] }} />
                    <span className="text-text-primary">{t[`cat_${k}`]}</span>
                    <span className="ms-auto text-text-secondary tabular-nums">
                      {formatBytes(v)} · {Math.round((v / sum) * 100)}%
                    </span>
                  </li>
                ))}
            </ul>
            {r.cats.images / sum > 0.5 && <p className="text-sm text-text-secondary">{t.tipImages}</p>}
            {r.cats.fonts / sum > 0.3 && <p className="text-sm text-text-secondary">{t.tipFonts}</p>}
          </div>
          {r.images.length > 0 && (
            <div className="panel overflow-auto">
              <p className="mb-2 text-sm font-medium text-text-primary">{t.largestImages}</p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-start text-xs text-text-tertiary">
                    <th className="py-1 text-start font-medium">{t.dimensions}</th>
                    <th className="py-1 text-start font-medium">{t.encoding}</th>
                    <th className="py-1 text-start font-medium">{t.onPages}</th>
                    <th className="py-1 text-end font-medium">{t.size}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {r.images.slice(0, 15).map((im) => (
                    <tr key={im.ref}>
                      <td className="py-1.5 tabular-nums">
                        {im.w} x {im.h}
                      </td>
                      <td className="py-1.5 font-mono text-xs">{im.filter}</td>
                      <td className="py-1.5 tabular-nums text-text-secondary">{im.pages.slice(0, 8).join(", ") + (im.pages.length > 8 ? "..." : "") || "-"}</td>
                      <td className="py-1.5 text-end tabular-nums">{formatBytes(im.size)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {r.fonts.length > 0 && (
              <div className="panel overflow-auto">
                <p className="mb-2 text-sm font-medium text-text-primary">{t.embeddedFonts}</p>
                <ul className="divide-y divide-border text-sm">
                  {r.fonts.slice(0, 20).map((f, i) => (
                    <li key={i} className="flex items-center gap-2 py-1.5">
                      <span className="min-w-0 flex-1 truncate">{f.name}</span>
                      <span className="text-xs text-text-tertiary">{f.type}</span>
                      <span className="tabular-nums text-text-secondary">{formatBytes(f.size)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="panel overflow-auto">
              <p className="mb-2 text-sm font-medium text-text-primary">{t.heaviestPages}</p>
              <ul className="divide-y divide-border text-sm">
                {heavy.map((p) => (
                  <li key={p.n} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1">{fmt(t.page, { n: p.n })}</span>
                    <span className="text-xs text-text-tertiary tabular-nums">{fmt(t.pageSplit, { content: formatBytes(p.content), images: formatBytes(p.images) })}</span>
                    <span className="tabular-nums text-text-secondary">{formatBytes(p.content + p.images)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      )}
    </div>
  );
}
