"use client";
// Square root, cube root and n-th root: exact simplified radical form (from the prime factorization), the
// decimal value to 20 places (or more) computed with BigInt integer roots, and the worked steps.
import { useMemo, useState } from "react";
import { ChipGroup, CopyButton, ErrorText, Field, KeyValue, MoreOptions, ResultHero, Segmented, fmt, useUrlState, type ToolProps } from "../kit";
import { Num } from "../_utilities/ui";
import { group, iroot, parseQ, q, rootDigits, toDecimal, type Q } from "./dec";
import { factorText, radicalText, rootSign, simplifyRadical, sup } from "./radical";
import { Examples, Steps, stepsText, type StepLine } from "./ui";

const DPS = [5, 10, 20, 50, 100];

/** Radical drawn with an overline (vinculum) over the radicand. */
function RadicalView({ text, k }: { text: string; k: number }) {
  const sign = rootSign(k);
  const at = text.indexOf(sign);
  if (at < 0) return <span dir="ltr">{text}</span>;
  const before = text.slice(0, at);
  const rest = text.slice(at + sign.length);
  const m = /^(\d+)(i?)(\/\d+)?$/.exec(rest);
  if (!m) return <span dir="ltr">{text}</span>;
  return (
    <span dir="ltr" className="whitespace-nowrap">
      {before}
      {sign}
      <span className="border-t-2 border-current ps-0.5">{m[1]}</span>
      {m[2]}
      {m[3]}
    </span>
  );
}

