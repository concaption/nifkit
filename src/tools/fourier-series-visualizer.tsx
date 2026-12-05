"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Pause, Play } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Pt, type Series } from "./eng-plot";
import { num } from "./_eng-control-signals/complex";
import { fft } from "./_eng-control-signals/fft";
import { compileReal } from "./_eng-control-signals/parse";
import { DataTable, Stems, errMsg } from "./_eng-control-signals/ui";

type Wave = "square" | "triangle" | "sawtooth" | "pulse" | "halfwave" | "fullwave" | "custom";
const WAVES: Wave[] = ["square", "triangle", "sawtooth", "pulse", "halfwave", "fullwave", "custom"];
const FORMULA: Partial<Record<Wave, string>> = {
  square: "f(t) = (4A/π) Σ sin(nω₀t)/n,  n = 1, 3, 5, ...",
  triangle: "f(t) = (8A/π²) Σ cos(nω₀t)/n²,  n = 1, 3, 5, ...",
  sawtooth: "f(t) = -(2A/π) Σ sin(nω₀t)/n,  n = 1, 2, 3, ...",
  pulse: "f(t) = Ad + (2A/π) Σ sin(nπd)·cos(nω₀t)/n",
  halfwave: "f(t) = A/π + (A/2)sin(ω₀t) - (2A/π) Σ cos(nω₀t)/(n²-1),  n = 2, 4, 6, ...",
  fullwave: "f(t) = 2A/π - (4A/π) Σ cos(nω₀t)/(4n²-1),  n = 1, 2, 3, ...",
};

/** Coefficients a0, a[n], b[n] for n = 1..N (index 0 unused). f(t) ≈ a0 + Σ a_n cos(nω₀t) + b_n sin(nω₀t). */
function coefficients(w: Wave, A: number, d: number, N: number, f: (t: number) => number, T: number) {
  const a = new Array(N + 1).fill(0), b = new Array(N + 1).fill(0);
  let a0 = 0;
  const pi = Math.PI;
  if (w === "custom") {
    const M = 8192;
    const x = new Float64Array(M);
    for (let k = 0; k < M; k++) x[k] = f(((k + 0.5) * T) / M);
    const { re, im } = fft(x);
    a0 = re[0] / M;
    for (let n = 1; n <= N && n < M / 2; n++) {
      // shift for the half-sample offset
      const ph = (pi * n) / M, cr = Math.cos(ph), ci = Math.sin(ph);
      const R = re[n] * cr + im[n] * ci, I = im[n] * cr - re[n] * ci; // X_n · e^(-jπn/M)
      a[n] = (2 * R) / M;
      b[n] = (-2 * I) / M;
    }
    return { a0, a, b };
  }
  for (let n = 1; n <= N; n++) {
    switch (w) {
      case "square": b[n] = n % 2 ? (4 * A) / (n * pi) : 0; break;
      case "triangle": a[n] = n % 2 ? (8 * A) / (pi * pi * n * n) : 0; break;
      case "sawtooth": b[n] = (-2 * A) / (n * pi); break;
      case "pulse": a[n] = (2 * A * Math.sin(n * pi * d)) / (n * pi); break;
      case "halfwave":
        if (n === 1) b[n] = A / 2;
        else if (n % 2 === 0) a[n] = (-2 * A) / (pi * (n * n - 1));
        break;
      case "fullwave": a[n] = (-4 * A) / (pi * (4 * n * n - 1)); break;
    }
  }
  a0 = w === "pulse" ? A * d : w === "halfwave" ? A / pi : w === "fullwave" ? (2 * A) / pi : 0;
  return { a0, a, b };
}

function waveFn(w: Wave, A: number, d: number, T: number, custom: ((x: number[]) => number) | null): (t: number) => number {
  const ph = (t: number) => (((t / T) % 1) + 1) % 1; // phase in [0, 1)
  switch (w) {
    case "square": return (t) => (ph(t) < 0.5 ? A : -A);
    case "triangle": return (t) => {
      const p = ph(t + T / 2) - 0.5; // centred so the peak is at t = 0
      return A * (1 - 4 * Math.abs(p));
    };
    case "sawtooth": return (t) => A * (2 * ph(t) - 1);
    case "pulse": return (t) => {
      const p = ph(t + T / 2) - 0.5;
      return Math.abs(p) < d / 2 ? A : 0;
    };
    case "halfwave": return (t) => (ph(t) < 0.5 ? A * Math.sin(2 * Math.PI * ph(t)) : 0);
    case "fullwave": return (t) => A * Math.abs(Math.sin(Math.PI * ph(t)));
    case "custom": return (t) => (custom ? custom([ph(t) * T]) : NaN);
  }
}

