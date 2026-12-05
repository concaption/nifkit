"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, ErrorText, fmt, type ToolProps } from "./kit";
import { KV, Readout } from "./_utilities-2/ui";
import { MAX_DIGITS, digitsWords, intWords, ordinal, ordinalSuffix } from "./_utilities-2/words";

type Case = "lower" | "sentence" | "title" | "upper";

function applyCase(s: string, c: Case) {
  if (c === "upper") return s.toUpperCase();
  if (c === "sentence") return s.charAt(0).toUpperCase() + s.slice(1);
  if (c === "title") return s.replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bAnd\b/g, "and");
  return s;
}

export default function NumberToWords({ t, c }: ToolProps) {
  const [input, setInput] = useState("1234567.89");
  const [cas, setCas] = useState<Case>("sentence");
  const [and, setAnd] = useState(false);
  const [unit, setUnit] = useState("dollar|dollars|cent|cents");

  const clean = input.trim().replace(/[,\s_]/g, "");
  const m = clean.match(/^([+-])?(\d*)(?:\.(\d*))?$/);
  let err: string | null = null;
  let rows: [string, string][] = [];
  let main = "";
  if (clean && (!m || (!m[2] && !m[3]))) err = t.invalid;
  else if (m && clean) {
    const intStr = (m[2] || "0").replace(/^0+(?=\d)/, "");
    if (intStr.length > MAX_DIGITS) err = fmt(t.tooBig, { n: MAX_DIGITS });
    else {
      const neg = m[1] === "-";
      const int = BigInt(intStr) * (neg ? -1n : 1n);
      const frac = m[3] ?? "";
      const cardinal = intWords(int, and) + (frac ? ` point ${digitsWords(frac)}` : "");
      main = cardinal;
      const [s1, p1, s2, p2] = unit.split("|");
      const cents = Math.round(Number(`0.${frac || "0"}`) * 100);
      const abs = int < 0n ? -int : int;
      const carry = cents === 100 ? 1n : 0n;
      const whole = abs + carry, cc = cents % 100;
      const money = `${neg ? "minus " : ""}${intWords(whole, and)} ${whole === 1n ? s1 : p1}${cc ? ` and ${intWords(BigInt(cc))} ${cc === 1 ? s2 : p2}` : ""}`;
      const cheque = `${neg ? "minus " : ""}${intWords(whole, and)} and ${String(cc).padStart(2, "0")}/100`;
      rows = [
        [t.cardinal, cardinal],
        [t.ordinal, frac ? "-" : ordinal(intWords(int, and))],
        [t.ordinalShort, frac ? "-" : ordinalSuffix(int)],
        [t.currency, money],
        [t.cheque, cheque],
        [t.digits, `${neg ? "minus " : ""}${digitsWords(intStr)}${frac ? ` point ${digitsWords(frac)}` : ""}`],
        [t.formatted, `${neg ? "-" : ""}${BigInt(intStr).toLocaleString()}${frac ? "." + frac : ""}`],
      ].map(([k, v]) => [k, k === t.ordinalShort || k === t.formatted ? v : applyCase(v, cas)]) as [string, string][];
      main = applyCase(main, cas);
    }
  }

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-56 flex-[2]">
          <Input label={t.number} value={input} onChange={(e) => setInput(e.target.value)} inputMode="decimal" dir="ltr" className="font-mono text-lg" />
        </div>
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
      <ErrorText msg={err} />
      {main && (
        <>
          <Readout value={<span className="text-xl leading-relaxed sm:text-2xl">{main}</span>} mono={false} />
          <KV rows={rows} action={(v) => <CopyButton text={v} c={c} />} />
        </>
      )}
    </div>
  );
}
