"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { toCsv, type QuoteMode } from "./_data/csv";
import { flattenJson, parseJsonOr } from "./_data/json";
import { CsvPreview, MoreOptions, TextIO, delimOptions } from "./_data/ui";

/** Find the array of records: the root, or the first array of objects one level down. */
function records(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const arr = Object.values(data).find((v) => Array.isArray(v) && v.some((x) => x && typeof x === "object"));
    if (arr) return arr as unknown[];
  }
  return [data];
}

export default function JsonToCsv({ t, c }: ToolProps) {
  const [delim, setDelim] = useState(",");
  const [flat, setFlat] = useState(true);
  const [arrays, setArrays] = useState<"json" | "join" | "expand">("json");
  const [header, setHeader] = useState(true);
  const [quote, setQuote] = useState<QuoteMode>("minimal");
  const [eol, setEol] = useState<"\n" | "\r\n">("\n");
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      accept=".json,.ndjson,application/json,text/plain"
      outName={(b) => `${b ?? "data"}.${delim === "\t" ? "tsv" : "csv"}`}
      outDir="ltr"
      initial={'[{"name":"Ada","age":36,"address":{"city":"London"},"tags":["math","code"]},{"name":"Linus","age":28,"address":{"city":"Helsinki"},"tags":["kernel"]}]'}
      controls={
        <>
          <Select label={t.delimiter} size="sm" containerClassName="w-44" value={delim} onChange={setDelim} options={delimOptions(t, false)} />
          <Select
            label={t.arrays}
            size="sm"
            containerClassName="w-52"
            value={arrays}
            onChange={(v) => setArrays(v as typeof arrays)}
            options={[
              { value: "json", label: t.arraysJson },
              { value: "join", label: t.arraysJoin },
              { value: "expand", label: t.arraysExpand },
            ]}
          />
          <Check label={t.flatten} v={flat} set={setFlat} />
          <MoreOptions t={t}>
            <Select
              label={t.quoting}
              size="sm"
              containerClassName="w-48"
              value={quote}
              onChange={(v) => setQuote(v as QuoteMode)}
              options={[
                { value: "minimal", label: t.quoteMinimal },
                { value: "all", label: t.quoteAll },
                { value: "nonnumeric", label: t.quoteNonNumeric },
              ]}
            />
            <Select
              label={t.lineEndings}
              size="sm"
              containerClassName="w-44"
              value={eol}
              onChange={(v) => setEol(v as "\n" | "\r\n")}
              options={[
                { value: "\n", label: "LF" },
                { value: "\r\n", label: "CRLF" },
              ]}
            />
            <Check label={t.includeHeader} v={header} set={setHeader} />
          </MoreOptions>
        </>
      }
      footer={(_in, out) => <CsvPreview text={out} delim={delim} header={header} t={t} />}
      transform={(s) => {
        const trimmed = s.trim();
        let data: unknown;
        if (/^\{[\s\S]*\}\s*\n\s*\{/.test(trimmed)) data = trimmed.split(/\r?\n/).filter((l) => l.trim()).map((l) => parseJsonOr(l, t.invalidAt));
        else data = parseJsonOr(s, t.invalidAt);
        const rows = records(data).map((x) => {
          if (x === null || typeof x !== "object" || Array.isArray(x)) return { value: x } as Record<string, unknown>;
          if (!flat) return x as Record<string, unknown>;
          const isArr = (v: unknown) => Array.isArray(v);
          if (arrays === "expand") return flattenJson(x, { keepEmpty: true });
          const pre: Record<string, unknown> = {};
          // Flatten objects but keep arrays whole, then render them as JSON or joined text.
          const walk = (o: Record<string, unknown>, p: string) => {
            for (const [k, v] of Object.entries(o)) {
              const key = p ? `${p}.${k}` : k;
              if (v && typeof v === "object" && !isArr(v)) walk(v as Record<string, unknown>, key);
              else pre[key] = v;
            }
          };
          walk(x as Record<string, unknown>, "");
          for (const [k, v] of Object.entries(pre)) if (isArr(v) && arrays === "join") pre[k] = (v as unknown[]).map((e) => (e && typeof e === "object" ? JSON.stringify(e) : String(e))).join("; ");
          return pre;
        });
        const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
        const body = rows.map((r) => keys.map((k) => r[k]));
        return toCsv(header ? [keys, ...body] : body, delim, { quote, eol });
      }}
    />
  );
}
