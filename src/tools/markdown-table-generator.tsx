"use client";
import { useMemo, useState, type ClipboardEvent } from "react";
import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon } from "./_devdocs/align-icons";
import { ArrowLeft, ArrowRight, FileImport, Minus, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { Check, CopyButton, DownloadButton, ErrorText, Panel, fmt, type ToolProps } from "./kit";
import { parseCsv } from "./csv";
import { CodeBox } from "./_devdocs/ui";

type Align = "none" | "left" | "center" | "right";

const SAMPLE: string[][] = [
  ["Package", "Version", "Downloads / week", "License"],
  ["react", "19.1.0", "32,400,000", "MIT"],
  ["vue", "3.5.13", "6,100,000", "MIT"],
  ["svelte", "5.19.0", "1,900,000", "MIT"],
];

/** Display width, counting East Asian wide characters as two columns. */
function width(s: string) {
  let w = 0;
  for (const ch of s) w += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|[\u{1f300}-\u{1faff}]/u.test(ch) ? 2 : 1;
  return w;
}

const cellText = (s: string) => s.replace(/\r?\n/g, "<br>").replace(/\|/g, "\\|").trim();

function toMarkdown(rows: string[][], aligns: Align[], pretty: boolean) {
  const cols = aligns.length;
  const cells = rows.map((r) => Array.from({ length: cols }, (_, i) => cellText(r[i] ?? "")));
  const w = Array.from({ length: cols }, (_, i) => Math.max(3, ...cells.map((r) => width(r[i]))));
  const pad = (s: string, i: number) => {
    if (!pretty) return s;
    const extra = w[i] - width(s);
    if (aligns[i] === "right") return " ".repeat(extra) + s;
    if (aligns[i] === "center") return " ".repeat(Math.floor(extra / 2)) + s + " ".repeat(Math.ceil(extra / 2));
    return s + " ".repeat(extra);
  };
  const line = (r: string[]) => "| " + r.map(pad).join(" | ") + " |";
  const sep = aligns.map((a, i) => {
    const n = pretty ? w[i] : 3;
    if (a === "left") return ":" + "-".repeat(n - 1);
    if (a === "right") return "-".repeat(n - 1) + ":";
    if (a === "center") return ":" + "-".repeat(n - 2) + ":";
    return "-".repeat(n);
  });
  return [line(cells[0]), "| " + sep.join(" | ") + " |", ...cells.slice(1).map(line)].join("\n");
}

/** Parse a Markdown table, TSV or CSV into rows (+ alignments for Markdown). */
function parseAny(text: string): { rows: string[][]; aligns?: Align[] } {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (lines.length >= 2 && /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(lines[1]) && lines[0].includes("|")) {
    const split = (l: string) =>
      l
        .trim()
        .replace(/^\|/, "")
        .replace(/(?<!\\)\|$/, "")
        .split(/(?<!\\)\|/)
        .map((x) => x.trim().replace(/\\\|/g, "|").replace(/<br\s*\/?>/gi, "\n"));
    const aligns = split(lines[1]).map((s): Align => (s.startsWith(":") && s.endsWith(":") ? "center" : s.endsWith(":") ? "right" : s.startsWith(":") ? "left" : "none"));
    const rows = [split(lines[0]), ...lines.slice(2).map(split)];
    return { rows, aligns };
  }
  const delim = text.includes("\t") ? "\t" : text.split("\n")[0].split(";").length > text.split("\n")[0].split(",").length ? ";" : ",";
  return { rows: parseCsv(text.trim(), delim) };
}

function normalize(rows: string[][], cols: number) {
  return rows.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? ""));
}

