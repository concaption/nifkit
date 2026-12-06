"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Controls, ErrorText, Field, Output, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseBig } from "./_utilities/int";
import { factorize, isDeterministic, isPrime, nextPrime, prevPrime } from "./_utilities/prime";
import { Num, Wide } from "./_utilities/ui";

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (n: number) => (n === 1 ? "" : String(n).replace(/\d/g, (d) => SUP[+d]));

function primesBetween(a: number, b: number) {
  const out: number[] = [];
  const lo = Math.max(2, a);
  if (b < lo) return out;
  const root = Math.floor(Math.sqrt(b));
  const base = new Uint8Array(root + 1);
  const small: number[] = [];
  for (let i = 2; i <= root; i++)
    if (!base[i]) {
      small.push(i);
      for (let j = i * i; j <= root; j += i) base[j] = 1;
    }
  const seg = new Uint8Array(b - lo + 1);
  for (const p of small) for (let j = Math.max(p * p, Math.ceil(lo / p) * p); j <= b; j += p) seg[j - lo] = 1;
  for (let i = 0; i < seg.length; i++) if (!seg[i]) out.push(lo + i);
  return out;
}

export default function PrimeChecker({ t, c }: ToolProps) {
  const [v, setV] = useState("1000000007");
  const [from, setFrom] = useState("1");
  const [to, setTo] = useState("100");
  const [list, setList] = useState<number[] | null>(() => primesBetween(1, 100));
  const [rangeErr, setRangeErr] = useState("");
  const n = parseBig(v);
  const tooBig = n !== null && n.toString().replace("-", "").length > 60;

  const r = useMemo(() => {
    if (n === null || tooBig || n < 0n) return null;
    const prime = isPrime(n);
    const fac = prime || n < 2n ? { f: n >= 2n ? ([[n, 1]] as [bigint, number][]) : [], rest: null } : factorize(n, 500);
    const divisors = fac.rest ? null : fac.f.reduce((s, [, e]) => s * BigInt(e + 1), 1n);
    return { prime, fac, divisors, next: nextPrime(n), prev: prevPrime(n) };
  }, [n, tooBig]);

  const listPrimes = () => {
    setRangeErr("");
    const a = Number(parseBig(from)),
      b = Number(parseBig(to));
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a > b) return setRangeErr(t.rangeInvalid);
    if (b - a > 1_000_000 || b > 1e12) return setRangeErr(t.rangeTooBig);
    setList(primesBetween(a, b));
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Num label={t.number} value={v} onChange={setV} className="w-full max-w-md" hint={t.numberHint} />
      </Controls>
      <ErrorText msg={v.trim() && n === null ? t.notInteger : tooBig ? t.tooBig : n !== null && n < 0n ? t.negative : null} />
      {r && n !== null && (
        <>
          <Panel className={r.prime ? "border-semantic-success/40" : undefined}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="break-all text-[24px] font-semibold tabular-nums text-text-primary sm:text-[28px]" dir="ltr">
                {n.toLocaleString()}
              </span>
              <Badge variant={r.prime ? "success" : "default"}>{r.prime ? (isDeterministic(n) ? t.prime : t.probablePrime) : n < 2n ? t.neither : t.composite}</Badge>
            </div>
            {r.fac.f.length > 0 && !r.prime && (
              <div className="mt-2 break-all text-lg tabular-nums text-text-secondary" dir="ltr">
                = {r.fac.f.map(([p, e]) => `${p.toLocaleString()}${sup(e)}`).join(" × ")}
                {r.fac.rest ? ` × ${r.fac.rest.toLocaleString()}` : ""}
              </div>
            )}
            {r.fac.rest && <p className="mt-1 text-xs text-semantic-warning">{t.partial}</p>}
            {r.prime && !isDeterministic(n) && <p className="mt-1 text-xs text-text-tertiary">{t.probableHint}</p>}
          </Panel>
          <Stats>
            <Wide>
              <Stat label={t.nextPrime} value={<span dir="ltr">{r.next.toLocaleString()}</span>} />
            </Wide>
            <Wide>
              <Stat label={t.prevPrime} value={<span dir="ltr">{r.prev?.toLocaleString() ?? "-"}</span>} />
            </Wide>
            <Stat label={t.divisors} value={r.divisors?.toLocaleString() ?? "?"} />
            <Stat label={t.digits} value={n.toString().length} />
            <Stat label={t.parity} value={n % 2n === 0n ? t.even : t.odd} />
          </Stats>
        </>
      )}
      <Panel className="space-y-3">
        <div className="text-sm font-medium text-text-primary">{t.listTitle}</div>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            listPrimes();
          }}
        >
          <Field label={t.from} htmlFor="prime-from">
            <input id="prime-from" className="field w-32 tabular-nums sm:w-36" dir="ltr" inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={t.to} htmlFor="prime-to">
            <input id="prime-to" className="field w-32 tabular-nums sm:w-36" dir="ltr" inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button type="submit" variant="secondary">
            {t.list}
          </Button>
        </form>
        <ErrorText msg={rangeErr} />
        {list && <Output label={fmt(t.found, { n: list.length.toLocaleString() })} value={list.join(", ")} c={c} filename="primes.txt" rows={5} />}
      </Panel>
    </div>
  );
}
