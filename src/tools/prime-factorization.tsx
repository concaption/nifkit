"use client";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { CopyButton, DownloadButton, ErrorText, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Headline, Num, Steps } from "./_converters-2/ui";

type F = [bigint, number][];
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const sup = (n: number) => String(n).replace(/\d/g, (d) => SUP[d]);
const MAX_DIGITS = 40;

function Tree({ n, f, label }: { n: bigint; f: F; label: string }) {
  // Split off the smallest prime at each level: a staircase tree.
  const primes = f.flatMap(([p, k]) => Array(k).fill(p) as bigint[]);
  if (primes.length > 40) return null;
  const rows: { comp: bigint; p: bigint }[] = [];
  let cur = n;
  for (const p of primes.slice(0, -1)) {
    rows.push({ comp: cur, p });
    cur /= p;
  }
  const last = cur;
  const step = 54,
    dx = 46;
  const lab = (x: bigint) => {
    const s = x.toString();
    return s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s;
  };
  const W = 120 + rows.length * dx + 140,
    H = 40 + (rows.length + 1) * step;
  return (
    <div className="panel overflow-x-auto p-2" dir="ltr">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="img" aria-label={label}>
        {rows.map((r, i) => {
          const x = 60 + i * dx,
            y = 24 + i * step;
          const isLast = i === rows.length - 1;
          return (
            <g key={i}>
              <line x1={x} y1={y + 10} x2={x - 26} y2={y + step - 12} className="stroke-text-tertiary" />
              <line x1={x} y1={y + 10} x2={x + dx} y2={y + step - 12} className="stroke-text-tertiary" />
              <text x={x} y={y + 4} textAnchor="middle" className="fill-text-primary text-[13px] font-medium">
                {lab(r.comp)}
              </text>
              <circle cx={x - 26} cy={y + step} r={15} className="fill-brand-primary-light stroke-brand-primary" />
              <text x={x - 26} y={y + step + 4} textAnchor="middle" className="fill-brand-primary text-[12px] font-semibold">
                {lab(r.p)}
              </text>
              {isLast && (
                <>
                  <circle cx={x + dx} cy={y + step} r={Math.max(15, lab(last).length * 4)} className="fill-brand-primary-light stroke-brand-primary" />
                  <text x={x + dx} y={y + step + 4} textAnchor="middle" className="fill-brand-primary text-[12px] font-semibold">
                    {lab(last)}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function PrimeFactorization({ t, c }: ToolProps) {
  const [raw, setRaw] = useState("360");
  const [res, setRes] = useState<{ n: bigint; f: F } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);

  useEffect(() => {
    const s = raw.trim().replace(/[\s,_']/g, "");
    setErr(null);
    worker.current?.terminate();
    setBusy(false);
    if (!s) {
      setRes(null);
      return;
    }
    if (!/^\d+$/.test(s)) {
      setErr(t.badInt);
      setRes(null);
      return;
    }
    if (s.length > MAX_DIGITS) {
      setErr(fmt(t.tooLong, { n: MAX_DIGITS }));
      setRes(null);
      return;
    }
    const n = BigInt(s);
    if (n < 2n) {
      setErr(t.atLeast2);
      setRes(null);
      return;
    }
    const id = setTimeout(() => {
      worker.current?.terminate();
      const w = new Worker(new URL("./_math-2/factor.worker.ts", import.meta.url));
      worker.current = w;
      setBusy(true);
      w.onmessage = (e: MessageEvent<{ ok: boolean; factors?: [string, number][]; error?: string }>) => {
        setBusy(false);
        if (e.data.ok) setRes({ n, f: e.data.factors!.map(([p, k]) => [BigInt(p), k]) });
        else setErr(e.data.error === "timeout" ? t.timeout : t.failed);
        w.terminate();
      };
    }, 150);
    return () => clearTimeout(id);
  }, [raw, t]);
  useEffect(() => () => worker.current?.terminate(), []);

  const f = res?.f ?? [];
  const isP = f.length === 1 && f[0][1] === 1;
  const expo = f.map(([p, k]) => (k > 1 ? `${p}${sup(k)}` : `${p}`)).join(" × ");
  const caret = f.map(([p, k]) => (k > 1 ? `${p}^${k}` : `${p}`)).join(" * ");
  const flat = f.flatMap(([p, k]) => Array(k).fill(p.toString())).join(" × ");
  const nDiv = f.reduce((s, [, k]) => s * BigInt(k + 1), 1n);
  const sigma = f.reduce((s, [p, k]) => s * ((p ** BigInt(k + 1) - 1n) / (p - 1n)), 1n);
  const phi = f.reduce((s, [p, k]) => s * (p - 1n) * p ** BigInt(k - 1), 1n);
  let divisors: bigint[] = [];
  if (res && nDiv <= 5000n) {
    divisors = [1n];
    for (const [p, k] of f) {
      const next: bigint[] = [];
      for (const d of divisors) {
        let m = 1n;
        for (let i = 0; i <= k; i++) {
          next.push(d * m);
          m *= p;
        }
      }
      divisors = next;
    }
    divisors.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }
  const sq = f.every(([, k]) => k === 1);
  const perfect = res ? sigma === 2n * res.n : false;
  // Division steps
  const steps: { math: string }[] = [];
  if (res && f.length) {
    let cur = res.n;
    for (const [p, k] of f)
      for (let i = 0; i < k && steps.length < 30; i++) {
        steps.push({ math: `${cur} ÷ ${p} = ${cur / p}` });
        cur /= p;
      }
  }
  return (
    <div className="space-y-4">
      <div className="panel">
        <Num label={t.number} value={raw} onChange={setRaw} hint={fmt(t.hint, { n: MAX_DIGITS })} />
      </div>
      <ErrorText msg={err} />
      {busy && (
        <p className="inline-flex items-center gap-2 text-sm text-text-secondary" aria-live="polite">
          <Spinner size="sm" />
          {t.working}
        </p>
      )}
      {res && !busy && !err && (
        <>
          <Headline label={isP ? t.isPrime : t.factors} value={`${res.n.toString().length > 20 ? "" : `${res.n} = `}${expo}`} sub={isP ? t.primeSub : flat !== expo ? flat : undefined} copy={caret} c={c} />
          <Stats>
            <Stat label={t.distinct} value={f.length} />
            <Stat label={t.total} value={f.reduce((s, [, k]) => s + k, 0)} hint={t.totalHint} />
            <Stat label={t.divCount} value={nDiv.toString()} />
            <Stat label={t.divSum} value={<span className="break-all">{sigma.toString()}</span>} />
            <Stat label={t.phi} value={<span className="break-all">{phi.toString()}</span>} />
            <Stat label={t.squareFree} value={sq ? t.yes : t.no} />
            <Stat label={t.perfect} value={perfect ? t.yes : t.no} hint={t.perfectHint} />
            <Stat label={t.digits} value={res.n.toString().length} />
          </Stats>
          {!isP && <Tree n={res.n} f={f} label={t.tree} />}
          {divisors.length > 0 ? (
            <div>
              <PaneHeader label={fmt(t.divisors, { n: divisors.length })}>
                <DownloadButton data={divisors.join("\n")} filename={`divisors-${res.n.toString().slice(0, 20)}.txt`} c={c} />
                <CopyButton text={divisors.join(", ")} c={c} />
              </PaneHeader>
              <div className="max-h-56 overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] leading-6 text-text-primary" dir="ltr">
                {divisors.join(", ")}
              </div>
            </div>
          ) : (
            <p className="text-sm text-text-tertiary">{fmt(t.tooManyDivisors, { n: nDiv.toString() })}</p>
          )}
          {steps.length > 0 && !isP && <Steps title={t.steps} steps={steps} />}
        </>
      )}
    </div>
  );
}
