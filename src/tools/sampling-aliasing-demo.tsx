"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, CopyButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Pt } from "./eng-plot";
import { num } from "./_eng-control-signals/complex";
import { Stems } from "./_eng-control-signals/ui";

/** Frequency seen after sampling, signed (negative means the phase is mirrored). */
const aliasSigned = (f: number, fs: number) => f - fs * Math.round(f / fs);

export default function SamplingAliasingDemo({ t, c }: ToolProps) {
  const [f, setF] = useState(7);
  const [fs, setFs] = useState(10);
  const [phase, setPhase] = useState(0);
  const [two, setTwo] = useState(false);
  const [f2, setF2] = useState<number | null>(2);
  const [a2, setA2] = useState<number | null>(0.5);
  const [showRec, setShowRec] = useState(true);
  const [showAlias, setShowAlias] = useState(true);

  const fsV = Math.max(0.01, fs);
  const ph = (phase * Math.PI) / 180;
  const comps = useMemo(() => [{ f, a: 1, p: ph }, ...(two && f2 !== null && f2 >= 0 ? [{ f: f2, a: a2 ?? 0.5, p: 0 }] : [])], [f, ph, two, f2, a2]);
  const fa = aliasSigned(f, fsV);
  const aliased = f > fsV / 2;

  const data = useMemo(() => {
    const x = (tt: number) => comps.reduce((s, q) => s + q.a * Math.sin(2 * Math.PI * q.f * tt + q.p), 0);
    const slow = Math.min(...comps.map((q) => Math.max(Math.abs(aliasSigned(q.f, fsV)), 1e-3)), ...comps.map((q) => Math.max(q.f, 1e-3)));
    let T = Math.max(3 / slow, 12 / fsV);
    T = Math.min(T, 200 / fsV, 60);
    const P = 1600;
    const cont: Pt[] = Array.from({ length: P + 1 }, (_, i) => {
      const tt = (T * i) / P;
      return [tt, x(tt)];
    });
    const ts = 1 / fsV;
    const nS = Math.floor(T / ts);
    const samples: Pt[] = Array.from({ length: nS + 1 }, (_, n) => [n * ts, x(n * ts)]);
    // Sinc reconstruction with extra samples on both sides to soften the edges.
    const extra = 60;
    const ext: number[] = [];
    for (let n = -extra; n <= nS + extra; n++) ext.push(x(n * ts));
    const rec: Pt[] = Array.from({ length: 801 }, (_, i) => {
      const tt = (T * i) / 800;
      let s = 0;
      for (let k = 0; k < ext.length; k++) {
        const u = (tt - (k - extra) * ts) / ts;
        s += ext[k] * (u === 0 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u));
      }
      return [tt, s];
    });
    const alias: Pt[] = Array.from({ length: 801 }, (_, i) => {
      const tt = (T * i) / 800;
      return [tt, comps.reduce((s, q) => s + q.a * Math.sin(2 * Math.PI * aliasSigned(q.f, fsV) * tt + q.p), 0)];
    });
    // Spectrum lines up to 3 fs.
    const fMax = Math.max(3 * fsV, Math.max(...comps.map((q) => q.f)) * 1.1);
    const orig: Pt[] = comps.map((q) => [q.f, q.a]);
    const images: Pt[] = [];
    for (const q of comps)
      for (let k = -4; k <= 8; k++)
        for (const sg of [1, -1]) {
          const fi = k * fsV + sg * q.f;
          if (fi >= 0 && fi <= fMax && Math.abs(fi - q.f) > 1e-9) images.push([fi, q.a * 0.6]);
        }
    const base: Pt[] = comps.map((q) => [Math.abs(aliasSigned(q.f, fsV)), q.a]);
    const fold: Pt[] = Array.from({ length: 601 }, (_, i) => {
      const ff = (fMax * i) / 600;
      return [ff, Math.abs(aliasSigned(ff, fsV))];
    });
    return { T, cont, samples, rec, alias, fMax, orig, images, base, fold };
  }, [comps, fsV]);

  const summary = [
    `f = ${num(f)} Hz, fs = ${num(fsV)} Hz`,
    `${t.nyquist}: ${num(fsV / 2)} Hz`,
    `${t.apparent}: ${num(Math.abs(fa))} Hz${aliased ? ` (${t.aliasedShort})` : ""}`,
    `${t.perPeriod}: ${num(fsV / f)}`,
  ].join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-56 flex-1">
          <Slider label={t.signalF} min={0} max={50} step={0.1} value={Math.min(f, 50)} onChange={setF} formatValue={(v) => `${num(v, 3)} Hz`} thumbLabel={t.signalF} />
        </div>
        <div className="w-32">
          <NumberField aria-label={t.signalF} value={f} onChange={(v) => setF(Math.max(0, v ?? 0))} min={0} step={0.5} suffix="Hz" />
        </div>
        <div className="min-w-56 flex-1">
          <Slider label={t.sampleRate} min={0.5} max={100} step={0.1} value={Math.min(fs, 100)} onChange={setFs} formatValue={(v) => `${num(v, 3)} Hz`} thumbLabel={t.sampleRate} />
        </div>
        <div className="w-32">
          <NumberField aria-label={t.sampleRate} value={fs} onChange={(v) => setFs(Math.max(0.01, v ?? 1))} min={0.01} step={0.5} suffix="Hz" />
        </div>
      </Controls>
      <Controls>
        <div className="min-w-48 flex-1">
          <Slider label={t.phase} min={0} max={360} step={1} value={phase} onChange={setPhase} formatValue={(v) => `${Math.round(v)}°`} thumbLabel={t.phase} />
        </div>
        <Check label={t.secondTone} v={two} set={setTwo} />
        {two && (
          <>
            <div className="w-32">
              <NumberField label={t.f2} value={f2} onChange={setF2} min={0} step={0.5} suffix="Hz" />
            </div>
            <div className="w-28">
              <NumberField label={t.a2} value={a2} onChange={setA2} step={0.1} />
            </div>
          </>
        )}
        <Check label={t.showRec} v={showRec} set={setShowRec} />
        <Check label={t.showAlias} v={showAlias} set={setShowAlias} />
      </Controls>

      <Stats>
        <Stat label={t.nyquist} value={<span dir="ltr">{num(fsV / 2)} Hz</span>} hint={t.nyquistHint} />
        <Stat label={t.apparent} value={<span dir="ltr" className={aliased ? "text-semantic-error" : "text-semantic-success"}>{num(Math.abs(fa))} Hz</span>} hint={aliased ? t.aliasedYes : t.aliasedNo} live />
        <Stat label={t.perPeriod} value={<span dir="ltr">{f > 0 ? num(fsV / f) : "∞"}</span>} hint={t.perPeriodHint} />
        <Stat label={t.minFs} value={<span dir="ltr">{num(2 * Math.max(...comps.map((q) => q.f)))} Hz</span>} hint={t.minFsHint} />
      </Stats>

      <Panel className="space-y-2">
        <p className="font-mono text-sm text-text-primary" dir="ltr">
          f_alias = |f - fs·round(f/fs)| = |{num(f)} - {num(fsV)}·{Math.round(f / fsV)}| = {num(Math.abs(fa))} Hz
          {fa < 0 && f > 0 ? `  (${t.mirrored})` : ""}
        </p>
        <Plot
          height={320}
          xLabel={t.time}
          yLabel="x(t)"
          series={[
            { points: data.cont, label: t.original, color: "#94a3b8", width: 1.5 },
            ...(showAlias && aliased ? [{ points: data.alias, label: fmt(t.aliasCurve, { f: num(Math.abs(fa)) }), color: "#ef4444", dashed: true, width: 1.5 }] : []),
            ...(showRec ? [{ points: data.rec, label: t.reconstructed, color: "#a855f7", width: 2 }] : []),
            { points: data.samples, dots: true, label: t.samples },
          ]}
          overlay={(s) => <Stems s={s} pts={data.samples} width={1} />}
          exportName="sampling"
        />
        <p className="text-xs text-text-tertiary">{t.recNote}</p>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-2">
          <h2 className="text-sm font-medium text-text-primary">{t.spectrum}</h2>
          <Plot
            height={240}
            xLabel={t.freq}
            xDomain={[0, data.fMax]}
            yDomain={[0, 1.15 * Math.max(1, ...comps.map((q) => q.a))]}
            series={[
              { points: data.images, dots: true, color: "#94a3b8", label: t.images },
              { points: data.orig, dots: true, color: "#0ea5e9", label: t.original },
              { points: data.base, dots: true, color: "#a855f7", label: t.baseband },
            ]}
            vLines={[{ value: fsV / 2, label: "fs/2", color: "#ef4444" }, { value: fsV, label: "fs" }, { value: 2 * fsV, label: "2fs" }]}
            overlay={(s) => (
              <>
                <rect x={s.x(0)} y={s.inner.top} width={Math.max(0, s.x(fsV / 2) - s.x(0))} height={s.inner.height} fill="#22c55e" opacity={0.07} />
                <Stems s={s} pts={data.images} color="#94a3b8" />
                <Stems s={s} pts={data.orig} color="#0ea5e9" width={2} />
                <Stems s={s} pts={data.base} color="#a855f7" width={2} />
              </>
            )}
            exportName="sampling-spectrum"
          />
          <p className="text-xs text-text-tertiary">{t.spectrumNote}</p>
        </Panel>
        <Panel className="space-y-2">
          <h2 className="text-sm font-medium text-text-primary">{t.folding}</h2>
          <Plot
            height={240}
            xLabel={t.trueF}
            yLabel={t.seenF}
            series={[{ points: data.fold, color: "var(--color-brand-primary)" }]}
            markers={comps.map((q) => ({ x: q.f, y: Math.abs(aliasSigned(q.f, fsV)), color: "#ef4444", label: `${num(q.f, 3)} → ${num(Math.abs(aliasSigned(q.f, fsV)), 3)}` }))}
            hLines={[{ value: fsV / 2, label: "fs/2" }]}
            exportName="aliasing-folding"
          />
          <p className="text-xs text-text-tertiary">{t.foldingNote}</p>
          <CopyButton text={summary} c={c} />
        </Panel>
      </div>
    </div>
  );
}
