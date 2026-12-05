"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, ErrorText, fmt, type ToolProps } from "./kit";
import { SI, formats, parseDec, roundSig, sigFigs, superscript } from "./_math-science/sci";

const EXAMPLES = ["0.000047", "602214076000000000000000", "6.674e-11", "3.2 x 10^5", "299792458", "-0.00120"];

export default function ScientificNotationConverter({ t, c }: ToolProps) {
  const [input, setInput] = useState("0.000047");
  const [sf, setSf] = useState("auto");
  const d = parseDec(input);
  const typed = d ? sigFigs(input) : null;
  const n = sf === "auto" ? (typed?.n ?? 15) : Number(sf);
  const r = d ? roundSig(d, n) : null;
  const f = r ? formats(r, n) : null;
  const prefix = f ? SI[f.engExp] : undefined;

  const rows: [string, string, string?][] = f
    ? [
        [t.scientific, f.sci, `${f.mant} × 10${superscript(f.exp)}`],
        [t.eNotation, f.e],
        [t.engineering, f.eng, `${f.engMant} × 10${superscript(f.engExp)}`],
        [t.decimal, f.plain],
        ...(prefix ? ([[t.siPrefix, `${f.engMant} ${prefix}`, fmt(t.withPrefix, { x: `${f.engMant} ${prefix}` })]] as [string, string, string][]) : []),
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <Input label={t.number} value={input} onChange={(e) => setInput(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} autoComplete="off" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-tertiary">{t.examples}</span>
          {EXAMPLES.map((x) => (
            <Button key={x} size="sm" variant="ghost" className="font-mono" dir="ltr" onClick={() => setInput(x)}>
              {x}
            </Button>
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.accepts}</p>
      </div>
      <Controls>
        <Select
          label={t.sigFigs}
          value={sf}
          onChange={setSf}
          options={[{ value: "auto", label: typed ? fmt(t.auto, { n: typed.n }) : t.autoPlain }, ...Array.from({ length: 15 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))]}
          containerClassName="w-full sm:w-56"
        />
      </Controls>
      {!d ? (
        <ErrorText msg={input.trim() ? t.invalid : null} />
      ) : (
        <>
          <div className="panel divide-y divide-border p-0">
            {rows.map(([label, value, pretty]) => (
              <div key={label} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs text-text-secondary">{label}</p>
                  <p className="break-all font-mono text-lg text-text-primary" dir="ltr">
                    {pretty ?? value}
                  </p>
                </div>
                <CopyButton text={value} c={c} />
              </div>
            ))}
          </div>
          {typed && (
            <div className="panel space-y-1 text-sm text-text-secondary">
              <p>
                {fmt(t.typedSig, { n: typed.n })} {typed.ambiguous && t.ambiguous}
              </p>
              <p>{fmt(t.orderOfMag, { n: d.exp })}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
