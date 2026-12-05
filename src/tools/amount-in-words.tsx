"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, ErrorText, Field, Panel, Segmented, type ToolProps } from "./kit";
import { MAX_DIGITS, intWords } from "./_business/words";

// [code, major singular, major plural, minor singular, minor plural, minor digits]
const CUR: [string, string, string, string, string, number][] = [
  ["USD", "dollar", "dollars", "cent", "cents", 2],
  ["EUR", "euro", "euros", "cent", "cents", 2],
  ["GBP", "pound", "pounds", "penny", "pence", 2],
  ["INR", "rupee", "rupees", "paisa", "paise", 2],
  ["PKR", "rupee", "rupees", "paisa", "paisa", 2],
  ["CAD", "dollar", "dollars", "cent", "cents", 2],
  ["AUD", "dollar", "dollars", "cent", "cents", 2],
  ["NZD", "dollar", "dollars", "cent", "cents", 2],
  ["SGD", "dollar", "dollars", "cent", "cents", 2],
  ["AED", "dirham", "dirhams", "fils", "fils", 2],
  ["SAR", "riyal", "riyals", "halala", "halalas", 2],
  ["CHF", "franc", "francs", "centime", "centimes", 2],
  ["ZAR", "rand", "rand", "cent", "cents", 2],
  ["NGN", "naira", "naira", "kobo", "kobo", 2],
  ["BDT", "taka", "taka", "poisha", "poisha", 2],
  ["PHP", "peso", "pesos", "centavo", "centavos", 2],
  ["MXN", "peso", "pesos", "centavo", "centavos", 2],
  ["JPY", "yen", "yen", "", "", 0],
  ["KWD", "dinar", "dinars", "fils", "fils", 3],
];

type Style = "words" | "fraction";
type Case = "sentence" | "title" | "upper" | "lower";

export default function AmountInWords({ t, c }: ToolProps) {
  const [amount, setAmount] = useState("1250.75");
  const [cur, setCur] = useState("USD");
  const [custom, setCustom] = useState({ major: "unit", majors: "units", minor: "hundredth", minors: "hundredths" });
  const [style, setStyle] = useState<Style>("words");
  const [kase, setKase] = useState<Case>("sentence");
  const [only, setOnly] = useState(true);
  const [and, setAnd] = useState(false);
  const [indian, setIndian] = useState(false);

  const def = cur === "custom" ? (["", custom.major, custom.majors, custom.minor, custom.minors, 2] as const) : CUR.find((x) => x[0] === cur)!;
  const digits = def[5];

  const { text, err } = useMemo(() => {
    const raw = amount.trim().replace(/[\s,_']/g, "");
    if (!raw) return { text: "", err: null };
    const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(raw);
    if (!m || (!m[2] && !m[3])) return { text: "", err: t.invalid };
    if ((m[2] ?? "").replace(/^0+/, "").length > MAX_DIGITS) return { text: "", err: t.tooBig };
    // Round the fraction to the currency's minor digits.
    const frac = (m[3] ?? "").padEnd(digits + 1, "0");
    let major = BigInt(m[2] || "0");
    let minor = digits ? Number(frac.slice(0, digits)) : 0;
    if (Number(frac[digits]) >= 5) {
      minor += 1;
      if (digits === 0 || minor >= 10 ** digits) {
        minor = 0;
        major += 1n;
      }
    }
    const majorName = major === 1n ? def[1] : def[2];
    const minorName = minor === 1 ? def[3] : def[4];
    let s = `${intWords(major, and, indian)} ${majorName}`.trim();
    if (digits && style === "fraction") s += ` ${t.and} ${String(minor).padStart(digits, "0")}/${10 ** digits}`;
    else if (digits && minor > 0) s += ` ${t.and} ${intWords(BigInt(minor), and)} ${minorName}`.trimEnd();
    if (m[1]) s = `${t.minus} ${s}`;
    if (only) s += ` ${t.only}`;
    s = s.replace(/\s+/g, " ").trim();
    if (kase === "upper") s = s.toUpperCase();
    else if (kase === "lower") s = s.toLowerCase();
    else if (kase === "title") s = s.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(And)\b/g, "and");
    else s = s.charAt(0).toUpperCase() + s.slice(1);
    return { text: s, err: null };
  }, [amount, def, digits, style, kase, only, and, indian, t]);

  const fmtNum = useMemo(() => {
    const n = Number(amount.replace(/[\s,_']/g, ""));
    if (!Number.isFinite(n)) return "";
    try {
      return cur === "custom" ? n.toLocaleString(indian ? "en-IN" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n.toLocaleString(indian ? "en-IN" : "en-US", { style: "currency", currency: cur });
    } catch {
      return "";
    }
  }, [amount, cur, indian]);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2">
        <Input label={t.amount} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" dir="ltr" className="font-mono" />
        <Select label={t.currency} value={cur} onChange={setCur} options={[...CUR.map((x) => ({ value: x[0], label: `${x[0]} - ${x[2]}` })), { value: "custom", label: t.custom }]} />
        {cur === "custom" && (
          <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:grid-cols-4">
            {(["major", "majors", "minor", "minors"] as const).map((k) => (
              <Input key={k} label={t["c_" + k]} value={custom[k]} dir="ltr" onChange={(e) => setCustom((p) => ({ ...p, [k]: e.target.value }))} />
            ))}
          </div>
        )}
      </Controls>
      <Controls>
        <Field label={t.style}>
          <Segmented
            value={style}
            onChange={setStyle}
            label={t.style}
            options={[
              { value: "words", label: t.styleWords },
              { value: "fraction", label: t.styleCheque },
            ]}
          />
        </Field>
        <Field label={t.case}>
          <Segmented
            value={kase}
            onChange={setKase}
            label={t.case}
            options={[
              { value: "sentence", label: t.sentence },
              { value: "title", label: t.title },
              { value: "upper", label: "ABC" },
              { value: "lower", label: "abc" },
            ]}
          />
        </Field>
        <Check label={t.onlyLabel} v={only} set={setOnly} />
        <Check label={t.andLabel} v={and} set={setAnd} />
        <Check label={t.indian} v={indian} set={setIndian} />
      </Controls>
      <ErrorText msg={err} />
      <Panel className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-text-secondary" dir="ltr">
            {fmtNum}
          </span>
          <CopyButton text={text} c={c} />
        </div>
        <p className="min-h-8 break-words text-lg font-medium leading-7 text-text-primary" dir="ltr">
          {text || <span className="text-sm font-normal text-text-tertiary">{t.empty}</span>}
        </p>
      </Panel>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
