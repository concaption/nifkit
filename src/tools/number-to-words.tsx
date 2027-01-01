"use client";
import { useState } from "react";
import { ArrowUpDown } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, ChipGroup, Controls, CopyButton, ErrorText, PaneHeader, Panel, ResultHero, fmt, type ToolProps } from "./kit";
import { digits, readNumber, spell, toCents } from "./_utilities-2/read-number";
import { KV } from "./_utilities-2/ui";
import { MAX_DIGITS, digitsWords, intWords, ordinal, ordinalSuffix } from "./_utilities-2/words";

type Case = "lower" | "sentence" | "title" | "upper";

const START = "1234567.89";
// Sample input, not interface text: the tool reads English number words in every page language.
const EXAMPLES = ["1234567.8", "two million three hundred thousand", "1.5 million"];

function applyCase(s: string, c: Case) {
  if (c === "upper") return s.toUpperCase();
  if (c === "sentence") return s.charAt(0).toUpperCase() + s.slice(1);
  if (c === "title") return s.replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bAnd\b/g, "and");
  return s;
}

export default function NumberToWords({ t, c }: ToolProps) {
  const [input, setInput] = useState(START);
  const [cas, setCas] = useState<Case>("sentence");
  const [and, setAnd] = useState(false);
  const [unit, setUnit] = useState("dollar|dollars|cent|cents");

  const r = readNumber(input);
  let err: string | null = null;
  let rows: [string, string][] = [];
  let main = "";
  if (r.kind === "big") err = fmt(t.tooBig, { n: MAX_DIGITS });
  else if (r.kind === "bad") err = r.word ? fmt(t.unread, { w: r.word.length > 40 ? `${r.word.slice(0, 40)}...` : r.word }) : t.invalid;
  else if (r.kind !== "empty") {
    const { frac, neg } = r;
    const int = BigInt(r.int) * (neg ? -1n : 1n);
    const words = applyCase(spell(r, and), cas);
    const formatted = digits(r);
    const [s1, p1, s2, p2] = unit.split("|");
    const { whole, cents } = toCents(r);
    // Rounding the cents up can push the very largest number past the last scale word.
    const fits = whole.toString().length <= MAX_DIGITS;
    const amount = `${neg && (whole || cents) ? "minus " : ""}${fits ? intWords(whole, and) : ""}`;
    const money = fits ? `${amount} ${whole === 1n ? s1 : p1}${cents ? ` and ${intWords(BigInt(cents))} ${cents === 1 ? s2 : p2}` : ""}` : "-";
    const cheque = fits ? `${amount} and ${String(cents).padStart(2, "0")}/100` : "-";
    main = r.kind === "words" ? formatted : words;
    rows = [
      ...(r.kind === "words" ? [[t.plain, digits(r, "")] as [string, string]] : []),
      [t.cardinal, words],
      [t.ordinal, frac ? "-" : applyCase(ordinal(intWords(int, and)), cas)],
      [t.ordinalShort, frac ? "-" : ordinalSuffix(int)],
      [t.currency, applyCase(money, cas)],
      [t.cheque, applyCase(cheque, cas)],
      [t.digits, applyCase(`${neg ? "minus " : ""}${digitsWords(r.int)}${frac ? ` point ${digitsWords(frac)}` : ""}`, cas)],
      [t.formatted, formatted],
    ];
  }

  return (
    <div className="space-y-4">
      <Panel>
        <PaneHeader label={t.numberOrWords} htmlFor="ntw-in">
          <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea
          id="ntw-in"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          // While the starting example is showing, the first click selects it all, so typing replaces it.
          onFocus={(e) => {
            if (input !== START) return;
            const el = e.currentTarget;
            requestAnimationFrame(() => el.select());
          }}
          rows={2}
          dir="ltr"
          spellCheck={false}
          autoCapitalize="none"
          placeholder={t.placeholder}
          className="field block max-h-60 min-h-20 resize-y font-mono text-lg [field-sizing:content]"
        />
        <ErrorText msg={err} />
        <ChipGroup className="mt-3" label={t.examples} showLabel="inline" options={EXAMPLES.map((v) => ({ value: v, label: v, dir: "ltr" }))} onPick={setInput} />
      </Panel>
      {main && (
        <ResultHero
          live
          // On phones the buttons go under the answer, so the words get the full card width.
          className="max-sm:flex-col max-sm:flex-nowrap max-sm:items-stretch"
          label={r.kind === "words" ? t.inDigits : t.inWords}
          value={r.kind === "words" ? main : <span className="text-xl leading-relaxed sm:text-2xl">{main}</span>}
          action={
            <>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setInput(main)}>
                <ArrowUpDown size={15} aria-hidden="true" />
                {t.swap}
              </Button>
              <CopyButton text={main} c={c} variant="primary" />
            </>
          }
        />
      )}
      <Controls>
        <Select
          label={t.case}
          value={cas}
          onChange={(v) => setCas(v as Case)}
          containerClassName="w-full sm:w-40"
          options={[
            { value: "lower", label: t.lower },
            { value: "sentence", label: t.sentence },
            { value: "title", label: t.title },
            { value: "upper", label: t.upper },
          ]}
        />
        <Select
          label={t.currencyUnit}
          value={unit}
          onChange={setUnit}
          containerClassName="w-full sm:w-56"
          options={[
            { value: "dollar|dollars|cent|cents", label: t.cur_usd },
            { value: "euro|euros|cent|cents", label: t.cur_eur },
            { value: "pound|pounds|penny|pence", label: t.cur_gbp },
            { value: "rupee|rupees|paisa|paise", label: t.cur_inr },
            { value: "dirham|dirhams|fils|fils", label: t.cur_aed },
          ]}
        />
        <Check label={t.useAnd} v={and} set={setAnd} />
      </Controls>
      {main && <KV rows={rows} action={(v) => <CopyButton text={v} c={c} />} />}
    </div>
  );
}
