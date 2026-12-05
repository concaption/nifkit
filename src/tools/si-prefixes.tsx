"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CopyButton, ErrorText, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { DataTable, tableStrings, type Col, type Row } from "./_eng-reference/DataTable";

// SI prefixes (BIPM SI Brochure, 9th edition, incl. ronna/quetta/ronto/quecto adopted by the 27th CGPM, 2022)
// and IEC 80000-13 binary prefixes.
const SI: [string, string, number][] = [
  ["quetta", "Q", 30], ["ronna", "R", 27], ["yotta", "Y", 24], ["zetta", "Z", 21], ["exa", "E", 18], ["peta", "P", 15], ["tera", "T", 12], ["giga", "G", 9], ["mega", "M", 6], ["kilo", "k", 3], ["hecto", "h", 2], ["deca", "da", 1],
  ["", "", 0],
  ["deci", "d", -1], ["centi", "c", -2], ["milli", "m", -3], ["micro", "μ", -6], ["nano", "n", -9], ["pico", "p", -12], ["femto", "f", -15], ["atto", "a", -18], ["zepto", "z", -21], ["yocto", "y", -24], ["ronto", "r", -27], ["quecto", "q", -30],
];
const BIN: [string, string, number, string][] = [
  ["kibi", "Ki", 10, "kilo"], ["mebi", "Mi", 20, "mega"], ["gibi", "Gi", 30, "giga"], ["tebi", "Ti", 40, "tera"], ["pebi", "Pi", 50, "peta"], ["exbi", "Ei", 60, "exa"], ["zebi", "Zi", 70, "zetta"], ["yobi", "Yi", 80, "yotta"],
];
const SHORT_SCALE: Record<number, string> = { 30: "nonillion", 27: "octillion", 24: "septillion", 21: "sextillion", 18: "quintillion", 15: "quadrillion", 12: "trillion", 9: "billion", 6: "million", 3: "thousand", 2: "hundred", 1: "ten", 0: "one", [-1]: "tenth", [-2]: "hundredth", [-3]: "thousandth", [-6]: "millionth", [-9]: "billionth", [-12]: "trillionth", [-15]: "quadrillionth", [-18]: "quintillionth", [-21]: "sextillionth", [-24]: "septillionth", [-27]: "octillionth", [-30]: "nonillionth" };

const SYMBOLS = new Map<string, number>(SI.filter((p) => p[1]).map((p) => [p[1], p[2]]));
SYMBOLS.set("u", -6).set("µ", -6).set("K", 3);

/** "4.7k", "4k7", "2.2e-6", "3.3 µ", "-12 M" -> number. */
function parseValue(s: string): number | null {
  const x = s.trim().replace(/\s+/g, "").replace(/,/g, "");
  if (!x) return null;
  const rkm = /^([+-]?\d+)(da|[QRYZEPTGMkKhdcmuµμnpfazyrq])(\d+)$/.exec(x);
  if (rkm) return parseFloat(`${rkm[1]}.${rkm[3]}`) * 10 ** SYMBOLS.get(rkm[2])!;
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(da|[QRYZEPTGMkKhdcmuµμnpfazyrq])?$/.exec(x);
  if (!m) return null;
  return parseFloat(m[1]) * (m[2] ? 10 ** SYMBOLS.get(m[2])! : 1);
}

const trim = (v: number, d = 10) => String(+v.toPrecision(d));

function engineering(v: number) {
  if (v === 0) return { mant: 0, exp: 0 };
  const exp = Math.floor(Math.log10(Math.abs(v)) / 3) * 3;
  let mant = +(v / 10 ** exp).toPrecision(12);
  if (Math.abs(mant) >= 1000) return { mant: +(mant / 1000).toPrecision(12), exp: exp + 3 };
  return { mant, exp };
}

type Tab = "convert" | "si" | "binary";

