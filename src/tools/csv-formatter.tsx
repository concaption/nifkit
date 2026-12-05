"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, fmt, type ToolProps } from "./kit";
import { guessDelim, parseCsv, toCsv, type QuoteMode } from "./_data/csv";
import { eolOptions, quoteOptions } from "./_data/convert";
import { CsvPreview, MoreOptions, TextIO, delimOptions } from "./_data/ui";

export default function CsvFormatter({ t, c }: ToolProps) {
  const [inDelim, setInDelim] = useState("auto");
  const [outDelim, setOutDelim] = useState("same");
  const [quote, setQuote] = useState<QuoteMode>("minimal");
  const [eol, setEol] = useState<"\n" | "\r\n">("\n");
  const [trim, setTrim] = useState(true);
  const [collapse, setCollapse] = useState(false);
  const [dropEmpty, setDropEmpty] = useState(true);
  const [pad, setPad] = useState(true);
  const [finalEol, setFinalEol] = useState(true);
  const [bom, setBom] = useState(false);

  const run = (s: string) => {
        const d = inDelim === "auto" ? guessDelim(s) : inDelim;
        const od = outDelim === "same" ? d : outDelim;
        let rows = parseCsv(s, d).map((r) =>
          r.map((v) => {
            let x = v;
            if (collapse) x = x.replace(/[ \t]+/g, " ");
            if (trim) x = x.trim();
            return x;
          }),
        );
        let dropped = 0;
        if (dropEmpty) {
          const before = rows.length;
          rows = rows.filter((r) => r.some((x) => x.trim() !== ""));
          dropped = before - rows.length;
        }
        const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
        let padded = 0;
        if (pad)
          rows = rows.map((r) => {
            if (r.length >= cols) return r;
            padded++;
            return [...r, ...Array(cols - r.length).fill("")];
          });
        const out = toCsv(rows, od, { quote, eol }) + (finalEol && rows.length ? eol : "");
        return { out: (bom ? "\ufeff" : "") + out, info: { rows: rows.length, cols, padded, dropped } };
  };

  return (
    <TextIO
      t={t}
      c={c}
      accept=".csv,.tsv,.txt"
      outDir="ltr"
      initial={'name ,  city,score\n  Ada,London ,  91\n\n"Linus","Helsinki"\nGrace,"New  York",88,extra\n'}
      outName={(b) => `${b ?? "data"}-formatted.${(outDelim === "same" ? inDelim : outDelim) === "\t" ? "tsv" : "csv"}`}
      controls={
        <>
          <Select label={t.inputDelimiter} size="sm" containerClassName="w-44" value={inDelim} onChange={setInDelim} options={delimOptions(t)} />
          <Select label={t.quoting} size="sm" containerClassName="w-52" value={quote} onChange={(v) => setQuote(v as QuoteMode)} options={quoteOptions(t)} />
          <Check label={t.trim} v={trim} set={setTrim} />
          <Check label={t.dropEmpty} v={dropEmpty} set={setDropEmpty} />
          <Check label={t.pad} v={pad} set={setPad} />
          <MoreOptions t={t}>
            <Select label={t.outputDelimiter} size="sm" containerClassName="w-44" value={outDelim} onChange={setOutDelim} options={[{ value: "same", label: t.same }, ...delimOptions(t, false)]} />
            <Select label={t.lineEndings} size="sm" containerClassName="w-48" value={eol} onChange={(v) => setEol(v as "\n" | "\r\n")} options={eolOptions} />
            <Check label={t.collapse} v={collapse} set={setCollapse} />
            <Check label={t.finalEol} v={finalEol} set={setFinalEol} />
            <Check label={t.addBom} v={bom} set={setBom} />
          </MoreOptions>
        </>
      }
      transform={(s) => run(s).out}
      footer={(input, out) =>
        input ? (
          <div className="space-y-2">
            <p className="text-sm text-text-tertiary">{fmt(t.summary, run(input).info)}</p>
            <CsvPreview text={out.replace(/^\ufeff/, "")} delim={outDelim === "same" ? (inDelim === "auto" ? guessDelim(input) : inDelim) : outDelim} t={t} />
          </div>
        ) : null
      }
    />
  );
}
