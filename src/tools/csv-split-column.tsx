"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Panel, type ToolProps } from "./kit";
import { uniqueNames, type Table } from "./_data/csv";
import { CsvResult } from "./_data/CsvResult";
import { CsvInput, Seg, useCsv } from "./_data/ui";

const SAMPLE = `id,full_name,location
1,Ada Lovelace,London; UK
2,Grace Brewster Hopper,New York; USA
3,Alan Turing,Manchester; UK`;

type Mode = "text" | "regex" | "width";

export default function CsvSplitColumn({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE);
  const { headers } = csv.table;
  const [col, setCol] = useState("2");
  const [mode, setMode] = useState<Mode>("text");
  const [sep, setSep] = useState(";");
  const [widths, setWidths] = useState("3,4");
  const [maxParts, setMaxParts] = useState<number | null>(null);
  const [names, setNames] = useState("city, country");
  const [keep, setKeep] = useState(false);
  const [trim, setTrim] = useState(true);
  const ci = Math.min(Number(col), Math.max(0, headers.length - 1));

  const { table, error } = useMemo((): { table: Table | null; error: string | null } => {
    if (!headers.length) return { table: null, error: null };
    let splitter: (s: string) => string[];
    try {
      if (mode === "regex") {
        if (!sep) return { table: null, error: null };
        const re = new RegExp(sep);
        splitter = (s) => s.split(re).filter((x) => x !== undefined);
      } else if (mode === "width") {
        const w = widths.split(/[,\s]+/).map(Number).filter((n) => n > 0);
        splitter = (s) => {
          const out: string[] = [];
          let p = 0;
          for (const n of w) {
            out.push(s.slice(p, p + n));
            p += n;
          }
          if (p < s.length) out.push(s.slice(p));
          return out;
        };
      } else {
        const d = sep.replace(/\\t/g, "\t");
        if (!d) return { table: null, error: null };
        splitter = (s) => s.split(d);
      }
    } catch (e) {
      return { table: null, error: `${t.badRegex}: ${e instanceof Error ? e.message : ""}` };
    }
    const parts = csv.table.rows.map((r) => {
      let p = splitter(r[ci] ?? "");
      if (maxParts && maxParts > 0 && p.length > maxParts) {
        const joiner = mode === "text" ? sep.replace(/\\t/g, "\t") : mode === "width" ? "" : " ";
        p = [...p.slice(0, maxParts - 1), p.slice(maxParts - 1).join(joiner)];
      }
      return trim ? p.map((x) => x.trim()) : p;
    });
    const n = parts.reduce((m, p) => Math.max(m, p.length), 1);
    const given = names.split(",").map((s) => s.trim());
    const newNames = Array.from({ length: n }, (_, i) => given[i] || `${headers[ci]}_${i + 1}`);
    const before = headers.slice(0, ci + (keep ? 1 : 0));
    const after = headers.slice(ci + 1);
    return {
      error: null,
      table: {
        headers: uniqueNames([...before, ...newNames, ...after]),
        rows: csv.table.rows.map((r, ri) => [...r.slice(0, ci + (keep ? 1 : 0)), ...Array.from({ length: n }, (_, i) => parts[ri][i] ?? ""), ...r.slice(ci + 1)]),
      },
    };
  }, [csv.table, headers, ci, mode, sep, widths, maxParts, names, keep, trim, t.badRegex]);

  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} />
      </Panel>
      <Controls>
        <Select label={t.column} size="sm" containerClassName="w-48" value={String(ci)} onChange={setCol} options={headers.map((h, i) => ({ value: String(i), label: h }))} />
        <Seg
          label={t.splitBy}
          value={mode}
          onChange={setMode}
          options={[
            { value: "text", label: t.modeText },
            { value: "regex", label: t.modeRegex },
            { value: "width", label: t.modeWidth },
          ]}
        />
        {mode === "width" ? (
          <div className="w-44">
            <Input label={t.widths} value={widths} onChange={(e) => setWidths(e.target.value)} dir="ltr" placeholder="3,4,10" />
          </div>
        ) : (
          <div className="w-44">
            <Input label={mode === "regex" ? t.pattern : t.separator} value={sep} onChange={(e) => setSep(e.target.value)} dir="ltr" placeholder={mode === "regex" ? "[;,]\\s*" : ", ; | \\t"} />
          </div>
        )}
        <div className="w-36">
          <NumberField label={t.maxParts} value={maxParts} onChange={setMaxParts} min={2} max={50} allowEmpty placeholder="-" />
        </div>
        <div className="w-60">
          <Input label={t.newNames} value={names} onChange={(e) => setNames(e.target.value)} placeholder={t.newNamesHint} dir="auto" />
        </div>
        <Check label={t.keepOriginal} v={keep} set={setKeep} />
        <Check label={t.trimParts} v={trim} set={setTrim} />
      </Controls>
      <ErrorText msg={error} />
      {table && <CsvResult table={table} t={t} c={c} delim={csv.eff} fileBase={csv.fileName} suffix="-split" />}
    </div>
  );
}