export default function MarkdownTableGenerator({ t, c }: ToolProps) {
  const [rows, setRows] = useState<string[][]>(SAMPLE);
  const [aligns, setAligns] = useState<Align[]>(["left", "center", "right", "none"]);
  const [pretty, setPretty] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const cols = aligns.length;
  const md = useMemo(() => toMarkdown(rows, aligns, pretty), [rows, aligns, pretty]);

  const setCell = (r: number, ci: number, v: string) => setRows((o) => o.map((row, i) => (i === r ? row.map((x, j) => (j === ci ? v : x)) : row)));
  const addRow = (at = rows.length) => setRows((o) => [...o.slice(0, at), Array(cols).fill(""), ...o.slice(at)]);
  const delRow = (r: number) => rows.length > 2 && setRows((o) => o.filter((_, i) => i !== r));
  const addCol = (at = cols) => {
    setAligns((a) => [...a.slice(0, at), "none", ...a.slice(at)]);
    setRows((o) => o.map((r) => [...r.slice(0, at), "", ...r.slice(at)]));
  };
  const delCol = (ci: number) => {
    if (cols <= 1) return;
    setAligns((a) => a.filter((_, i) => i !== ci));
    setRows((o) => o.map((r) => r.filter((_, i) => i !== ci)));
  };
  const moveCol = (ci: number, d: number) => {
    const to = ci + d;
    if (to < 0 || to >= cols) return;
    const sw = <T,>(a: T[]) => {
      const n = a.slice();
      [n[ci], n[to]] = [n[to], n[ci]];
      return n;
    };
    setAligns(sw);
    setRows((o) => o.map(sw));
  };
  const cycle = (ci: number) => setAligns((a) => a.map((x, i) => (i === ci ? (({ none: "left", left: "center", center: "right", right: "none" }) as const)[x] : x)));

  const load = (parsed: { rows: string[][]; aligns?: Align[] }) => {
    const n = Math.max(1, ...parsed.rows.map((r) => r.length));
    const r = normalize(parsed.rows, n);
    while (r.length < 2) r.push(Array(n).fill(""));
    setRows(r);
    setAligns(parsed.aligns ? Array.from({ length: n }, (_, i) => parsed.aligns![i] ?? "none") : Array(n).fill("none"));
  };

  const doImport = () => {
    const parsed = parseAny(importText);
    if (!parsed.rows.length) return setErr(t.importEmpty);
    setErr(null);
    load(parsed);
    setImportOpen(false);
    setImportText("");
  };

  // Pasting tabular data into a cell fills the grid from that cell.
  const onPaste = (e: ClipboardEvent<HTMLInputElement>, r: number, ci: number) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    const data = parseAny(text).rows;
    const needCols = Math.max(cols, ci + Math.max(...data.map((x) => x.length)));
    const needRows = Math.max(rows.length, r + data.length);
    const grid = normalize(rows, needCols);
    while (grid.length < needRows) grid.push(Array(needCols).fill(""));
    data.forEach((row, i) => row.forEach((v, j) => (grid[r + i][ci + j] = v)));
    setRows(grid);
    setAligns((a) => [...a, ...Array(Math.max(0, needCols - a.length)).fill("none")]);
  };

  const alignIcon = (a: Align) => (a === "center" ? <AlignCenterIcon /> : a === "right" ? <AlignRightIcon /> : <AlignLeftIcon dim={a === "none"} />);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" aria-expanded={importOpen} onClick={() => setImportOpen(!importOpen)}>
          <FileImport size={15} aria-hidden="true" />
          {t.import}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="gap-1.5"
          onClick={() => {
            setRows([Array(3).fill(""), Array(3).fill(""), Array(3).fill("")]);
            setAligns(["none", "none", "none"]);
          }}
        >
          <Trash2 size={15} aria-hidden="true" />
          {c.clear}
        </Button>
        <span className="ms-auto text-xs text-text-tertiary tabular-nums">{fmt(t.size, { rows: rows.length - 1, cols })}</span>
      </div>

      {importOpen && (
        <Panel className="space-y-3">
          <label className="label" htmlFor="mt-import">
            {t.importLabel}
          </label>
          <textarea id="mt-import" rows={5} className="code-field" dir="ltr" spellCheck={false} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={"| a | b |\n| --- | --- |\n| 1 | 2 |"} />
          <ErrorText msg={err} />
          <div className="flex gap-2">
            <Button type="button" variant="primary" size="sm" disabled={!importText.trim()} onClick={doImport}>
              {t.importBtn}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setImportOpen(false)}>
              {t.cancel}
            </Button>
          </div>
        </Panel>
      )}

      <div className="overflow-auto rounded-xl border border-border bg-surface-card">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-section">
              <th className="w-10" />
              {aligns.map((a, ci) => (
                <th key={ci} scope="col" className="group px-1 py-1">
                  <div className="flex items-center justify-center gap-0.5">
                    <IconButton size="sm" variant="ghost" label={fmt(t.alignCol, { n: ci + 1, a: t[`a_${a}`] })} onClick={() => cycle(ci)}>
                      {alignIcon(a)}
                    </IconButton>
                    <IconButton size="sm" variant="ghost" className="opacity-40 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100" label={t.moveStart} disabled={ci === 0} onClick={() => moveCol(ci, -1)}>
                      <ArrowLeft size={14} aria-hidden="true" className="rtl:rotate-180" />
                    </IconButton>
                    <IconButton size="sm" variant="ghost" className="opacity-40 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100" label={t.moveEnd} disabled={ci === cols - 1} onClick={() => moveCol(ci, 1)}>
                      <ArrowRight size={14} aria-hidden="true" className="rtl:rotate-180" />
                    </IconButton>
                    <IconButton size="sm" variant="ghost" className="opacity-40 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100" label={fmt(t.delCol, { n: ci + 1 })} disabled={cols <= 1} onClick={() => delCol(ci)}>
                      <Minus size={14} aria-hidden="true" />
                    </IconButton>
                  </div>
                </th>
              ))}
              <th className="w-10 px-1">
                <IconButton size="sm" variant="ghost" label={t.addCol} onClick={() => addCol()}>
                  <Plus size={15} aria-hidden="true" />
                </IconButton>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className={cn("border-b border-border last:border-0", r === 0 && "bg-surface-section/60")}>
                <td className="px-1 text-center">
                  {r === 0 ? (
                    <span className="text-[11px] font-medium uppercase text-text-tertiary">{t.head}</span>
                  ) : (
                    <IconButton size="sm" variant="ghost" label={fmt(t.delRow, { n: r })} disabled={rows.length <= 2} onClick={() => delRow(r)}>
                      <Trash2 size={14} aria-hidden="true" />
                    </IconButton>
                  )}
                </td>
                {row.map((v, ci) => (
                  <td key={ci} className="p-1">
                    <input
                      className={cn(
                        "h-9 w-full min-w-[7.5rem] rounded-lg border border-transparent bg-transparent px-2 text-sm text-text-primary outline-none transition-colors placeholder:text-text-muted hover:border-border focus:border-brand-primary focus:bg-surface-card focus:shadow-focus",
                        r === 0 && "font-semibold",
                        aligns[ci] === "center" && "text-center",
                        aligns[ci] === "right" && "text-end",
                      )}
                      dir="auto"
                      value={v}
                      aria-label={fmt(t.cell, { r: r === 0 ? t.head : r, c: ci + 1 })}
                      onChange={(e) => setCell(r, ci, e.target.value)}
                      onPaste={(e) => onPaste(e, r, ci)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && r === rows.length - 1) {
                          e.preventDefault();
                          addRow();
                        }
                      }}
                    />
                  </td>
                ))}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => addRow()} className="flex w-full items-center justify-center gap-1.5 border-t border-dashed border-border py-2 text-[13px] font-medium text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
          <Plus size={15} aria-hidden="true" />
          {t.addRow}
        </button>
      </div>
      <p className="text-xs text-text-tertiary">{t.pasteHint}</p>

      <div className="min-w-0" aria-live="polite">
        <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-text-primary">Markdown</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Check label={t.pretty} v={pretty} set={setPretty} />
            <DownloadButton data={md} filename="table.md" type="text/markdown;charset=utf-8" c={c} />
            <CopyButton text={md} c={c} variant="primary" />
          </div>
        </div>
        <CodeBox>{md}</CodeBox>
      </div>
    </div>
  );
}

