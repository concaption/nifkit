"use client";
import { useState } from "react";
import { Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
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
