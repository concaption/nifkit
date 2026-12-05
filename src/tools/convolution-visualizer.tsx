"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Pause, Play } from "@/components/icons";
import { Controls, CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Pt } from "./eng-plot";
import { num } from "./_eng-control-signals/complex";
import { compileReal } from "./_eng-control-signals/parse";
import { Stems, errMsg } from "./_eng-control-signals/ui";

const PRESETS: { k: string; v: string }[] = [
  { k: "rect", v: "rect(t - 0.5)" },
  { k: "exp", v: "exp(-t)u(t)" },
  { k: "tri", v: "tri(t - 1)" },
  { k: "step", v: "u(t)" },
  { k: "ramp", v: "t(u(t) - u(t - 1))" },
  { k: "sinPulse", v: "sin(pi t)(u(t) - u(t - 1))" },
  { k: "gauss", v: "exp(-4t^2)" },
  { k: "dsin", v: "exp(-t)sin(6t)u(t)" },
];

function parseSeq(s: string): number[] | null {
  const parts = s.trim().split(/[\s,;]+/).filter(Boolean);
  if (!parts.length) return null;
  const v = parts.map(Number);
  return v.every(Number.isFinite) ? v : null;
}

function usePlayer(active: boolean, onFrame: (dt: number) => void) {
  const cb = useRef(onFrame);
  useEffect(() => {
    cb.current = onFrame;
  });
  useEffect(() => {
    if (!active) return;
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      cb.current((now - last) / 1000);
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

function Continuous({ t, c }: { t: Record<string, string>; c: Record<string, string> }) {
  const [xs, setXs] = useState("rect(t - 0.5)");
  const [hs, setHs] = useState("exp(-t)u(t)");
  const [a, setA] = useState<number | null>(-2);
  const [b, setB] = useState<number | null>(6);
  const [t0, setT0] = useState(1);
  const [playing, setPlaying] = useState(false);
  const lo = a ?? -2, hi = b !== null && b > lo ? b : lo + 1;

  const [fx, ex] = useMemo(() => { try { return [compileReal(xs, ["t"]), null] as const; } catch (e) { return [null, errMsg(e, t)] as const; } }, [xs, t]);
  const [fh, eh] = useMemo(() => { try { return [compileReal(hs, ["t"]), null] as const; } catch (e) { return [null, errMsg(e, t)] as const; } }, [hs, t]);

  const N = 600;
  const grid = useMemo(() => Array.from({ length: N + 1 }, (_, i) => lo + ((hi - lo) * i) / N), [lo, hi]);
  const dt = (hi - lo) / N;
  const xv = useMemo(() => (fx ? grid.map((x) => fx([x])) : null), [fx, grid]);
  const y = useMemo(() => {
    if (!xv || !fh) return null;
    return grid.map((tt) => {
      let s = 0;
      for (let k = 0; k <= N; k++) {
        const w = k === 0 || k === N ? 0.5 : 1;
        const v = xv[k] * fh([tt - grid[k]]);
        if (Number.isFinite(v)) s += w * v;
      }
      return s * dt;
    });
  }, [xv, fh, grid, dt]);

  const tRef = useRef(t0);
  useEffect(() => {
    tRef.current = t0;
  }, [t0]);
  usePlayer(playing, (d) => {
    const nv = tRef.current + (d * (hi - lo)) / 6;
    tRef.current = Math.min(nv, hi);
    setT0(tRef.current);
    if (nv >= hi) setPlaying(false);
  });

  const tc = Math.min(hi, Math.max(lo, t0));
  const hFlip: Pt[] = fh ? grid.map((tau) => [tau, fh([tc - tau])]) : [];
  const prod: Pt[] = xv && fh ? grid.map((tau, k) => [tau, xv[k] * fh([tc - tau])]) : [];
  const yNow = y ? y[Math.round(((tc - lo) / (hi - lo)) * N)] : NaN;
  const traced: Pt[] = y ? grid.map((tt, i) => [tt, tt <= tc ? y[i] : NaN]) : [];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {[
          { lbl: "x(t)", v: xs, set: setXs, err: ex },
          { lbl: "h(t)", v: hs, set: setHs, err: eh },
        ].map((s) => (
          <Panel key={s.lbl} className="space-y-3">
            <Input label={s.lbl} value={s.v} onChange={(e) => s.set(e.target.value)} dir="ltr" spellCheck={false} className="font-mono" error={s.err ?? undefined} />
            <Select label={t.preset} size="md" placeholder={t.pickPreset} value="" onChange={(k) => s.set(PRESETS.find((p) => p.k === k)?.v ?? s.v)} options={PRESETS.map((p) => ({ value: p.k, label: t["pr_" + p.k] }))} />
          </Panel>
        ))}
      </div>
      <Controls>
        <div className="w-32">
          <NumberField label={t.from} value={a} onChange={setA} step={1} />
        </div>
        <div className="w-32">
          <NumberField label={t.to} value={b} onChange={setB} step={1} />
        </div>
        <div className="min-w-56 flex-1">
          <Slider label={t.shift} min={lo} max={hi} step={(hi - lo) / 600} value={tc} onChange={(v) => { setPlaying(false); setT0(v); }} formatValue={(v) => num(v, 3)} thumbLabel={t.shift} />
        </div>
        <Button variant="secondary" onClick={() => { if (!playing && tc >= hi) setT0(lo); setPlaying((p) => !p); }}>
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {playing ? t.pause : t.play}
        </Button>
      </Controls>
      <p className="text-xs text-text-tertiary">{t.contHint}</p>
      {y && xv && (
        <>
          <Stats>
            <Stat label={fmt(t.yAt, { t: num(tc, 3) })} value={<span dir="ltr">{num(yNow)}</span>} hint={t.areaHint} live />
            <Stat label={t.yPeak} value={<span dir="ltr">{num(Math.max(...y.map(Math.abs)))}</span>} />
          </Stats>
          <Panel className="space-y-2">
            <h2 className="text-sm font-medium text-text-primary" dir="ltr">x(τ), h({num(tc, 3)} - τ)</h2>
            <Plot
              height={260}
              xLabel="τ"
              series={[
                { points: prod, area: true, color: "#22c55e", width: 1, label: t.product },
                { points: grid.map((x, i) => [x, xv[i]] as Pt), label: "x(τ)" },
                { points: hFlip, label: "h(t - τ)", color: "#0ea5e9" },
              ]}
              vLines={[{ value: tc, label: "t" }]}
              exportName="convolution-overlap"
            />
          </Panel>
          <Panel className="space-y-2">
            <h2 className="text-sm font-medium text-text-primary">y(t) = (x * h)(t)</h2>
            <Plot
              height={240}
              xLabel="t"
              series={[
                { points: grid.map((x, i) => [x, y[i]] as Pt), color: "#94a3b8", dashed: true, width: 1, label: t.full },
                { points: traced, color: "#a855f7", label: "y(t)" },
              ]}
              markers={[{ x: tc, y: yNow, color: "#a855f7" }]}
              exportName="convolution-output"
            />
            <CopyButton text={["t,y", ...grid.map((x, i) => `${x},${y[i]}`)].join("\n")} c={c} />
          </Panel>
        </>
      )}
    </div>
  );
}

function Discrete({ t, c }: { t: Record<string, string>; c: Record<string, string> }) {
  const [xs, setXs] = useState("1 2 3");
  const [hs, setHs] = useState("1 1 0.5");
  const [x0, setX0] = useState<number | null>(0);
  const [h0, setH0] = useState<number | null>(0);
  const [n, setN] = useState(0);
  const [playing, setPlaying] = useState(false);
  const acc = useRef(0);
  const x = parseSeq(xs), h = parseSeq(hs);
  const nx = Math.round(x0 ?? 0), nh = Math.round(h0 ?? 0);
  const y = useMemo(() => {
    if (!x || !h) return null;
    const out = new Array(x.length + h.length - 1).fill(0);
    for (let i = 0; i < x.length; i++) for (let j = 0; j < h.length; j++) out[i + j] += x[i] * h[j];
    return out;
  }, [x, h]);
  const ny = nx + nh;
  const nMin = ny - 2, nMax = y ? ny + y.length + 1 : ny;
  const nc = Math.min(nMax, Math.max(nMin, n));

  const nRef = useRef(nc);
  useEffect(() => {
    nRef.current = nc;
  }, [nc]);
  usePlayer(playing, (d) => {
    acc.current += d;
    if (acc.current < 0.8) return;
    acc.current = 0;
    if (nRef.current >= nMax) {
      setPlaying(false);
      return;
    }
    nRef.current = Math.max(nRef.current, nMin) + 1;
    setN(nRef.current);
  });

  if (!x || !h || !y) {
    return (
      <div className="space-y-4">
        <SeqInputs t={t} xs={xs} setXs={setXs} hs={hs} setHs={setHs} x0={x0} setX0={setX0} h0={h0} setH0={setH0} />
        <ErrorText msg={t.seqError} />
      </div>
    );
  }
  const kMin = Math.min(nx, nc - (nh + h.length - 1)) - 1, kMax = Math.max(nx + x.length - 1, nc - nh) + 1;
  const ks = Array.from({ length: kMax - kMin + 1 }, (_, i) => kMin + i);
  const xAt = (k: number) => (k >= nx && k < nx + x.length ? x[k - nx] : 0);
  const hAt = (k: number) => (k >= nh && k < nh + h.length ? h[k - nh] : 0);
  const xPts: Pt[] = ks.map((k) => [k, xAt(k)]);
  const hPts: Pt[] = ks.map((k) => [k + 0.12, hAt(nc - k)]);
  const terms = ks.filter((k) => xAt(k) !== 0 && hAt(nc - k) !== 0);
  const yAt = (m: number) => (m >= ny && m < ny + y.length ? y[m - ny] : 0);
  const yPts: Pt[] = Array.from({ length: nMax - nMin + 1 }, (_, i) => [nMin + i, yAt(nMin + i)]);
  const sumText = terms.length ? terms.map((k) => `(${num(xAt(k))})(${num(hAt(nc - k))})`).join(" + ") : "0";

  return (
    <div className="space-y-4">
      <SeqInputs t={t} xs={xs} setXs={setXs} hs={hs} setHs={setHs} x0={x0} setX0={setX0} h0={h0} setH0={setH0} />
      <Controls>
        <div className="min-w-56 flex-1">
          <Slider label={t.nShift} min={nMin} max={nMax} step={1} value={nc} onChange={(v) => { setPlaying(false); setN(Math.round(v)); }} thumbLabel={t.nShift} />
        </div>
        <Button variant="secondary" onClick={() => { if (!playing && nc >= nMax) setN(nMin); setPlaying((p) => !p); }}>
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {playing ? t.pause : t.play}
        </Button>
      </Controls>
      <Panel className="space-y-2">
        <p className="font-mono text-sm text-text-primary [overflow-wrap:anywhere]" dir="ltr" aria-live="polite">
          y[{nc}] = Σ x[k]·h[{nc} - k] = {sumText} = <strong>{num(yAt(nc))}</strong>
        </p>
      </Panel>
      <Panel className="space-y-2">
        <h2 className="text-sm font-medium text-text-primary" dir="ltr">x[k], h[{nc} - k]</h2>
        <Plot
          height={240}
          xLabel="k"
          series={[{ points: xPts, dots: true, label: "x[k]" }, { points: hPts, dots: true, color: "#0ea5e9", label: "h[n - k]" }]}
          overlay={(s) => (
            <>
              <Stems s={s} pts={xPts} />
              <Stems s={s} pts={hPts} color="#0ea5e9" />
            </>
          )}
          xTickFormat={(v) => (Number.isInteger(v) ? String(v) : "")}
          exportName="discrete-overlap"
        />
      </Panel>
      <Panel className="space-y-2">
        <h2 className="text-sm font-medium text-text-primary">y[n]</h2>
        <Plot
          height={220}
          xLabel="n"
          series={[{ points: yPts, dots: true, color: "#a855f7" }]}
          markers={[{ x: nc, y: yAt(nc), color: "#ef4444", label: num(yAt(nc)) }]}
          overlay={(s) => <Stems s={s} pts={yPts} color="#a855f7" />}
          xTickFormat={(v) => (Number.isInteger(v) ? String(v) : "")}
          exportName="discrete-output"
        />
        <p className="font-mono text-sm text-text-primary [overflow-wrap:anywhere]" dir="ltr">
          y = [{y.map((v) => num(v)).join(", ")}], {fmt(t.startsAt, { n: ny })}
        </p>
        <CopyButton text={y.map((v) => num(v, 10)).join(" ")} c={c} />
      </Panel>
    </div>
  );
}

function SeqInputs(p: { t: Record<string, string>; xs: string; setXs: (s: string) => void; hs: string; setHs: (s: string) => void; x0: number | null; setX0: (v: number | null) => void; h0: number | null; setH0: (v: number | null) => void }) {
  const { t } = p;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel className="grid grid-cols-[1fr_7.5rem] items-end gap-3">
        <Input label="x[n]" value={p.xs} onChange={(e) => p.setXs(e.target.value)} dir="ltr" spellCheck={false} className="font-mono" />
        <NumberField label={t.startIndex} value={p.x0} onChange={p.setX0} step={1} />
      </Panel>
      <Panel className="grid grid-cols-[1fr_7.5rem] items-end gap-3">
        <Input label="h[n]" value={p.hs} onChange={(e) => p.setHs(e.target.value)} dir="ltr" spellCheck={false} className="font-mono" />
        <NumberField label={t.startIndex} value={p.h0} onChange={p.setH0} step={1} />
      </Panel>
    </div>
  );
}

export default function ConvolutionVisualizer({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"cont" | "disc">("cont");
  return (
    <div className="space-y-4">
      <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "cont", label: t.continuous }, { value: "disc", label: t.discrete }]} />
      {mode === "cont" ? <Continuous t={t} c={c} /> : <Discrete t={t} c={c} />}
    </div>
  );
}