export default function FourierSeriesVisualizer({ t, c }: ToolProps) {
  const [wave, setWave] = useState<Wave>("square");
  const [A, setA] = useState<number | null>(1);
  const [T, setT] = useState<number | null>(1);
  const [duty, setDuty] = useState(0.25);
  const [N, setN] = useState(7);
  const [expr, setExpr] = useState("t^2");
  const [showH, setShowH] = useState(false);
  const [playing, setPlaying] = useState(false);

  const amp = A ?? 1, per = T && T > 0 ? T : 1;
  const [custom, cErr] = useMemo((): [((x: number[]) => number) | null, string | null] => {
    if (wave !== "custom") return [null, null];
    try {
      const f = compileReal(expr, ["t"], { T: per });
      return [f, null];
    } catch (e) {
      return [null, errMsg(e, t)];
    }
  }, [wave, expr, per, t]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setN((n) => Math.min(60, n + 1)), 280);
    return () => clearInterval(id);
  }, [playing]);
  useEffect(() => {
    if (playing && N >= 60) setPlaying(false);
  }, [playing, N]);

  const data = useMemo(() => {
    if (wave === "custom" && !custom) return null;
    const f = waveFn(wave, amp, duty, per, custom);
    const NMAX = Math.max(N, 30);
    const { a0, a, b } = coefficients(wave, amp, duty, NMAX, f, per);
    const w0 = (2 * Math.PI) / per;
    const P = 1200;
    const ts = Array.from({ length: P + 1 }, (_, i) => -per + (2 * per * i) / P);
    const sig: Pt[] = ts.map((x) => [x, f(x)]);
    const sum: Pt[] = ts.map((x) => {
      let y = a0;
      for (let n = 1; n <= N; n++) if (a[n] || b[n]) y += a[n] * Math.cos(n * w0 * x) + b[n] * Math.sin(n * w0 * x);
      return [x, y];
    });
    // Break the signal line at jumps.
    const jumpTol = 0.2 * (Math.max(...sig.map((p) => p[1]).filter(Number.isFinite)) - Math.min(...sig.map((p) => p[1]).filter(Number.isFinite)) || 1);
    const sigBroken: Pt[] = [];
    sig.forEach((p, i) => {
      if (i && Math.abs(p[1] - sig[i - 1][1]) > jumpTol) sigBroken.push([NaN, NaN]);
      sigBroken.push(p);
    });
    const harmonics: Series[] = [];
    if (showH)
      for (let n = 1, k = 0; n <= N && k < 6; n++) {
        if (!a[n] && !b[n]) continue;
        harmonics.push({ points: ts.map((x) => [x, a[n] * Math.cos(n * w0 * x) + b[n] * Math.sin(n * w0 * x)] as Pt), label: k === 0 ? t.harmonicsLabel : undefined, color: "#94a3b8", width: 1 });
        k++;
      }
    // Power (Parseval).
    const M = 4096;
    let ptot = 0;
    let fmax = -Infinity, fmin = Infinity;
    for (let k = 0; k < M; k++) {
      const v = f(((k + 0.5) * per) / M);
      ptot += v * v;
      fmax = Math.max(fmax, v);
      fmin = Math.min(fmin, v);
    }
    ptot /= M;
    let pN = a0 * a0;
    for (let n = 1; n <= N; n++) pN += (a[n] * a[n] + b[n] * b[n]) / 2;
    // Gibbs: peak of the partial sum on a fine grid over one period.
    let smax = -Infinity;
    for (let k = 0; k < 6000; k++) {
      const x = (k * per) / 6000;
      let y = a0;
      for (let n = 1; n <= N; n++) if (a[n] || b[n]) y += a[n] * Math.cos(n * w0 * x) + b[n] * Math.sin(n * w0 * x);
      smax = Math.max(smax, y);
    }
    const jump = fmax - fmin;
    const discont = wave === "square" || wave === "sawtooth" || wave === "pulse" || wave === "custom";
    const spec: Pt[] = Array.from({ length: NMAX + 1 }, (_, n) => [n, n === 0 ? Math.abs(a0) : Math.hypot(a[n], b[n])]);
    return { a0, a, b, sigBroken, sum, harmonics, ptot, pN, smax, fmax, jump, discont, spec, NMAX, w0 };
  }, [wave, amp, duty, per, custom, N, showH, t]);

  const csv = data
    ? ["n,a_n,b_n,amplitude,phase_deg", `0,${data.a0},0,${Math.abs(data.a0)},0`, ...Array.from({ length: data.NMAX }, (_, i) => {
        const n = i + 1, an = data.a[n], bn = data.b[n];
        return `${n},${an},${bn},${Math.hypot(an, bn)},${(Math.atan2(-bn, an) * 180) / Math.PI}`;
      })].join("\n")
    : "";

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.wave} size="md" containerClassName="w-full sm:w-56" value={wave} onChange={(v) => setWave(v as Wave)} options={WAVES.map((w) => ({ value: w, label: t["w_" + w] }))} />
        <div className="w-32">
          <NumberField label={t.amplitude} value={A} onChange={setA} step={0.5} />
        </div>
        <div className="w-36">
          <NumberField label={t.period} value={T} onChange={setT} min={0.001} step={0.5} suffix="s" />
        </div>
        {wave === "pulse" && (
          <div className="min-w-48 flex-1">
            <Slider label={t.duty} min={0.01} max={0.99} step={0.01} value={duty} onChange={setDuty} formatValue={(v) => `${Math.round(v * 100)}%`} thumbLabel={t.duty} />
          </div>
        )}
      </Controls>
      {wave === "custom" && (
        <Panel>
          <Input label={t.customLabel} value={expr} onChange={(e) => setExpr(e.target.value)} dir="ltr" spellCheck={false} className="font-mono" error={cErr ?? undefined} />
          {!cErr && <p className="mt-1 text-xs text-text-tertiary">{t.customHint}</p>}
        </Panel>
      )}
      <Controls>
        <div className="min-w-56 flex-1">
          <Slider label={t.harmonics} min={1} max={200} step={1} value={N} onChange={(v) => setN(Math.round(v))} thumbLabel={t.harmonics} />
        </div>
        <Button variant="secondary" onClick={() => { if (!playing && N >= 60) setN(1); setPlaying((p) => !p); }}>
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {playing ? t.pause : t.play}
        </Button>
        <Check label={t.showHarmonics} v={showH} set={setShowH} />
      </Controls>

      {data && (
        <>
          <Stats>
            <Stat label={t.terms} value={<span dir="ltr">N = {N}</span>} hint={<span dir="ltr">ω₀ = {num(data.w0)} rad/s</span>} />
            <Stat label={t.power} value={<span dir="ltr">{num((100 * data.pN) / (data.ptot || 1))}%</span>} hint={t.powerHint} />
            <Stat label={t.dc} value={<span dir="ltr">{num(data.a0)}</span>} />
            <Stat
              label={t.gibbs}
              value={<span dir="ltr">{data.discont && data.jump > 0 ? `${num(Math.max(0, (100 * (data.smax - data.fmax)) / data.jump), 3)}%` : "-"}</span>}
              hint={data.discont ? t.gibbsHint : t.continuous}
            />
          </Stats>
          {FORMULA[wave] && (
            <Panel>
              <p className="font-mono text-sm text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                {FORMULA[wave]}
              </p>
              <p className="mt-1 text-xs text-text-tertiary" dir="ltr">ω₀ = 2π/T</p>
            </Panel>
          )}
          <Panel className="space-y-2">
            <h2 className="text-sm font-medium text-text-primary">{t.partialSum}</h2>
            <Plot
              height={320}
              xLabel={t.time}
              yLabel="f(t)"
              series={[{ points: data.sigBroken, label: t.signal, color: "#64748b", dashed: true, width: 1.5 }, ...data.harmonics, { points: data.sum, label: fmt(t.sumLabel, { n: N }) }]}
              exportName="fourier-partial-sum"
            />
          </Panel>
          <Panel className="space-y-2">
            <h2 className="text-sm font-medium text-text-primary">{t.spectrum}</h2>
            <Plot
              height={240}
              xLabel={t.harmonicN}
              yLabel={t.amp}
              series={[
                { points: data.spec.filter((p) => p[0] <= N), dots: true, label: t.included },
                { points: data.spec.filter((p) => p[0] > N), dots: true, color: "#94a3b8", label: t.excluded },
              ]}
              overlay={(s) => (
                <>
                  <Stems s={s} pts={data.spec.filter((p) => p[0] <= N)} />
                  <Stems s={s} pts={data.spec.filter((p) => p[0] > N)} color="#94a3b8" />
                </>
              )}
              exportName="fourier-spectrum"
            />
          </Panel>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-text-primary">{t.coefs}</h2>
              <div className="flex gap-2">
                <CopyButton text={csv} c={c} />
                <DownloadButton data={csv} filename="fourier-coefficients.csv" type="text/csv" c={c} />
              </div>
            </div>
            <DataTable
              head={["n", "aₙ", "bₙ", "|cₙ|", "φₙ (°)"]}
              rows={[["0", num(data.a0), "0", num(Math.abs(data.a0)), "-"], ...Array.from({ length: Math.min(15, data.NMAX) }, (_, i) => {
                const n = i + 1, an = data.a[n], bn = data.b[n];
                const m = Math.hypot(an, bn);
                return [String(n), num(an), num(bn), num(m), m > 1e-12 ? num((Math.atan2(-bn, an) * 180) / Math.PI) : "-"];
              })]}
            />
            <p className="text-xs text-text-tertiary">{t.coefNote}</p>
          </Panel>
        </>
      )}
    </div>
  );
}