export default function RootTool({ t, c, index }: ToolProps & { index: 2 | 3 }) {
  const [x, setX] = useState(index === 2 ? "72" : "54");
  const [k, setK] = useState<number>(index);
  const [dp, setDp] = useState(20);
  useUrlState({
    n: { value: x.trim(), set: setX, default: index === 2 ? "72" : "54", maxLen: 120 },
    k: { value: k, set: (v: number) => Number.isInteger(v) && v >= 2 && v <= 64 && setK(v), default: index },
    dp: { value: dp, set: (v: number) => Number.isInteger(v) && v >= 0 && v <= 500 && setDp(v), default: 20 },
  });

  const a: Q | null = useMemo(() => (x.trim() ? parseQ(x) : null), [x]);
  const big = a && (a.n.toString().length > 400 || a.d.toString().length > 400);
  const res = useMemo(() => {
    if (!a || big) return null;
    const r = simplifyRadical(a, k);
    const exactText = radicalText(r, k);
    const digits = rootDigits(a, k, dp);
    const dec = (r.negative ? "-" : "") + digits + (r.imaginary ? "i" : "");
    const perfect = r.rad === 1n || r.N === 0n;
    // Steps
    const s: StepLine[] = [];
    const abs = r.negative || r.imaginary ? q(-a.n, a.d) : a;
    const absStr = toDecimal(abs, 40).s;
    if (r.imaginary) s.push({ title: t.stepImag, math: `${rootSign(k)}(${toDecimal(a, 40).s}) = ${rootSign(k)}${absStr} × i` });
    if (r.negative) s.push({ title: t.stepNeg, math: `${rootSign(k)}(${toDecimal(a, 40).s}) = -${rootSign(k)}${absStr}` });
    if (a.d !== 1n) s.push({ title: fmt(t.stepFraction, { d: a.d.toString() }), math: `${rootSign(k)}(${abs.n}/${abs.d}) = ${rootSign(k)}(${abs.n} × ${abs.d}${k > 2 ? sup(k - 1) : ""}) / ${abs.d} = ${rootSign(k)}${r.N} / ${abs.d}` });
    if (r.N > 1n && r.factors.length) {
      s.push({ title: t.stepFactor, math: `${r.N} = ${factorText(r.factors)}` });
      const pulled = r.factors.filter(([, e]) => e >= k);
      if (pulled.length) {
        const groups = r.factors.map(([p, e]) => {
          const g = Math.floor(e / k),
            rem = e % k;
          return [g ? `(${p}${sup(g)})${sup(k)}` : "", rem ? (rem > 1 ? `${p}${sup(rem)}` : String(p)) : ""].filter(Boolean).join(" × ");
        });
        s.push({ title: fmt(t.stepGroup, { k }), math: `${rootSign(k)}${r.N} = ${rootSign(k)}(${groups.join(" × ")})` });
        const out = r.factors.filter(([, e]) => e >= k).map(([p, e]) => (Math.floor(e / k) > 1 ? `${p}${sup(Math.floor(e / k))}` : String(p)));
        s.push({ title: t.stepPull, math: `= ${out.join(" × ")}${r.rad !== 1n ? ` × ${rootSign(k)}${r.rad}` : ""}` });
      } else s.push({ title: fmt(t.stepNoPowers, { k }) });
    }
    if (r.partial) s.push({ title: t.stepPartial });
    s.push({ title: t.stepResult, math: `${rootSign(k)}(${toDecimal(a, 40).s}) = ${exactText}${perfect ? "" : ` ≈ ${dec}`}` });
    // Neighbouring perfect powers for whole numbers.
    let between: [string, string] | null = null;
    if (!perfect && a.d === 1n && a.n > 0n && a.n < 10n ** 300n) {
      const lo = iroot(a.n, k);
      between = [`${lo}${sup(k)} = ${group((lo ** BigInt(k)).toString())}`, `${lo + 1n}${sup(k)} = ${group(((lo + 1n) ** BigInt(k)).toString())}`];
    }
    return { r, exactText, dec, perfect, steps: s, between };
  }, [a, big, k, dp, t]);

  const err = !x.trim() ? "" : !a ? t.badNumber : big ? t.tooBig : "";
  const kOpts = [
    { value: "2", label: t.square },
    { value: "3", label: t.cube },
    { value: "n", label: t.nth },
  ];

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Num className="min-w-0 flex-1 basis-48" label={t.number} value={x} onChange={setX} placeholder="72" hint={t.numberHint} prefix={<span dir="ltr">{rootSign(k)}</span>} />
          <Segmented label={t.root} value={k === 2 ? "2" : k === 3 ? "3" : "n"} onChange={(v) => setK(v === "n" ? (k > 3 ? k : 4) : Number(v))} options={kOpts} size="field" />
          {k > 3 && <Num className="w-24" label={t.index} value={String(k)} onChange={(v) => { const n = Number(v); if (Number.isInteger(n) && n >= 2 && n <= 64) setK(n); }} />}
        </div>
        <Examples label={t.examples} items={index === 2 ? ["72", "50", "2", "1/3", "0.25", "-16", "12345678987654321"] : ["54", "27", "-125", "16", "1/8", "1000000"]} onPick={setX} />
      </div>
      <ErrorText msg={err} />
      {res && (
        <div aria-live="polite" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <ResultHero
              label={res.perfect ? t.exact : t.simplified}
              value={<RadicalView text={res.exactText} k={k} />}
              sub={res.perfect ? t.perfectNote : res.r.partial ? t.partialNote : t.simplifiedNote}
              action={<CopyButton text={res.exactText} c={c} />}
            />
            <ResultHero tone="neutral" label={fmt(t.decimal, { n: dp })} value={<span className="text-[18px] sm:text-[20px] [overflow-wrap:anywhere]">{res.dec}</span>} action={<CopyButton text={res.dec} c={c} />} />
          </div>
          <KeyValue
            framed
            items={[
              [t.check, <span key="c" dir="ltr" className="font-mono text-[13px]">{`(${res.exactText})${sup(k)} = ${toDecimal(a!, 40).s}`}</span>],
              ...(res.between ? [[t.between, <span key="b" dir="ltr" className="font-mono text-[13px]">{`${res.between[0]} < ${toDecimal(a!, 0).s} < ${res.between[1]}`}</span>] as const] : []),
            ]}
          />
          <Steps title={t.steps} steps={res.steps} copy={stepsText(res.steps.map((s) => ({ title: String(s.title), math: s.math })))} c={c} />
        </div>
      )}
      <MoreOptions c={c}>
        <Field label={t.places}>
          <ChipGroup label={t.places} value={dp} onChange={setDp} options={DPS.map((d) => ({ value: d, label: String(d) }))} />
        </Field>
      </MoreOptions>
    </div>
  );
}
