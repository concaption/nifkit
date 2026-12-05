"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, MoreOptions, Output, Panel, PaneHeader, Segmented, baseName, type ToolProps } from "./kit";
import { CsvInput, useCsv } from "./_data-4/csv-input";

const SAMPLE = "Product,Category,Price,Stock\nNotebook,Stationery,4.99,120\nDesk lamp,Lighting,29.00,15\nMonitor arm,Office,79.50,8\nUSB-C hub,Electronics,34.90,42";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NUM = /^\s*[-+]?[$€£¥]?\s*\d[\d,]*(\.\d+)?\s*%?\s*$/;

export default function CsvToHtml({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE);
  const { state } = csv;
  const [style, setStyle] = useState<"styled" | "plain" | "bootstrap" | "tailwind">("styled");
  const [striped, setStriped] = useState(true);
  const [bordered, setBordered] = useState(true);
  const [compact, setCompact] = useState(false);
  const [alignNum, setAlignNum] = useState(true);
  const [escape, setEscape] = useState(true);
  const [indent, setIndent] = useState(true);
  const [fullDoc, setFullDoc] = useState(false);
  const [caption, setCaption] = useState("");
  const [cls, setCls] = useState("data-table");

  const html = useMemo(() => {
    if (!state.rows.length) return "";
    const n = indent ? "\n" : "";
    const i = (d: number) => (indent ? "  ".repeat(d) : "");
    const e = (s: string) => (escape ? esc(s) : s);
    const width = state.cols.length;
    const numCol = state.cols.map((_, j) => alignNum && state.body.length > 0 && state.body.every((r) => !r[j]?.trim() || NUM.test(r[j])));
    const k = cls.trim().replace(/[^a-zA-Z0-9_-]/g, "") || "data-table";
    const tableClass =
      style === "bootstrap"
        ? ["table", striped && "table-striped", bordered && "table-bordered", compact && "table-sm"].filter(Boolean).join(" ")
        : style === "tailwind"
          ? "min-w-full divide-y divide-gray-200 text-sm"
          : style === "styled"
            ? k
            : "";
    const cell = (tag: "th" | "td", v: string, j: number) => {
      const twc = style === "tailwind" ? (tag === "th" ? "px-4 py-2 text-left font-semibold text-gray-900" : "px-4 py-2 text-gray-700") + (numCol[j] ? " text-right" : "") : "";
      const attrs = twc ? ` class="${twc}"` : numCol[j] && style !== "tailwind" ? ` style="text-align: right"` : "";
      return `<${tag}${tag === "th" ? ' scope="col"' : ""}${attrs}>${e(v ?? "")}</${tag}>`;
    };
    const lines: string[] = [];
    lines.push(`<table${tableClass ? ` class="${tableClass}"` : ""}>`);
    if (caption.trim()) lines.push(`${i(1)}<caption>${e(caption.trim())}</caption>`);
    if (state.header) {
      lines.push(`${i(1)}<thead${style === "tailwind" ? ' class="bg-gray-50"' : ""}>`, `${i(2)}<tr>`);
      for (let j = 0; j < width; j++) lines.push(i(3) + cell("th", state.rows[0][j] ?? "", j));
      lines.push(`${i(2)}</tr>`, `${i(1)}</thead>`);
    }
    lines.push(`${i(1)}<tbody${style === "tailwind" ? ` class="divide-y divide-gray-100${striped ? " [&>tr:nth-child(even)]:bg-gray-50" : ""}"` : ""}>`);
    for (const r of state.body) {
      lines.push(`${i(2)}<tr>`);
      for (let j = 0; j < width; j++) lines.push(i(3) + cell("td", r[j] ?? "", j));
      lines.push(`${i(2)}</tr>`);
    }
    lines.push(`${i(1)}</tbody>`, "</table>");
    let out = lines.join(n);
    if (style === "styled") {
      const pad = compact ? "6px 10px" : "10px 14px";
      const css = [
        `.${k} { border-collapse: collapse; width: 100%; font: 14px/1.4 system-ui, sans-serif; color: #1f2937; }`,
        `.${k} caption { caption-side: top; text-align: left; font-weight: 600; padding: 0 0 8px; }`,
        `.${k} th, .${k} td { padding: ${pad}; text-align: left;${bordered ? " border: 1px solid #e5e7eb;" : " border-bottom: 1px solid #e5e7eb;"} }`,
        `.${k} thead th { background: #f3f4f6; font-weight: 600; }`,
        striped ? `.${k} tbody tr:nth-child(even) { background: #f9fafb; }` : "",
        `.${k} tbody tr:hover { background: #eef2ff; }`,
      ]
        .filter(Boolean)
        .join(n);
      out = `<style>${n}${css}${n}</style>${n}${out}`;
    }
    if (fullDoc) {
      const head = style === "bootstrap" ? `${n}  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css">` : style === "tailwind" ? `${n}  <script src="https://cdn.tailwindcss.com"></script>` : "";
      out = `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${e(caption.trim() || (state.fileName ? baseName(state.fileName) : "Table"))}</title>${head}\n</head>\n<body>\n${out}\n</body>\n</html>`;
    }
    return out;
  }, [state, style, striped, bordered, compact, alignNum, escape, indent, fullDoc, caption, cls]);

  // Preview: inline styles only (no external CSS), in a sandboxed frame with scripts disabled.
  const preview = useMemo(() => {
    if (!html) return "";
    const body = style === "styled" || style === "plain" ? html.replace(/<!doctype[\s\S]*<body>|<\/body>[\s\S]*$/gi, "") : html.replace(/<!doctype[\s\S]*<body>|<\/body>[\s\S]*$/gi, "").replace(/<table[^>]*>/, '<table class="data-table">');
    const fallback = style === "bootstrap" || style === "tailwind" ? `<style>.data-table{border-collapse:collapse;width:100%}.data-table th,.data-table td{padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:left}.data-table thead th{background:#f3f4f6}</style>` : "";
    return `<!doctype html><meta charset="utf-8"><style>body{margin:12px;font:14px system-ui,sans-serif;color:#111;background:#fff}${style === "plain" ? "table{border-collapse:collapse}th,td{border:1px solid #ccc;padding:4px 8px}" : ""}</style>${fallback}${body}`;
  }, [html, style]);

  return (
    <div className="space-y-4">
      <CsvInput csv={csv} t={t} c={c} sample={SAMPLE} />
      <Panel className="space-y-4">
        <Segmented
          label={t.style}
          showLabel
          value={style}
          onChange={setStyle}
          options={[
            { value: "styled", label: t.styled },
            { value: "plain", label: t.plain },
            { value: "bootstrap", label: "Bootstrap" },
            { value: "tailwind", label: "Tailwind" },
          ]}
        />
        <div className="flex flex-wrap gap-x-5">
          {style !== "plain" && <Check label={t.striped} v={striped} set={setStriped} />}
          {(style === "styled" || style === "bootstrap") && <Check label={t.bordered} v={bordered} set={setBordered} />}
          {(style === "styled" || style === "bootstrap") && <Check label={t.compact} v={compact} set={setCompact} />}
          <Check label={t.alignNum} v={alignNum} set={setAlignNum} />
          <Check label={t.fullDoc} v={fullDoc} set={setFullDoc} />
        </div>
        <MoreOptions c={c}>
          <div className="w-full sm:w-64">
            <Input label={t.caption} value={caption} onChange={(e) => setCaption(e.target.value)} dir="auto" />
          </div>
          {style === "styled" && (
            <div className="w-full sm:w-48">
              <Input label={t.className} value={cls} onChange={(e) => setCls(e.target.value)} dir="ltr" className="font-mono" />
            </div>
          )}
          <Check label={t.escape} v={escape} set={setEscape} />
          <Check label={t.indent} v={indent} set={setIndent} />
        </MoreOptions>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Output value={html} c={c} label="HTML" rows={16} filename={`${state.fileName ? baseName(state.fileName) : "table"}.html`} />
        <div className="min-w-0">
          <PaneHeader label={t.preview} />
          {preview ? (
            <iframe title={t.preview} sandbox="" srcDoc={preview} className="h-[352px] w-full rounded-xl border border-border bg-white" />
          ) : (
            <div className="grid h-[352px] place-items-center rounded-xl border border-dashed border-border text-sm text-text-tertiary">{t.empty}</div>
          )}
          {(style === "bootstrap" || style === "tailwind") && <p className="mt-1 text-xs text-text-tertiary">{t.frameworkNote}</p>}
        </div>
      </div>
    </div>
  );
}
