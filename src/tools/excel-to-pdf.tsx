"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Print } from "@/components/icons";
import { Check, Controls, ErrorText, FileDrop, FileResult, MoreOptions, Panel, Segmented, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { BOOK_ACCEPT, readBook, sampleBook, type ReadSheet } from "./_data-2/sheet";
import { loadPdfLib, openPdfjs, renderPageWidth } from "./_pdf/core";
import { printHtml } from "./_pdf-2/ui";
import { escapeHtml, paperById } from "./_pdf-2/util";
import { sheetsToPdf } from "./_pdf-6/sheetpdf";
import { isNumeric } from "./_pdf-6/sheetlayout";

const PAPER_IDS = ["a4", "letter", "legal", "a3", "tabloid", "a5"];
type Orient = "auto" | "portrait" | "landscape";
type Out = { blob: Blob; pages: number; font: number; missing: string[]; landscape: boolean };

const cellText = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v));

/** Same table as HTML, for the browser's own Print to PDF (any language, any script). */
function tableHtml(sheets: { name: string; rows: string[][] }[], o: { header: boolean; gridlines: boolean; zebra: boolean; paper: string; landscape: boolean; title: boolean }) {
  const p = paperById(o.paper);
  const body = sheets
    .map((s) => {
      const [head, ...rest] = o.header ? s.rows : [null, ...s.rows];
      const num = (c: number) => rest.filter((r) => r && (r[c] ?? "").trim()).every((r) => isNumeric(r![c] ?? ""));
      const w = Math.max(0, ...s.rows.map((r) => r.length));
      const tr = (r: string[], tag: "td" | "th") => `<tr>${Array.from({ length: w }, (_, c) => `<${tag}${tag === "td" && num(c) ? ' class="n"' : ""}>${escapeHtml(r[c] ?? "")}</${tag}>`).join("")}</tr>`;
      return `${o.title ? `<h2>${escapeHtml(s.name)}</h2>` : ""}<table>${head ? `<thead>${tr(head, "th")}</thead>` : ""}<tbody>${rest.map((r) => tr(r!, "td")).join("")}</tbody></table>`;
    })
    .join('<div class="br"></div>');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(sheets[0]?.name ?? "Sheet")}</title><style>
