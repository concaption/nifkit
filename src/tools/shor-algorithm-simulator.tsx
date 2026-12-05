"use client";
import { useMemo, useState } from "react";
import { RefreshCw, Shuffle } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, ErrorText, fmt, Panel, type ToolProps } from "./kit";

const MAX_N = 1023;

function gcd(a: number, b: number) {
  while (b) [a, b] = [b, a % b];
  return a;
}
function modPow(b: number, e: number, m: number) {
  let r = 1;
  b %= m;
  while (e > 0) {
    if (e & 1) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1;
  }
  return r;
}
function isPrime(n: number) {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return true;
}
function perfectPower(n: number): [number, number] | null {
  for (let k = 2; k <= Math.log2(n); k++) {
    const b = Math.round(Math.pow(n, 1 / k));
    for (const c of [b - 1, b, b + 1]) if (c > 1 && Math.pow(c, k) === n) return [c, k];
  }
  return null;
}
function convergents(y: number, Q: number) {
  const out: [number, number][] = [];
  let [x, z] = [y, Q];
  let [h1, h2, k1, k2] = [1, 0, 0, 1];
  while (z) {
    const a = Math.floor(x / z);
    [x, z] = [z, x - a * z];
    const h = a * h1 + h2;
    const k = a * k1 + k2;
    out.push([h, k]);
    [h2, h1, k2, k1] = [h1, h, k1, k];
  }
  return out;
}

/** Probability of measuring y after the QFT, given period r and Q = 2^q (exact for the collapsed state). */
function probAt(y: number, r: number, Q: number) {
  const M = Math.ceil(Q / r); // approximate count of x with the same f(x)
  const th = (Math.PI * r * y) / Q;
  const s = Math.sin(th);
  if (Math.abs(s) < 1e-12) return M / Q;
  const v = Math.sin(M * th) / s;
  return (v * v) / (Q * M);
}

