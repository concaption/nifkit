"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Codec } from "./_encode/Codec";
import { csvEscape, csvParse } from "./_encode/escapes";
import { Check, MoreOptions, Segmented, fmt, type ToolProps } from "./kit";

export default function CsvEscape({ t, c }: ToolProps) {
  const [delimiter, setDelimiter] = useState(",");
  const [quote, setQuote] = useState('"');
  const [always, setAlways] = useState(false);
  const [perLine, setPerLine] = useState(true);
  const [joinRow, setJoinRow] = useState(true);
  const [formula, setFormula] = useState(false);
  const [outAs, setOutAs] = useState<"lines" | "json">("lines");
  const delim = (
    <Select
      label={t.delimiter}
      containerClassName="w-40"
      value={delimiter}
      onChange={setDelimiter}
      options={[
        { value: ",", label: t.dComma },
        { value: ";", label: t.dSemicolon },
        { value: "\t", label: t.dTab },
        { value: "|", label: t.dPipe },
      ]}
    />
  );
  return (
    <Codec
      t={t}
      c={c}
      ltr={false}
      encLabel={t.escape}
      decLabel={t.unescape}
      samples={{ enc: 'Acme, Inc.\nShe said "yes"\nplain value\n=HYPERLINK("http://example.com")', dec: '"Acme, Inc.","She said ""yes""",plain value' }}
      deps={[delimiter, quote, always, perLine, joinRow, formula, outAs]}
      outName={(m) => (m === "enc" ? "fields.csv" : outAs === "json" ? "values.json" : "values.txt")}
      transform={(s, mode) => {
        if (mode === "enc") return csvEscape(s, { delimiter, quote, always, perLine, joinRow, formula });
        const rows = csvParse(s, delimiter, quote);
        const n = rows.reduce((a, r) => a + r.length, 0);
        const out = outAs === "json" ? JSON.stringify(rows.length === 1 ? rows[0] : rows, null, 2) : rows.map((r) => r.join("\n")).join("\n\n");
        return { out, note: fmt(t.parsed, { rows: rows.length, values: n }) };
      }}
      controls={(mode) =>
        mode === "enc" ? (
          <div className="flex w-full flex-col gap-3">
            <div className="flex flex-wrap items-end gap-4">
              {delim}
              <Check label={t.perLine} v={perLine} set={setPerLine} />
              {perLine && <Check label={t.joinRow} v={joinRow} set={setJoinRow} />}
              <Check label={t.always} v={always} set={setAlways} />
            </div>
            <MoreOptions c={c}>
              <Select label={t.quoteChar} containerClassName="w-40" value={quote} onChange={setQuote} options={[{ value: '"', label: t.qDouble }, { value: "'", label: t.qSingle }]} />
              <Check label={t.formula} v={formula} set={setFormula} />
            </MoreOptions>
          </div>
        ) : (
          <>
            {delim}
            <Segmented label={t.outputAs} showLabel value={outAs} onChange={setOutAs} options={[{ value: "lines", label: t.outLines }, { value: "json", label: "JSON" }]} />
          </>
        )
      }
    />
  );
}