@page{size:${p ? `${Math.round(p.w / 2.835)}mm ${Math.round(p.h / 2.835)}mm` : "A4"} ${o.landscape ? "landscape" : "portrait"};margin:12mm}
body{font:9pt/1.3 system-ui,"Segoe UI",Roboto,"Noto Sans",sans-serif;color:#111}
h2{font-size:10pt;color:#555;margin:0 0 6px}
table{border-collapse:collapse;width:100%;table-layout:auto}
th,td{padding:3px 5px;text-align:start;vertical-align:top;overflow-wrap:anywhere;${o.gridlines ? "border:0.5pt solid #bbb;" : ""}}
th{background:#eceef2;font-weight:600}
td.n{text-align:end;font-variant-numeric:tabular-nums}
${o.zebra ? "tbody tr:nth-child(even) td{background:#f6f7f9}" : ""}
thead{display:table-header-group}tr{break-inside:avoid}.br{break-after:page}
</style></head><body dir="auto">${body}</body></html>`;
}

export default function ExcelToPdf({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [book, setBook] = useState<ReadSheet[] | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [paper, setPaper] = useState("a4");
  const [orient, setOrient] = useState<Orient>("auto");
  const [header, setHeader] = useState(true);
  const [gridlines, setGridlines] = useState(true);
  const [zebra, setZebra] = useState(true);
  const [title, setTitle] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [out, setOut] = useState<Out | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const preview = useRef<HTMLDivElement>(null);

  const load = async (f: File) => {
    setFile(f);
    setBook(null);
    setOut(null);
    setErr("");
    try {
      const b = await readBook(f, true);
      setBook(b);
      setPick(new Set(b.map((s, i) => (!s.hidden && s.aoa.length ? i : -1)).filter((i) => i >= 0)));
    } catch {
      setErr(t.readFailed);
    }
  };

  const chosen = book ? book.filter((_, i) => pick.has(i)).map((s) => ({ name: s.name, rows: s.aoa.map((r) => r.map(cellText)) })) : [];

  // Build the PDF shortly after any change.
  useEffect(() => {
    if (!book || !chosen.length) return setOut(null);
    let live = true;
    const id = setTimeout(async () => {
      setBusy(true);
      try {
        const lib = await loadPdfLib();
        const p = paperById(paper) ?? { w: 595.28, h: 841.89 };
        const make = (land: boolean) =>
          sheetsToPdf(lib, chosen, { pageW: land ? p.h : p.w, pageH: land ? p.w : p.h, header, gridlines, zebra, title, pageNumbers: numbers, pageLabel: "{n} / {m}" });
        let land = orient === "landscape";
        let r = await make(land);
        // Auto: switch to landscape when portrait would need small print or split columns.
        if (orient === "auto" && Math.min(...r.fonts) < 8) {
          const r2 = await make(true);
          if (Math.min(...r2.fonts) > Math.min(...r.fonts)) {
            r = r2;
            land = true;
          }
        }
        if (!live) return;
        setOut({ blob: new Blob([r.bytes as BlobPart], { type: "application/pdf" }), pages: r.pages, font: Math.min(...r.fonts), missing: r.missing, landscape: land });
        setErr("");
        // First page preview.
        const doc = await openPdfjs(r.bytes);
        const width = Math.min(560, preview.current?.clientWidth || 560);
        const cv = await renderPageWidth(doc, 1, width * (window.devicePixelRatio || 1));
        doc.destroy();
        if (live && preview.current) {
          cv.style.width = "100%";
          cv.style.height = "auto";
          cv.className = "block rounded-lg border border-border bg-white";
          cv.setAttribute("aria-label", t.previewLabel);
          cv.setAttribute("role", "img");
          preview.current.replaceChildren(cv);
        }
      } catch {
        if (live) setErr(t.failed);
      }
      if (live) setBusy(false);
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, [...pick].join(","), paper, orient, header, gridlines, zebra, title, numbers]);

  if (!file) return <FileDrop accept={BOOK_ACCEPT} onFiles={(f) => f[0] && load(f[0])} c={c} hint={t.hint} sample={async () => [await sampleBook()]} />;

  return (
    <div className="space-y-4">
      <Panel className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 text-sm">
          <p className="truncate font-medium text-text-primary" dir="auto">
            {file.name}
          </p>
          <p className="text-text-tertiary">{book ? fmt(t.sheetsN, { n: book.length }) + " · " + formatBytes(file.size) : c.processing}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => (setFile(null), setBook(null), setOut(null))}>
          {c.change}
        </Button>
      </Panel>
      <ErrorText msg={err} />
      {book && (
        <>
          {book.length > 1 && (
            <Panel>
              <fieldset>
                <legend className="label">{t.sheets}</legend>
                <div className="flex flex-wrap gap-x-4">
                  {book.map((s, i) => (
                    <Check
                      key={i}
                      label={
                        <span dir="auto">
                          {s.name} <span className="text-text-tertiary">{s.hidden ? t.hidden : fmt(t.rowsN, { n: s.aoa.length })}</span>
                        </span>
                      }
                      v={pick.has(i)}
                      set={(on) =>
                        setPick((p) => {
                          const n = new Set(p);
                          if (on) n.add(i);
                          else n.delete(i);
                          return n;
                        })
                      }
                    />
                  ))}
                </div>
              </fieldset>
            </Panel>
          )}
          <Controls>
            <Select label={t.paper} value={paper} onChange={setPaper} containerClassName="w-36" options={PAPER_IDS.map((id) => ({ value: id, label: paperById(id)?.name ?? id }))} />
            <Segmented
              showLabel
              label={t.orientation}
              value={orient}
              onChange={setOrient}
              options={[
                { value: "auto", label: t.o_auto },
                { value: "portrait", label: t.o_portrait },
                { value: "landscape", label: t.o_landscape },
              ]}
            />
            <MoreOptions c={c} className="w-full">
              <Check label={t.headerRow} v={header} set={setHeader} />
              <Check label={t.gridlines} v={gridlines} set={setGridlines} />
              <Check label={t.zebra} v={zebra} set={setZebra} />
              <Check label={t.sheetTitle} v={title} set={setTitle} />
              <Check label={t.pageNumbers} v={numbers} set={setNumbers} />
            </MoreOptions>
          </Controls>
          {!chosen.length && <p className="text-sm text-text-secondary">{t.pickSheet}</p>}
          {chosen.length > 0 && (
            <div className="grid items-start gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div ref={preview} className="min-h-40 min-w-0" aria-busy={busy} />
              <div className="min-w-0 space-y-3">
                {out && (
                  <>
                    <FileResult c={c} blob={out.blob} filename={`${baseName(file.name)}.pdf`} />
                    <p className="text-sm text-text-secondary">{fmt(t.summary, { pages: out.pages, font: out.font, orient: out.landscape ? t.o_landscape : t.o_portrait })}</p>
                    {out.font <= 6 && <p className="text-xs text-text-tertiary">{t.smallPrint}</p>}
                    {out.missing.length > 0 && (
                      <p className="rounded-xl border border-semantic-warning/40 bg-semantic-warning/10 p-3 text-sm text-text-primary">
                        {fmt(t.missing, { chars: out.missing.slice(0, 12).join(" ") })}
                      </p>
                    )}
                  </>
                )}
                <Button
                  variant={out?.missing.length ? "primary" : "secondary"}
                  className="gap-1.5"
                  onClick={() => printHtml(tableHtml(chosen, { header, gridlines, zebra, paper, landscape: out?.landscape ?? orient === "landscape", title }))}
                >
                  <Print size={15} aria-hidden="true" />
                  {t.print}
                </Button>
                <p className="text-xs text-text-tertiary">{t.printHint}</p>
              </div>
            </div>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
