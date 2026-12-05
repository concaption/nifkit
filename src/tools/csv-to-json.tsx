"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { guessDelim, parseCsv, toTable } from "./_data/csv";
import { MoreOptions, TextIO, delimOptions } from "./_data/ui";

export default function CsvToJson({ t, c }: ToolProps) {
  const [header, setHeader] = useState(true);
  const [types, setTypes] = useState(true);
  const [delim, setDelim] = useState("auto");
  const [shape, setShape] = useState<"objects" | "arrays" | "columns" | "ndjson">("objects");
  const [indent, setIndent] = useState("2");
  const [emptyNull, setEmptyNull] = useState(true);
  const conv = (v: string): unknown => {
    if (v === "") return emptyNull ? null : "";
    if (!types) return v;
    if (v === "true" || v === "false") return v === "true";
    if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(v)) return Number(v);
    return v;
  };
  const sp = indent === "min" ? undefined : indent === "tab" ? "\t" : +indent;
  return (
    <TextIO
      t={t}
      c={c}
      accept=".csv,.tsv,.txt,text/csv"
      outName={(b) => `${b ?? "data"}.${shape === "ndjson" ? "ndjson" : "json"}`}
      outDir="ltr"
      initial={"name,age,city,member\nAda,36,London,true\nLinus,28,Helsinki,false"}
      controls={
        <>
          <Select label={t.delimiter} size="sm" containerClassName="w-44" value={delim} onChange={setDelim} options={delimOptions(t)} />
          <Select
            label={t.shape}
            size="sm"
            containerClassName="w-56"
            value={shape}
            onChange={(v) => setShape(v as typeof shape)}
            options={[
              { value: "objects", label: t.shapeObjects },
              { value: "arrays", label: t.shapeArrays },
              { value: "columns", label: t.shapeColumns },
              { value: "ndjson", label: t.shapeNdjson },
            ]}
          />
          <Check label={t.hasHeader} v={header} set={setHeader} />
          <MoreOptions t={t}>
            <Select
              label={t.indent}
              size="sm"
              containerClassName="w-36"
              value={indent}
              onChange={setIndent}
              options={[
                { value: "2", label: `2 ${t.spaces}` },
                { value: "4", label: `4 ${t.spaces}` },
                { value: "tab", label: t.tab },
                { value: "min", label: t.minify },
              ]}
            />
            <Check label={t.detectTypes} v={types} set={setTypes} />
            <Check label={t.emptyNull} v={emptyNull} set={setEmptyNull} />
          </MoreOptions>
        </>
      }
      transform={(s) => {
        const rows = parseCsv(s, delim === "auto" ? guessDelim(s) : delim);
        if (shape === "arrays") return JSON.stringify(rows.map((r) => r.map(conv)), null, sp);
        const tb = toTable(rows, header);
        const objs = tb.rows.map((r) => Object.fromEntries(tb.headers.map((k, i) => [k, conv(r[i] ?? "")])));
        if (shape === "ndjson") return objs.map((o) => JSON.stringify(o)).join("\n");
        if (shape === "columns") return JSON.stringify(Object.fromEntries(tb.headers.map((h, i) => [h, tb.rows.map((r) => conv(r[i] ?? ""))])), null, sp);
        return JSON.stringify(objs, null, sp);
      }}
    />
  );
}