export default function ShorAlgorithmSimulator({ t }: ToolProps) {
  const [N, setN] = useState<number | null>(15);
  const [a, setA] = useState<number | null>(7);
  const [seed, setSeed] = useState(0);

  const sim = useMemo(() => {
    const n = N ?? 0;
    if (n < 4 || n > MAX_N) return { err: fmt(t.range, { max: MAX_N }) };
    if (n % 2 === 0) return { trivial: fmt(t.even, { p: 2, q: n / 2 }) };
    if (isPrime(n)) return { err: t.prime };
    const pp = perfectPower(n);
    if (pp) return { trivial: fmt(t.power, { b: pp[0], k: pp[1] }) };
    const base = a ?? 2;
    if (base < 2 || base >= n) return { err: fmt(t.badA, { n: n - 1 }) };
    const g = gcd(base, n);
    if (g > 1) return { lucky: fmt(t.lucky, { a: base, g, q: n / g }) };
    const nb = Math.ceil(Math.log2(n));
    const q = Math.ceil(Math.log2(n * n));
    const Q = 2 ** q;
    // classical evaluation of f(x) = a^x mod N just to show the table and find the true period
    const table: number[] = [];
    let r = 0;
    let v = 1;
    for (let x = 0; x < Math.min(Q, 4 * n); x++) {
      table.push(v);
      v = (v * base) % n;
      if (!r && x > 0 && table[x] === 1) r = x;
    }
    if (!r) for (let x = 1; ; x++) if (modPow(base, x, n) === 1) {
      r = x;
      break;
    }
    // measurement of the output register
    const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
    const x0 = Math.floor(rnd() * r);
    const fx0 = modPow(base, x0, n);
    // distribution over y: bin into at most 256 columns, track max per column
    const bins = Math.min(256, Q);
    const per = Q / bins;
    const col = new Float64Array(bins);
    const cdf: number[] = [];
    const ys: number[] = [];
    let total = 0;
    // exact peaks dominate; evaluate all y when Q is small, otherwise peaks and neighbours
    if (Q <= 1 << 16) {
      for (let y = 0; y < Q; y++) {
        const p = probAt(y, r, Q);
        const c = Math.floor(y / per);
        if (p > col[c]) col[c] = p;
        total += p;
        ys.push(y);
        cdf.push(total);
      }
    } else {
      for (let j = 0; j < r; j++) {
        const center = Math.round((j * Q) / r);
        for (let d = -3; d <= 3; d++) {
          const y = (center + d + Q) % Q;
          const p = probAt(y, r, Q);
          const c = Math.floor(y / per);
          if (p > col[c]) col[c] = p;
          total += p;
          ys.push(y);
          cdf.push(total);
        }
      }
    }
    const u = rnd() * total;
    let idx = cdf.findIndex((cv) => cv >= u);
    if (idx < 0) idx = cdf.length - 1;
    const y = ys[idx];
    const conv = convergents(y, Q).filter(([, k]) => k > 0 && k < n);
    let found = 0;
    for (const [, k] of conv) {
      for (let m = 1; m * k < n && m <= 4; m++)
        if (modPow(base, k * m, n) === 1) {
          found = k * m;
          break;
        }
      if (found) break;
    }
    let outcome: { kind: "ok"; p: number; q: number; half: number } | { kind: "odd" } | { kind: "minus1" } | { kind: "noR" } | { kind: "trivial" };
    if (!found) outcome = { kind: "noR" };
    else if (found % 2) outcome = { kind: "odd" };
    else {
      const half = modPow(base, found / 2, n);
      if (half === n - 1) outcome = { kind: "minus1" };
      else {
        const p1 = gcd(half - 1, n);
        const p2 = gcd(half + 1, n);
        const p = p1 > 1 && p1 < n ? p1 : p2;
        outcome = p > 1 && p < n ? { kind: "ok", p, q: n / p, half } : { kind: "trivial" };
      }
    }
    return { n, base, nb, q, Q, r, table, x0, fx0, col, y, conv, found, outcome, peak: Math.max(...col) };
  }, [N, a, seed, t]);

  function randomA() {
    const n = N ?? 15;
    if (n < 4) return;
    let x = 2;
    do x = 2 + Math.floor(Math.random() * (n - 3));
    while (gcd(x, n) !== 1 && Math.random() < 0.9);
    setA(x);
    setSeed((s) => s + 1);
  }

  const s = sim as Exclude<typeof sim, { err: string }> & Record<string, unknown>;
  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-40">
          <NumberField label={t.n} value={N} onChange={(v) => { setN(v); setSeed((x) => x + 1); }} min={4} max={MAX_N} />
        </div>
        <div className="w-40">
          <NumberField label={t.a} value={a} onChange={(v) => { setA(v); setSeed((x) => x + 1); }} min={2} max={MAX_N} />
        </div>
        <Button variant="secondary" className="gap-1.5" onClick={randomA}>
          <Shuffle size={15} aria-hidden="true" />
          {t.randomA}
        </Button>
        <Button variant="secondary" className="gap-1.5" onClick={() => setSeed((x) => x + 1)}>
          <RefreshCw size={15} aria-hidden="true" />
          {t.remeasure}
        </Button>
        <div className="flex flex-wrap gap-1.5">
          {[15, 21, 35, 91, 143, 221, 323, 899].map((x) => (
            <button key={x} type="button" onClick={() => { setN(x); setA(2); setSeed((v) => v + 1); }} className="rounded-lg border border-border px-2 py-1 text-[13px] text-text-secondary hover:border-border-hover hover:text-text-primary">
              {x}
            </button>
          ))}
        </div>
      </Controls>
      {"err" in sim && <ErrorText msg={sim.err as string} />}
      {"trivial" in sim && <Panel className="text-sm text-text-primary">{sim.trivial as string}</Panel>}
      {"lucky" in sim && <Panel className="text-sm text-text-primary">{sim.lucky as string}</Panel>}
      {"r" in sim && sim.r !== undefined && (
        <>
          <Step n={1} title={t.s1}>
            <p>{fmt(t.s1b, { n: s.n as number, a: s.base as number })}</p>
          </Step>
          <Step n={2} title={t.s2}>
            <p>{fmt(t.s2b, { q: s.q as number, Q: (s.Q as number).toLocaleString(), nb: s.nb as number, total: (s.q as number) + (s.nb as number) })}</p>
          </Step>
          <Step n={3} title={t.s3}>
            <p>{fmt(t.s3b, { a: s.base as number, n: s.n as number })}</p>
            <div className="flex flex-wrap gap-1 pt-1" dir="ltr">
              {(s.table as number[]).slice(0, Math.min(48, (s.r as number) * 3)).map((v, x) => (
                <span key={x} className={`rounded-md border px-1.5 py-0.5 font-mono text-[12px] ${v === s.fx0 ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border text-text-secondary"}`}>
                  f({x})={v}
                </span>
              ))}
            </div>
          </Step>
          <Step n={4} title={t.s4}>
            <p>{fmt(t.s4b, { f: s.fx0 as number, x0: s.x0 as number })}</p>
          </Step>
          <Step n={5} title={t.s5}>
            <p>{fmt(t.s5b, { Q: (s.Q as number).toLocaleString() })}</p>
            <Chart col={s.col as Float64Array} peak={s.peak as number} y={s.y as number} Q={s.Q as number} label={t.chartLabel} />
          </Step>
          <Step n={6} title={t.s6}>
            <p>{fmt(t.s6b, { y: s.y as number, Q: (s.Q as number).toLocaleString(), frac: ((s.y as number) / (s.Q as number)).toFixed(6) })}</p>
            <p dir="ltr" className="font-mono text-[13px] text-text-primary">
              {(s.conv as [number, number][]).map(([h, k]) => `${h}/${k}`).join(", ") || "-"}
            </p>
            <p>{s.found ? fmt(t.s6found, { r: s.found as number, a: s.base as number, n: s.n as number }) : t.s6none}</p>
          </Step>
          <Step n={7} title={t.s7}>
            {(() => {
              const o = s.outcome as { kind: string; p?: number; q?: number; half?: number };
              if (o.kind === "ok")
                return (
                  <div className="space-y-2">
                    <p>{fmt(t.s7ok, { a: s.base as number, h: (s.found as number) / 2, n: s.n as number, x: o.half!, x1: o.half! - 1, x2: o.half! + 1 })}</p>
                    <Badge variant="success" className="text-sm">
                      {s.n as number} = {o.p} x {o.q}
                    </Badge>
                  </div>
                );
              return <p className="text-semantic-warning">{t[`s7_${o.kind}`]}</p>;
            })()}
          </Step>
          <p className="text-xs text-text-tertiary">{fmt(t.trueR, { r: s.r as number })}</p>
        </>
      )}
      <Panel className="space-y-2 text-sm text-text-secondary">
        <h2 className="text-base font-semibold text-text-primary">{t.aboutTitle}</h2>
        <p>{t.about1}</p>
        <p>{t.about2}</p>
        <p className="text-xs">P. W. Shor, Polynomial-time algorithms for prime factorization and discrete logarithms on a quantum computer, SIAM J. Comput. 26 (1997).</p>
      </Panel>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="panel space-y-2 text-sm text-text-secondary">
      <h2 className="flex items-center gap-2 text-base font-semibold text-text-primary">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-primary-light text-xs text-brand-primary">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Chart({ col, peak, y, Q, label }: { col: Float64Array; peak: number; y: number; Q: number; label: string }) {
  const W = 512;
  const H = 120;
  const bw = W / col.length;
  const yc = Math.floor(y / (Q / col.length));
  return (
    <svg viewBox={`0 0 ${W} ${H + 4}`} className="h-36 w-full" role="img" aria-label={label} preserveAspectRatio="none">
      {Array.from(col, (v, i) => {
        const h = peak ? (v / peak) * H : 0;
        return <rect key={i} x={i * bw} y={H - h} width={Math.max(bw - 0.5, 0.5)} height={h} className={i === yc ? "fill-semantic-success" : "fill-brand-primary"} opacity={i === yc ? 1 : 0.75} />;
      })}
      <line x1={0} x2={W} y1={H + 0.5} y2={H + 0.5} className="stroke-border" />
    </svg>
  );
}
