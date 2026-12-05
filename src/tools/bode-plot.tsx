"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, CopyButton, DownloadButton, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Series } from "./eng-plot";
import { cabs, csub, cx, fmtC, num } from "./_eng-control-signals/complex";
import { closedLoopPoles, autoRange, dcGain, logspace, margins, makeFreq, tfFromState, tfState, type TfState } from "./_eng-control-signals/tf";
import { DataTable, Frac, TfInput, attempt, tfText, type TfExample } from "./_eng-control-signals/ui";

const EXAMPLES: TfExample[] = [
  { key: "type1", state: { expr: "10/(s(s+1)(s+5))" } },
  { key: "first", state: { expr: "1/(s+1)" } },
  { key: "second", state: { expr: "100/(s^2+4s+100)" } },
  { key: "leadlag", state: { expr: "10(s+1)/(s(s+10))" } },
  { key: "nonmin", state: { expr: "(1-s)/((s+1)(s+2))" } },
  { key: "unstable", state: { expr: "100/((s+1)(s+2)(s+3))" } },
];

export default function BodePlot({ t, c }: ToolProps) {
  const [st, setSt] = useState<TfState>(tfState("10/(s(s+1)(s+5))", "10", "1 6 5 0", "", "0, -1, -5", "10"));
  const [unit, setUnit] = useState<"rad" | "hz">("rad");
  const [auto, setAuto] = useState(true);
  const [wMin, setWMin] = useState<number | null>(0.01);
  const [wMax, setWMax] = useState<number | null>(100);
  const [delay, setDelay] = useState<number | null>(0);
  const [asym, setAsym] = useState(true);
  const [probe, setProbe] = useState<number | null>(1);

  const [tf, err] = useMemo(() => attempt(() => tfFromState(st), t), [st, t]);
  const k = unit === "hz" ? 1 / (2 * Math.PI) : 1;
  const uLabel = unit === "hz" ? "Hz" : "rad/s";
  const T = Math.max(0, delay ?? 0);

  const data = useMemo(() => {
    if (!tf) return null;
    const ar = autoRange(tf);
    const range: [number, number] = auto || !wMin || !wMax || wMin <= 0 || wMax <= wMin ? ar : [wMin / k, wMax / k];
    const fr = makeFreq(tf, T);
    const ws = logspace(range[0], range[1], 600);
    const mag: [number, number][] = ws.map((w) => [w * k, fr.db(w)]);
    const ph: [number, number][] = ws.map((w) => [w * k, fr.phase(w)]);
    // Straight-line magnitude: |k| * prod max(w, |z|) / prod max(w, |p|).
    const asymp: [number, number][] = ws.map((w) => {
      let m = Math.abs(fr.k);
      for (const z of fr.zeros) m *= Math.max(w, cabs(z));
      for (const p of fr.poles) m /= Math.max(w, cabs(p));
      return [w * k, 20 * Math.log10(m)];
    });
    const mg = margins(tf, range, T);
    const cl = T > 0 ? null : closedLoopPoles(tf);
    const dc = dcGain(tf);
    let bw = NaN;
    if (Number.isFinite(dc) && dc !== 0) {
      const target = 20 * Math.log10(Math.abs(dc)) - 3;
      const fine = logspace(range[0] / 100, range[1] * 100, 4000);
      for (let i = 1; i < fine.length; i++) if (fr.db(fine[i]) < target && fr.db(fine[i - 1]) >= target) {
        let a = Math.log10(fine[i - 1]), b = Math.log10(fine[i]);
        for (let j = 0; j < 50; j++) {
          const m = (a + b) / 2;
          if (fr.db(10 ** m) >= target) a = m;
          else b = m;
        }
        bw = 10 ** a;
        break;
      }
    }
    return { range, fr, mag, ph, asymp, mg, cl, dc, bw };
  }, [tf, auto, wMin, wMax, k, T]);

  const csv = useMemo(() => {
    if (!data) return "";
    return [`frequency_${unit === "hz" ? "hz" : "rad_s"},magnitude_db,phase_deg`, ...data.mag.map((p, i) => `${p[0]},${p[1]},${data.ph[i][1]}`)].join("\n");
  }, [data, unit]);

  const stable = data?.cl ? data.cl.every((p) => p.re < -1e-9) : null;
  const pr = probe && data && probe > 0 ? probe / k : null;

  const summary = data
    ? [
        `G(s) = ${tf ? tfText(tf.num, tf.den) : ""}${T ? ` · e^(-${T}s)` : ""}`,
        `${t.gm}: ${Number.isFinite(data.mg.gm) ? num(data.mg.gm) + " dB" : "∞"}${Number.isFinite(data.mg.wpc) ? ` @ ${num(data.mg.wpc * k)} ${uLabel}` : ""}`,
        `${t.pm}: ${Number.isFinite(data.mg.pm) ? num(data.mg.pm) + "°" : "∞"}${Number.isFinite(data.mg.wgc) ? ` @ ${num(data.mg.wgc * k)} ${uLabel}` : ""}`,
      ].join("\n")
    : "";

  return (
    <div className="space-y-4">
      <TfInput t={t} value={st} onChange={setSt} examples={EXAMPLES} error={err} />
      <Controls>
        <Segmented label={t.unit} showLabel value={unit} onChange={setUnit} options={[{ value: "rad", label: "rad/s" }, { value: "hz", label: "Hz" }]} />
        <Check label={t.autoRange} v={auto} set={setAuto} />
        {!auto && (
          <>
            <div className="w-40">
              <NumberField label={fmt(t.fromFreq, { u: uLabel })} value={wMin} onChange={setWMin} min={1e-9} step={0.01} />
            </div>
            <div className="w-40">
              <NumberField label={fmt(t.toFreq, { u: uLabel })} value={wMax} onChange={setWMax} min={1e-9} step={10} />
            </div>
          </>
        )}
        <div className="w-40">
          <NumberField label={t.delay} value={delay} onChange={setDelay} min={0} step={0.1} suffix="s" />
        </div>
        <Check label={t.asymptotes} v={asym} set={setAsym} />
      </Controls>

      {tf && data && (
        <>
          <Panel className="space-y-3">
            <Frac num={tf.num} den={tf.den} lhs="G(s)" />
            {T > 0 && <p className="text-xs text-text-tertiary" dir="ltr">× e^(-{T}s)</p>}
          </Panel>
          <Stats>
            <Stat label={t.gm} value={<span dir="ltr">{Number.isFinite(data.mg.gm) ? `${num(data.mg.gm)} dB` : "∞"}</span>} hint={Number.isFinite(data.mg.wpc) ? <span dir="ltr">{fmt(t.atFreq, { w: `${num(data.mg.wpc * k)} ${uLabel}` })}</span> : t.noCrossing} />
            <Stat label={t.pm} value={<span dir="ltr">{Number.isFinite(data.mg.pm) ? `${num(data.mg.pm)}°` : "∞"}</span>} hint={Number.isFinite(data.mg.wgc) ? <span dir="ltr">{fmt(t.atFreq, { w: `${num(data.mg.wgc * k)} ${uLabel}` })}</span> : t.noCrossing} />
            <Stat label={t.dcGain} value={<span dir="ltr">{Number.isFinite(data.dc) ? `${num(data.dc)} (${num(20 * Math.log10(Math.abs(data.dc)))} dB)` : "∞"}</span>} />
            <Stat label={t.bandwidth} value={<span dir="ltr">{Number.isFinite(data.bw) ? `${num(data.bw * k)} ${uLabel}` : "-"}</span>} hint={t.bandwidthHint} />
          </Stats>
          {stable !== null && (
            <p className={stable ? "text-sm text-semantic-success" : "text-sm text-semantic-error"} aria-live="polite">
              {stable ? t.clStable : t.clUnstable}
            </p>
          )}
          {T > 0 && <p className="text-xs text-text-tertiary">{t.delayNote}</p>}

          <Panel className="space-y-2">
            <h2 className="text-sm font-medium text-text-primary">{t.magnitude}</h2>
            <Plot
              xLog
              height={300}
              xLabel={fmt(t.freqAxis, { u: uLabel })}
              yLabel={t.magAxis}
              series={[{ points: data.mag, label: t.magnitude } as Series, ...(asym ? [{ points: data.asymp, label: t.asymptotes, dashed: true, color: "#64748b", width: 1.5 } as Series] : [])]}
              hLines={[{ value: 0, label: "0 dB" }]}
              vLines={data.mg.gc.map((g) => ({ value: g.w * k, label: "ωgc" }))}
              markers={data.mg.pc.map((p) => ({ x: p.w * k, y: -p.value, label: `GM ${num(p.value, 3)} dB`, color: "#ef4444" }))}
              exportName="bode-magnitude"
            />
          </Panel>
          <Panel className="space-y-2">
            <h2 className="text-sm font-medium text-text-primary">{t.phase}</h2>
            <Plot
              xLog
              height={300}
              xLabel={fmt(t.freqAxis, { u: uLabel })}
              yLabel={t.phaseAxis}
              series={[{ points: data.ph, label: t.phase }]}
              hLines={[{ value: -180, label: "-180°" }]}
              vLines={data.mg.pc.map((p) => ({ value: p.w * k, label: "ωpc" }))}
              markers={data.mg.gc.map((g) => ({ x: g.w * k, y: data.fr.phase(g.w), label: `PM ${num(g.value, 3)}°`, color: "#22c55e" }))}
              exportName="bode-phase"
            />
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{t.crossings}</h2>
              {data.mg.gc.length + data.mg.pc.length === 0 ? (
                <p className="text-sm text-text-secondary">{t.noCrossings}</p>
              ) : (
                <DataTable
                  head={[t.kind, `ω (${uLabel})`, t.value]}
                  rows={[
                    ...data.mg.gc.map((g) => [t.gainCross, num(g.w * k), `PM = ${num(g.value)}°`]),
                    ...data.mg.pc.map((p) => [t.phaseCross, num(p.w * k), `GM = ${num(p.value)} dB (×${num(10 ** (p.value / 20))})`]),
                  ]}
                />
              )}
              <p className="text-xs text-text-tertiary">{t.marginNote}</p>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={summary} c={c} />
                <DownloadButton data={csv} filename="bode.csv" type="text/csv" c={c} />
              </div>
            </Panel>
            <Panel className="space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{t.probe}</h2>
              <div className="w-48">
                <NumberField label={fmt(t.probeFreq, { u: uLabel })} value={probe} onChange={setProbe} min={1e-9} step={0.1} />
              </div>
              {pr && (
                <div dir="ltr" className="space-y-1 font-mono text-sm text-text-primary">
                  {(() => {
                    const m = data.fr.mag(pr), ph = data.fr.phase(pr);
                    const g = cx(m * Math.cos((ph * Math.PI) / 180), m * Math.sin((ph * Math.PI) / 180));
                    return (
                      <>
                        <div>|G| = {num(m)} = {num(20 * Math.log10(m))} dB</div>
                        <div>∠G = {num(ph)}°</div>
                        <div>G(jω) = {fmtC(g)}</div>
                        <div>|1 + G| = {num(cabs(csub(g, cx(-1))))}</div>
                      </>
                    );
                  })()}
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
