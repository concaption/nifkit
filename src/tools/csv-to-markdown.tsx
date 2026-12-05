"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { guessDelim, parseCsv } from "./csv";
import { MdTableTool } from "./_data-2/mdtable";

const SAMPLE = `Package,Version,Weekly downloads,License
react,19.1.0,"32,400,000",MIT
vue,3.5.13,"6,100,000",MIT
svelte,5.19.0,"1,900,000",MIT
"solid-js",1.9.3,"410,000",MIT`;

export default function CsvToMarkdown({ t, c }: ToolProps) {
  const [delim, setDelim] = useState("auto");
  const [header, setHeader] = useState(true);
  const toGrid = useCallback(
    (s: string) => {
      const rows = parseCsv(s.replace(/^\uFEFF/, ""), delim === "auto" ? guessDelim(s) : delim);
      const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
      if (!header) return { headers: Array.from({ length: width }, (_, i) => `${t.column} ${i + 1}`), rows };
      return { headers: Array.from({ length: width }, (_, i) => rows[0]?.[i] ?? ""), rows: rows.slice(1) };
    },
    [delim, header, t],
  );
  return (
    <MdTableTool
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
      inputLabel="CSV"
      toGrid={toGrid}
      deps={[toGrid]}
      controls={
        <>
          <Select
            label={t.delimiter}
            size="sm"
            containerClassName="w-44"
            value={delim}
            onChange={setDelim}
            options={[
              { value: "auto", label: t.auto },
              { value: ",", label: ", (comma)" },
              { value: ";", label: "; (semicolon)" },
              { value: "\t", label: t.tab },
              { value: "|", label: "| (pipe)" },
            ]}
          />
          <Check label={t.hasHeader} v={header} set={setHeader} />
        </>
      }
    />
  );
}