export default function SiPrefixes({ t, c }: ToolProps) {
  const [tab, setTab] = useState<Tab>("convert");
  const [input, setInput] = useState("0.0047");
  const [from, setFrom] = useState("0");
  const [to, setTo] = useState("-6");
  const [unit, setUnit] = useState("F");

  const opts = SI.map(([name, sym, e]) => ({ value: String(e), label: name ? `${name} (${sym}), 10^${e}` : t.noPrefix }));
  const base = parseValue(input);
  const res = useMemo(() => {
    if (base === null) return null;
    const v = base * 10 ** Number(from);
    const out = v / 10 ** Number(to);
    const eng = engineering(v);
    const pre = SI.find((p) => p[2] === eng.exp);
    return { v, out, eng, pre, sci: (+v.toPrecision(12)).toExponential() };
  }, [base, from, to]);

  const siCols: Col[] = [
    { key: "name", label: t.prefix },
    { key: "sym", label: t.symbol, ltr: true, className: "font-mono" },
    { key: "pow", label: t.factor, num: true, text: (r) => `1e${r.pow}`, render: (r) => <span>10<sup>{r.pow}</sup></span> },
    { key: "dec", label: t.decimal, ltr: true, className: "font-mono text-xs" },
    { key: "word", label: t.shortScale },
  ];
  const siRows: Row[] = SI.filter((p) => p[1]).map(([name, sym, e]) => ({
    name,
    sym,
    pow: e,
    dec: e >= 0 ? "1" + "0".repeat(e) : "0." + "0".repeat(-e - 1) + "1",
    word: SHORT_SCALE[e],
  }));
  const binCols: Col[] = [
    { key: "name", label: t.prefix },
    { key: "sym", label: t.symbol, ltr: true, className: "font-mono" },
    { key: "pow", label: t.factor, num: true, text: (r) => `2^${r.pow}`, render: (r) => <span>2<sup>{r.pow}</sup></span> },
    { key: "exact", label: t.exactValue, num: true },
    { key: "diff", label: t.vsDecimal, num: true },
  ];
  const binRows: Row[] = BIN.map(([name, sym, p, dec]) => {
    const exact = 2n ** BigInt(p);
    const decPow = (p / 10) * 3;
    return { name, sym, pow: p, exact: exact.toString(), diff: `+${((Number(exact) / 10 ** decPow - 1) * 100).toFixed(2)}% (${dec})` };
  });

  return (
    <div className="space-y-4">
      <Segmented label={t.view} value={tab} onChange={setTab} options={[{ value: "convert", label: t.tabConvert }, { value: "si", label: t.tabSi }, { value: "binary", label: t.tabBinary }]} />
      {tab === "convert" && (
        <>
          <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input label={t.value} value={input} onChange={(e) => setInput(e.target.value)} dir="ltr" spellCheck={false} autoComplete="off" />
            <Select label={t.fromPrefix} value={from} onChange={setFrom} options={opts} searchable />
            <Select label={t.toPrefix} value={to} onChange={setTo} options={opts} searchable />
            <Input label={t.unit} value={unit} onChange={(e) => setUnit(e.target.value)} dir="ltr" spellCheck={false} autoComplete="off" />
          </div>
          <p className="text-xs text-text-tertiary">{t.inputHint}</p>
          {base === null ? (
            <ErrorText msg={input.trim() ? t.badNumber : null} />
          ) : (
            res && (
              <>
                <Stats>
                  <Stat label={t.converted} value={<span dir="ltr">{trim(res.out, 12)} {SI.find((p) => String(p[2]) === to)![1]}{unit}</span>} live />
                  <Stat label={t.engNotation} value={<span dir="ltr">{trim(res.eng.mant, 12)} × 10<sup>{res.eng.exp}</sup></span>} />
                  <Stat label={t.withPrefix} value={<span dir="ltr">{res.pre ? `${trim(res.eng.mant, 12)} ${res.pre[1]}${unit}` : "-"}</span>} hint={res.pre?.[0] || undefined} />
                  <Stat label={t.scientific} value={<span dir="ltr">{res.sci}</span>} />
                </Stats>
                <div className="flex flex-wrap justify-end gap-2">
                  <CopyButton text={`${trim(res.out, 12)} ${SI.find((p) => String(p[2]) === to)![1]}${unit}`} c={c} />
                </div>
                <div className="panel overflow-x-auto p-0">
                  <table className="w-full text-sm" dir="ltr">
                    <caption className="sr-only">{t.allPrefixes}</caption>
                    <tbody>
                      {SI.filter((p) => Math.abs(p[2]) <= 15).map(([name, sym, e]) => (
                        <tr key={e} className={`border-b border-border last:border-0 ${String(e) === to ? "bg-brand-primary-light/50" : ""}`}>
                          <td className="whitespace-nowrap px-3 py-1.5 text-text-secondary">{name || t.noPrefix}</td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-end font-mono tabular-nums text-text-primary">
                            {trim(res.v / 10 ** e, 10)} {sym}
                            {unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )
          )}
        </>
      )}
      {tab === "si" && <DataTable cols={siCols} rows={siRows} c={c} s={tableStrings(t)} filename="si-prefixes" caption={t.tabSi} />}
      {tab === "binary" && <DataTable cols={binCols} rows={binRows} c={c} s={tableStrings(t)} filename="binary-prefixes" caption={t.tabBinary} />}
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
