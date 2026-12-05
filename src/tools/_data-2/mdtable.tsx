"use client";
// Markdown table writer + option controls, shared by csv-to-markdown and json-to-markdown-table.
// Reads t keys: align, alignAuto, alignNone, alignLeft, alignCenter, alignRight, pretty, boldHeader, preview, rowsShown,
// openFile, example, rowsCols.
import { useCallback, useState, type ReactNode } from "react";
import { Select } from "@/components/ui/Select";
import { Check, fmt, type Common } from "../kit";
import { DataTable, TextIO } from "./ui";

type T = Record<string, string>;
export type Align = "auto" | "none" | "left" | "center" | "right";

/** Display width, counting East Asian wide characters and emoji as two columns. */
function width(s: string) {
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]|[\u{1f300}-\u{1faff}]/u.test(ch) ? 2 : 1;
  return w;
}

const cellText = (v: unknown) => {
  const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.replace(/\r?\n/g, "<br>").replace(/\|/g, "\\|").trim();
};
const numeric = (s: string) => s !== "" && /^[-+]?[$€£¥]?\s?\d[\d,]*(\.\d+)?%?$/.test(s.trim());

export function markdownTable(headers: string[], rows: unknown[][], align: Align, pretty: boolean, bold: boolean): string {
  const cols = Math.max(headers.length, ...rows.map((r) => r.length), 1);
  const head = Array.from({ length: cols }, (_, i) => {
    const h = cellText(headers[i] ?? "");
    return bold && h ? `**${h}**` : h;
  });
  const body = rows.map((r) => Array.from({ length: cols }, (_, i) => cellText(r[i])));
  const aligns: Exclude<Align, "auto">[] = Array.from({ length: cols }, (_, i) => {
    if (align !== "auto") return align;
    const vals = body.map((r) => r[i]).filter(Boolean);
    return vals.length && vals.every(numeric) ? "right" : "none";
  });
  const w = Array.from({ length: cols }, (_, i) => Math.max(3, width(head[i]), ...body.map((r) => width(r[i]))));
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
  return [line(head), "| " + sep.join(" | ") + " |", ...body.map(line)].join("\n") + "\n";
}

export type Grid = { headers: string[]; rows: unknown[][] };

/** Text -> Markdown table tool with alignment / padding options and a rendered preview. */
export function MdTableTool({ t, c, initial, accept, inputLabel, toGrid, controls, deps }: { t: T; c: Common; initial: string; accept: string; inputLabel: string; toGrid: (s: string) => Grid; controls?: ReactNode; deps: unknown[] }) {
  const [align, setAlign] = useState<Align>("auto");
  const [pretty, setPretty] = useState(true);
  const [bold, setBold] = useState(false);
  const transform = useCallback(
    (s: string) => {
      const g = toGrid(s);
      return markdownTable(g.headers, g.rows, align, pretty, bold);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [align, pretty, bold, ...deps],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={initial}
      accept={accept}
      inputLabel={inputLabel}
      outputLabel="Markdown"
      outName={(b) => `${b ?? "table"}.md`}
      transform={transform}
      controls={
        <>
          {controls}
          <Select
            label={t.align}
            size="sm"
            containerClassName="w-52"
            value={align}
            onChange={(v) => setAlign(v as Align)}
            options={[
              { value: "auto", label: t.alignAuto },
              { value: "none", label: t.alignNone },
              { value: "left", label: t.alignLeft },
              { value: "center", label: t.alignCenter },
              { value: "right", label: t.alignRight },
            ]}
          />
          <Check label={t.pretty} v={pretty} set={setPretty} />
          <Check label={t.boldHeader} v={bold} set={setBold} />
        </>
      }
      footer={(input) => {
        let grid: Grid | null = null;
        try {
          grid = toGrid(input);
        } catch {
          return null;
        }
        return grid.headers.length ? (
          <div className="panel space-y-2">
            <p className="text-sm font-medium text-text-primary">{t.preview}</p>
            <p className="text-xs text-text-tertiary">{fmt(t.rowsCols, { rows: grid.rows.length, cols: grid.headers.length })}</p>
            <DataTable headers={grid.headers} rows={grid.rows} t={t} />
          </div>
        ) : null;
      }}
    />
  );
}
