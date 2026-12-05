"use client";
import { useMemo, useState } from "react";
import { CopyButton, DownloadButton, ErrorText, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Headline, Num } from "./_converters-2/ui";
import { isqrt } from "./_math-2/factor";

const MAX_N = 100000;
const PHI = (1 + Math.sqrt(5)) / 2;

/** [F(n), F(n+1)] by fast doubling. */
function fibPair(n: number): [bigint, bigint] {
  if (n === 0) return [0n, 1n];
  const [a, b] = fibPair(Math.floor(n / 2));
  const c = a * (2n * b - a);
  const d = a * a + b * b;
  return n % 2 === 0 ? [c, d] : [d, c + d];
}
function fib(n: number): bigint {
  if (n >= 0) return fibPair(n)[0];
  const f = fibPair(-n)[0];
  return -n % 2 === 0 ? -f : f; // F(-n) = (-1)^(n+1) F(n)
}
const isSquare = (x: bigint) => x >= 0n && isqrt(x) ** 2n === x;
const group = (s: string) => (s.length <= 30 ? s.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : s);

export default function FibonacciCalculator({ t, c }: ToolProps) {
  const [n, setN] = useState("50");
  const [start, setStart] = useState("0");
  const [count, setCount] = useState("30");
  const [check, setCheck] = useState("144");
  const N = Number(n.trim());
  const nOk = n.trim() !== "" && Number.isInteger(N) && Math.abs(N) <= MAX_N;
  const F = useMemo(() => (nOk ? fib(N) : null), [N, nOk]);
  const s = F?.toString() ?? "";
  const digits = s.replace("-", "").length;

  const S = Number(start),
    C = Number(count);
  const listOk = Number.isInteger(S) && S >= 0 && S <= MAX_N && Number.isInteger(C) && C >= 1 && C <= 2000;
  const list = useMemo(() => {
    if (!listOk) return [];
    const out: bigint[] = [];
    let [a, b] = fibPair(S);
    for (let i = 0; i < C; i++) {
      out.push(a);
      [a, b] = [b, a + b];
    }
    return out;
  }, [S, C, listOk]);
  const listText = list.map((x, i) => `${S + i}\t${x}`).join("\n");

  const conv = useMemo(() => {
    const rows: { n: number; ratio: number; err: number }[] = [];
    let [a, b] = [1, 1];
    for (let i = 1; i <= 30; i++) {
      rows.push({ n: i, ratio: b / a, err: Math.abs(b / a - PHI) });
      [a, b] = [b, a + b];
    }
    return rows;
  }, []);

  const cs = check.trim().replace(/[\s,_]/g, "");
  const cOk = /^\d+$/.test(cs) && cs.length <= 5000;
  let isFib = false,
    idx: number | null = null;
  if (cOk) {
    const x = BigInt(cs);
    isFib = isSquare(5n * x * x + 4n) || isSquare(5n * x * x - 4n);
    if (isFib) {
      if (x === 0n) idx = 0;
      else if (x === 1n) idx = 1;
      else {
        // n ≈ log_φ(x·√5)
        const est = Math.round((Math.log10(Number(cs.slice(0, 15))) + (cs.length - Math.min(cs.length, 15)) + Math.log10(Math.sqrt(5))) / Math.log10(PHI));
        for (let k = Math.max(0, est - 2); k <= est + 2; k++) if (fib(k) === x) idx = k;
      }
    }
  }

  // Convergence chart: log10 error per n.
  const W = 560,
    H = 160;
  const lo = Math.log10(conv[conv.length - 1].err || 1e-16),
    hi = Math.log10(conv[0].err);
  const pts = conv.map((r, i) => [(i / (conv.length - 1)) * W, ((hi - Math.log10(r.err || 1e-16)) / (hi - lo)) * (H - 10) + 5]);

  return (
    <div className="space-y-4">
      <div className="panel">
        <Num label={t.n} value={n} onChange={setN} hint={fmt(t.nHint, { max: MAX_N.toLocaleString() })} />
      </div>
      <ErrorText msg={n.trim() && !nOk ? fmt(t.badN, { max: MAX_N.toLocaleString() }) : null} />
      {F != null && (
        <>
          {digits <= 60 ? (
            <Headline label={`F(${N})`} value={group(s)} copy={s} c={c} />
          ) : (
            <div className="space-y-2">
              <PaneHeader label={`F(${N})`}>
                <DownloadButton data={s} filename={`fibonacci-${N}.txt`} c={c} />
                <CopyButton text={s} c={c} />
              </PaneHeader>
              <div className="max-h-56 overflow-auto break-all rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] leading-5 text-text-primary" dir="ltr">
                {s}
              </div>
            </div>
          )}
          <Stats>
            <Stat label={t.digits} value={digits.toLocaleString()} />
            <Stat label={t.scientific} value={<span dir="ltr">{digits > 1 ? `${s.replace("-", "")[0]}.${s.replace("-", "").slice(1, 6)}e${digits - 1}` : s}</span>} />
            <Stat label={t.parity} value={F % 2n === 0n ? t.even : t.odd} />
            <Stat label={t.binet} value={Math.abs(N) <= 70 ? <span dir="ltr">{`φ^${N}/√5 ≈ ${(PHI ** N / Math.sqrt(5)).toExponential(4)}`}</span> : "-"} hint={t.binetHint} />
          </Stats>
        </>
      )}

      <div className="panel space-y-4">
        <h2 className="text-sm font-medium text-text-primary">{t.sequence}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Num label={t.start} value={start} onChange={setStart} />
          <Num label={t.count} value={count} onChange={setCount} hint={t.countHint} />
        </div>
        <ErrorText msg={!listOk ? t.badList : null} />
        {list.length > 0 && (
          <div>
            <PaneHeader label={fmt(t.terms, { n: list.length })}>
              <DownloadButton data={"n\tF(n)\n" + listText} filename="fibonacci.tsv" type="text/tab-separated-values" c={c} />
              <CopyButton text={list.join(", ")} c={c} />
            </PaneHeader>
            <div className="max-h-72 overflow-auto rounded-xl border border-border">
              <table className="w-full text-sm tabular-nums" dir="ltr">
                <thead className="sticky top-0 bg-surface-section text-text-secondary">
                  <tr>
                    <th className="px-3 py-1.5 text-start font-medium">n</th>
                    <th className="px-3 py-1.5 text-start font-medium">F(n)</th>
                  </tr>
                </thead>
                <tbody>
                  {list.slice(0, 500).map((x, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="px-3 py-1 text-text-secondary">{S + i}</td>
                      <td className="break-all px-3 py-1 font-mono text-text-primary">{x.toString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {list.length > 500 && <p className="mt-1 text-xs text-text-tertiary">{t.tableCut}</p>}
          </div>
        )}
      </div>

      <div className="panel space-y-3">
        <h2 className="text-sm font-medium text-text-primary">{t.golden}</h2>
        <p className="text-sm text-text-secondary">{fmt(t.goldenText, { phi: PHI.toFixed(15) })}</p>
        <div dir="ltr">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-40 w-full" preserveAspectRatio="none" role="img" aria-label={t.goldenChart}>
            <polyline points={pts.map((p) => p.join(",")).join(" ")} className="fill-none stroke-brand-primary" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            {pts.map((p, i) => (
              <circle key={i} cx={p[0]} cy={p[1]} r={2.5} className="fill-brand-primary">
                <title>{`n = ${conv[i].n}: ${conv[i].ratio.toFixed(12)}`}</title>
              </circle>
            ))}
          </svg>
          <div className="flex justify-between text-[11px] text-text-tertiary">
            <span>n = 1</span>
            <span>{t.logError}</span>
            <span>n = 30</span>
          </div>
        </div>
        <div className="max-h-56 overflow-auto rounded-xl border border-border">
          <table className="w-full text-sm tabular-nums" dir="ltr">
            <thead className="sticky top-0 bg-surface-section text-text-secondary">
              <tr>
                <th className="px-3 py-1.5 text-start font-medium">n</th>
                <th className="px-3 py-1.5 text-start font-medium">F(n+1) / F(n)</th>
                <th className="px-3 py-1.5 text-end font-medium">|ratio − φ|</th>
              </tr>
            </thead>
            <tbody>
              {conv.map((r) => (
                <tr key={r.n} className="border-t border-border">
                  <td className="px-3 py-1 text-text-secondary">{r.n}</td>
                  <td className="px-3 py-1 font-mono text-text-primary">{r.ratio.toFixed(15)}</td>
                  <td className="px-3 py-1 text-end font-mono text-text-primary">{r.err ? r.err.toExponential(3) : "0"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel space-y-3">
        <h2 className="text-sm font-medium text-text-primary">{t.isFibTitle}</h2>
        <Num label={t.checkNumber} value={check} onChange={setCheck} />
        {check.trim() && !cOk ? (
          <ErrorText msg={t.badCheck} />
        ) : cOk ? (
          <p className="text-sm text-text-primary" aria-live="polite">
            {isFib ? (idx != null ? fmt(t.yesFib, { n: idx }) : t.yesFibNoIdx) : t.noFib}
          </p>
        ) : null}
        <p className="text-xs text-text-tertiary">{t.isFibHint}</p>
      </div>
    </div>
  );
}
