"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { TwoPane } from "./_developer-2/ui";

type Quote = "auto" | "single" | "double" | "none";
type Split = "auto" | "lines" | "comma" | "tab" | "space";

const SAMPLE = "1001\n1002\nO'Brien\n1003\n1002\n\nalpha";

export default function SqlInClause({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [quote, setQuote] = useState<Quote>("auto");
  const [split, setSplit] = useState<Split>("auto");
  const [column, setColumn] = useState("id");
  const [not, setNot] = useState(false);
  const [dedupe, setDedupe] = useState(true);
  const [trim, setTrim] = useState(true);
  const [sort, setSort] = useState(false);
  const [nullEmpty, setNullEmpty] = useState(false);
  const [multiline, setMultiline] = useState(false);
  const [chunk, setChunk] = useState<number | null>(1000);

  const sep = split === "auto" ? (/\n/.test(input.trim()) ? /\r?\n/ : /\t/.test(input) ? /\t/ : /,/.test(input) ? /,/ : /\s+/) : split === "lines" ? /\r?\n/ : split === "comma" ? /,/ : split === "tab" ? /\t/ : /\s+/;
  let vals = input.split(sep);
  if (trim) vals = vals.map((v) => v.trim().replace(/^(['"])(.*)\1$/, "$2"));
  vals = vals.filter((v) => v !== "" || nullEmpty);
  const total = vals.length;
  if (dedupe) vals = [...new Set(vals)];
  const allNum = vals.every((v) => v === "" || /^-?\d+(\.\d+)?$/.test(v));
  if (sort) vals = [...vals].sort((a, b) => (allNum ? Number(a) - Number(b) : a.localeCompare(b)));
  const q = (v: string) => {
    if (v === "" && nullEmpty) return "NULL";
    const mode = quote === "auto" ? (allNum ? "none" : "single") : quote;
    if (mode === "single") return `'${v.replace(/'/g, "''")}'`;
    if (mode === "double") return `"${v.replace(/"/g, '""')}"`;
    return v;
  };
  const items = vals.map(q);
  const size = chunk && chunk > 0 ? chunk : items.length || 1;
  const chunks: string[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  const list = (ch: string[]) => (multiline ? `(\n  ${ch.join(",\n  ")}\n)` : `(${ch.join(", ")})`);
  const col = column.trim();
  const kw = not ? "NOT IN" : "IN";
  let out = "";
  if (items.length) {
    if (!col) out = chunks.map(list).join(",\n");
    else out = chunks.map((ch) => `${col} ${kw} ${list(ch)}`).join(not ? "\nAND " : "\nOR ");
    if (col && chunks.length > 1) out = `(${out})`;
  }

  return (
    <TwoPane
      example={{ label: t.example, value: SAMPLE }}
      c={c}
      input={input}
      setInput={setInput}
      output={out}
      inputLabel={t.values}
      outputLabel="SQL"
      outName="in-clause.sql"
      placeholder={t.placeholder}
      ltr="out"
      controls={
        <>
          <Field label={t.column} className="w-40">
            <input className="field font-mono text-[13px]" dir="ltr" value={column} onChange={(e) => setColumn(e.target.value)} placeholder={t.columnPh} />
          </Field>
          <Field label={t.quote}>
            <Segmented label={t.quote} value={quote} onChange={setQuote} options={[{ value: "auto", label: t.auto }, { value: "single", label: "'text'" }, { value: "double", label: '"text"' }, { value: "none", label: t.none }]} />
          </Field>
          <Field label={t.split}>
            <Segmented label={t.split} value={split} onChange={setSplit} options={[{ value: "auto", label: t.auto }, { value: "lines", label: t.lines }, { value: "comma", label: "," }, { value: "tab", label: t.tab }, { value: "space", label: t.space }]} />
          </Field>
          <div className="w-40">
            <NumberField label={t.chunk} value={chunk} onChange={setChunk} min={1} allowEmpty placeholder={t.noLimit} />
          </div>
          <div className="flex basis-full flex-wrap gap-x-5">
            <Check label={t.dedupe} v={dedupe} set={setDedupe} />
            <Check label={t.trim} v={trim} set={setTrim} />
            <Check label={t.sort} v={sort} set={setSort} />
            <Check label={t.nullEmpty} v={nullEmpty} set={setNullEmpty} />
            <Check label="NOT IN" v={not} set={setNot} />
            <Check label={t.multiline} v={multiline} set={setMultiline} />
          </div>
        </>
      }
      below={
        <div className="space-y-2">
          <Stats>
            <Stat label={t.read} value={total} />
            <Stat label={t.used} value={items.length} />
            <Stat label={t.groups} value={chunks.length} />
          </Stats>
          {chunks.length > 1 && <p className="text-xs text-text-tertiary">{fmt(t.chunkNote, { n: size })}</p>}
        </div>
      }
    />
  );
}
