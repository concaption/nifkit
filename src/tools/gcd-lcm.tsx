"use client";
import { useMemo, useState } from "react";
import { DataTable, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { factorize } from "./_math-2/factor";
import { gcd, lcm, parseBig, tokens } from "./_utilities/int";
import { Headline } from "./_utilities/ui";

/** Euclid's steps for two numbers: a = q x b + r. */
function steps(a: bigint, b: bigint) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  if (a < b) [a, b] = [b, a];
  const out: string[] = [];
  while (b && out.length < 200) {
    const q = a / b,
      r = a % b;
    out.push(`${a.toLocaleString()} = ${q.toLocaleString()} × ${b.toLocaleString()} + ${r.toLocaleString()}`);
    [a, b] = [b, r];
  }
  return out;
}

const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const pw = (p: bigint, e: number) => (e > 1 ? `${p}${String(e).replace(/\d/g, (d) => SUP[d])}` : String(p));
const fText = (f: [bigint, number][]) => (f.length ? f.map(([p, e]) => pw(p, e)).join(" × ") : "1");

/** Prime factorizations of each number (skipped past 40 digits or if factoring takes too long). */
function primeMethod(ns: bigint[]) {
  try {
    const abs = ns.map((x) => (x < 0n ? -x : x));
    if (abs.some((x) => x === 0n || x.toString().length > 40)) return null;
    const fs = abs.map((x) => (x === 1n ? [] : factorize(x, 800)));
    const primes = [...new Set(fs.flatMap((f) => f.map(([p]) => p)))].sort((a, b) => (a < b ? -1 : 1));
    const exp = (f: [bigint, number][], p: bigint) => f.find(([q]) => q === p)?.[1] ?? 0;
    const g: [bigint, number][] = [],
      l: [bigint, number][] = [];
    for (const p of primes) {
      const es = fs.map((f) => exp(f, p));
      const lo = Math.min(...es),
        hi = Math.max(...es);
      if (lo) g.push([p, lo]);
      l.push([p, hi]);
    }
    return { rows: abs.map((x, i) => ({ n: x, f: fs[i] })), g, l };
  } catch {
    return null;
  }
}

/** All divisors of a small number. */
function divisors(n: bigint): bigint[] {
  const out: bigint[] = [],
    hi: bigint[] = [];
  for (let d = 1n; d * d <= n; d++)
    if (n % d === 0n) {
      out.push(d);
      if (d * d !== n) hi.unshift(n / d);
    }
  return out.concat(hi);
}

export default function GcdLcm({ t, c }: ToolProps) {
  const [s, setS] = useState("48, 180, 324");
  const toks = tokens(s);
  const nums = toks.map(parseBig);
  const bad = toks.filter((_, i) => nums[i] === null);
  const ns = nums.filter((x): x is bigint => x !== null);
  const ok = ns.length >= 2;
  const g = ok ? ns.reduce((a, b) => gcd(a, b)) : 0n;
  const l = ok ? ns.reduce((a, b) => lcm(a, b)) : 0n;
  const lStr = l.toLocaleString();
  const pm = useMemo(() => (ok && ns.length <= 12 ? primeMethod(ns) : null), [ok, s]); // eslint-disable-line react-hooks/exhaustive-deps
  const small = ok && ns.length <= 4 && ns.every((x) => x > 0n && x <= 10000n);
  return (
    <div className="space-y-4">
      <Panel>
        <Field label={t.numbers} htmlFor="gcd-in" hint={bad.length ? fmt(t.ignored, { list: bad.slice(0, 5).join(", ") }) : t.numbersHint}>
          <textarea id="gcd-in" className="code-field min-h-24" dir="ltr" value={s} onChange={(e) => setS(e.target.value)} />
        </Field>
      </Panel>
      {ok ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Headline label={t.gcd} value={g.toLocaleString()} sub={t.gcdHint} copy={g.toString()} c={c} />
            <Headline label={t.lcm} value={lStr.length > 60 ? `${lStr.slice(0, 60)}...` : lStr} sub={t.lcmHint} copy={l.toString()} c={c} />
          </div>
          <Stats>
            <Stat label={t.count} value={ns.length} />
            <Stat label={t.coprime} value={g === 1n ? t.yes : t.no} hint={t.coprimeHint} />
            {g > 0n && <Stat label={t.reduced} value={<span dir="ltr">{ns.slice(0, 4).map((x) => (x / g).toLocaleString()).join(" : ") + (ns.length > 4 ? " ..." : "")}</span>} hint={t.reducedHint} />}
          </Stats>
          {pm && (
            <Panel className="space-y-3">
              <div className="text-sm font-medium text-text-primary">{t.primeMethod}</div>
              <DataTable
                rows={pm.rows}
                rowKey={(r) => r.n.toString()}
                columns={[
                  { header: t.number, mono: true, render: (r) => <span dir="ltr">{r.n.toLocaleString()}</span> },
                  { header: t.factorization, mono: true, render: (r) => <span dir="ltr">{fText(r.f)}</span> },
                ]}
              />
              <ul className="space-y-1 font-mono text-[13px] text-text-secondary" dir="ltr">
                <li>
                  {t.gcfShort} = {fText(pm.g)} = {g.toLocaleString()}
                </li>
                <li>
                  {t.lcmShort} = {fText(pm.l)} = {lStr.length > 60 ? `${lStr.slice(0, 60)}...` : lStr}
                </li>
              </ul>
              <p className="text-xs text-text-tertiary">{t.primeRule}</p>
            </Panel>
          )}
          {small && (
            <Panel className="space-y-2">
              <div className="text-sm font-medium text-text-primary">{t.listMethod}</div>
              <ul className="space-y-1 text-[13px] text-text-secondary">
                {ns.map((x, i) => (
                  <li key={i} dir="ltr" className="font-mono [overflow-wrap:anywhere]">
                    {x.toString()}: {divisors(x).map((d) => (g % d === 0n ? `[${d}]` : String(d))).join(", ")}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-text-tertiary">{fmt(t.listRule, { g: g.toString() })}</p>
            </Panel>
          )}
          {ns.length === 2 && (
            <Panel>
              <div className="mb-2 text-sm font-medium text-text-primary">{t.steps}</div>
              <ol className="max-h-72 space-y-1 overflow-auto font-mono text-[13px] text-text-secondary" dir="ltr">
                {steps(ns[0], ns[1]).map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ol>
            </Panel>
          )}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
