"use client";
// Delimiter conversion shared by tsv-to-csv, csv-to-tsv and csv-delimiter-converter.
// Reads t keys: openFile, auto, tab, from, to, custom, quoting, quoteMinimal, quoteAll,
// quoteNonNumeric, quoteNone, lineEndings, stats ("{rows} rows, {cols} columns"), customDelim,
// moreOptions, fewerOptions, preview, rowsShown.
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { fmt, type Common } from "../kit";
import { guessDelim, parseCsv, toCsv, type QuoteMode } from "./csv";
import { CsvPreview, MoreOptions, TextIO } from "./ui";

type T = Record<string, string>;

export const quoteOptions = (t: T) => [
  { value: "minimal", label: t.quoteMinimal },
  { value: "all", label: t.quoteAll },
  { value: "nonnumeric", label: t.quoteNonNumeric },
  { value: "none", label: t.quoteNone },
];

export const eolOptions = [
  { value: "\n", label: "LF (Unix, macOS)" },
  { value: "\r\n", label: "CRLF (Windows)" },
];

export function DelimConvert({ t, c, from: fromInit, to: toInit, initial, choose }: { t: T; c: Common; from: string; to: string; initial: string; choose?: boolean }) {
  const [from, setFrom] = useState(fromInit);
  const [to, setTo] = useState(toInit);
  const [custom, setCustom] = useState(";");
  const [quote, setQuote] = useState<QuoteMode>("minimal");
  const [eol, setEol] = useState<"\n" | "\r\n">("\n");
  const outDelim = to === "custom" ? custom || "," : to;
  const opts = [
    { value: ",", label: ", (comma)" },
    { value: ";", label: "; (semicolon)" },
    { value: "\t", label: t.tab },
    { value: "|", label: "| (pipe)" },
  ];
  const ext = outDelim === "\t" ? "tsv" : outDelim === "," ? "csv" : "txt";
  return (
    <TextIO
      t={t}
      c={c}
      initial={initial}
      accept=".csv,.tsv,.txt,.psv"
      outName={(b) => `${b ?? "data"}.${ext}`}
      outDir="ltr"
      controls={
        <>
          {choose && <Select label={t.from} size="sm" containerClassName="w-44" value={from} onChange={setFrom} options={[{ value: "auto", label: t.auto }, ...opts]} />}
          {choose && <Select label={t.to} size="sm" containerClassName="w-44" value={to} onChange={setTo} options={[...opts, { value: "custom", label: t.custom }]} />}
          {choose && to === "custom" && (
            <div className="w-28">
              <Input label={t.customDelim} value={custom} maxLength={5} onChange={(e) => setCustom(e.target.value)} dir="ltr" />
            </div>
          )}
          <MoreOptions c={c}>
            <Select label={t.quoting} size="sm" containerClassName="w-52" value={quote} onChange={(v) => setQuote(v as QuoteMode)} options={quoteOptions(t)} />
            <Select label={t.lineEndings} size="sm" containerClassName="w-48" value={eol} onChange={(v) => setEol(v as "\n" | "\r\n")} options={eolOptions} />
          </MoreOptions>
        </>
      }
      transform={(s) => {
        const d = from === "auto" ? guessDelim(s) : from;
        const rows = parseCsv(s, d);
        return toCsv(rows, outDelim, { quote, eol }) + (rows.length ? eol : "");
      }}
      footer={(input, out) => {
        if (!input) return null;
        const d = from === "auto" ? guessDelim(input) : from;
        const rows = parseCsv(input, d);
        const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
        return (
          <div className="space-y-2">
            <p className="text-sm text-text-tertiary">{fmt(t.stats, { rows: rows.length, cols })}</p>
            <CsvPreview text={out} delim={outDelim} t={t} />
          </div>
        );
      }}
    />
  );
}
