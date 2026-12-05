"use client";
import { useMemo, useState } from "react";
import { Shuffle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Plot, type Pt } from "./eng-plot";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum } from "./_eng-systems/num";
import { type Scheme, berTheory, bitsPer, constellation, serTheory, simulate } from "./_eng-systems/comms";
import { Note, Working, statFit } from "./_eng-systems/ui";

const SCHEMES: Scheme[] = ["bpsk", "qpsk", "8psk", "16qam", "64qam"];
const lin = (db: number) => 10 ** (db / 10);
const sci = (v: number) => (v === 0 ? "0" : v < 1e-3 ? v.toExponential(2) : fmtNum(v, 3));

function required(s: Scheme, target: number) {
  let lo = -5,
    hi = 40;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (berTheory(s, lin(mid)) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export default function ConstellationBer({ t }: ToolProps) {
  const [scheme, setScheme] = useState<Scheme>("16qam");
  const [ebn0, setEbn0] = useState(10);
  const [nShow, setNShow] = useState("2000");
  const [seed, setSeed] = useState(1);
  const k = bitsPer[scheme];

  const sim = useMemo(() => simulate(scheme, lin(ebn0), Math.max(Number(nShow), 40000), seed), [scheme, ebn0, nShow, seed]);
  const ideal = constellation(scheme);
  const shown = sim.rx.slice(0, Number(nShow));
  const good: Pt[] = shown.filter((p) => p.ok).map((p) => [p.i, p.q]);
  const bad: Pt[] = shown.filter((p) => !p.ok).map((p) => [p.i, p.q]);
  const lim = Math.max(1.6, ...shown.map((p) => Math.max(Math.abs(p.i), Math.abs(p.q))).slice(0, 400)) * 1.05;

  const curves = useMemo(
    () =>
      SCHEMES.map((s) => ({
        s,
        pts: Array.from({ length: 221 }, (_, i) => {
          const x = -2 + i * 0.1;
          return [x, berTheory(s, lin(x))] as Pt;
        }).filter((p) => p[1] > 1e-9),
      })),
    [],
  );
  const bt = berTheory(scheme, lin(ebn0));
  const st = serTheory(scheme, lin(ebn0));
  const nBits = sim.rx.length * k;
  const label = (s: Scheme) => t["k_" + s];
  const showLabels = ideal.length <= 16;

  return (
    <div className="space-y-4">
      <Controls className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[14rem_minmax(0,1fr)_10rem_auto]">
        <Select label={t.scheme} value={scheme} onChange={(v) => setScheme(v as Scheme)} options={SCHEMES.map((s) => ({ value: s, label: label(s) }))} />
        <Slider label={t.ebn0} value={ebn0} onChange={setEbn0} min={-2} max={20} step={0.5} showValue formatValue={(v) => `${fmtNum(v)} dB`} />
        <Select
          label={t.shown}
          value={nShow}
          onChange={setNShow}
          options={["500", "2000", "5000"].map((v) => ({ value: v, label: v }))}
        />
        <Button variant="secondary" onClick={() => setSeed((s) => s + 1)}>
          <Shuffle size={16} aria-hidden="true" />
          {t.reroll}
        </Button>
      </Controls>
      <Stats className={statFit}>
        <Stat label={t.berTheory} value={sci(bt)} />
        <Stat label={t.berSim} value={sci(sim.ber)} hint={fmt(t.simHint, { e: sim.bitErr, n: nBits.toLocaleString("en-US") })} />
        <Stat label={t.serTheory} value={sci(st)} hint={fmt(t.serSim, { s: sci(sim.ser) })} />
        <Stat label="Es/N0" value={`${fmtNum(ebn0 + 10 * Math.log10(k))} dB`} hint={fmt(t.bitsSym, { k })} />
        <Stat label={t.req} value={`${fmtNum(required(scheme, 1e-5))} dB`} hint={t.reqHint} />
      </Stats>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel min-w-0">
          <div className="mb-2 text-sm font-medium text-text-primary">{t.constellation}</div>
          <Plot
            series={[
              { points: good, dots: true, color: "var(--color-brand-primary)", label: t.correct },
              { points: bad, dots: true, color: "#ef4444", label: t.wrong },
            ]}
            markers={ideal.map((p) => ({ x: p.i, y: p.q, color: "var(--color-text-primary)", label: showLabels ? p.label.toString(2).padStart(k, "0") : undefined }))}
            xDomain={[-lim, lim]}
            yDomain={[-lim, lim]}
            equalAspect
            xLabel={t.inPhase}
            yLabel={t.quad}
            height={420}
            exportName={`constellation-${scheme}-${ebn0}dB`}
            ariaLabel={t.constellation}
          />
        </div>
        <div className="panel min-w-0">
          <div className="mb-2 text-sm font-medium text-text-primary">{t.berCurve}</div>
          <Plot
            series={curves.map((c) => ({ points: c.pts, label: label(c.s), width: c.s === scheme ? 3 : 1.4, dashed: c.s !== scheme }))}
            yLog
            yDomain={[1e-7, 0.5]}
            xDomain={[-2, 20]}
            xLabel={t.ebn0Axis}
            yLabel="BER"
            vLines={[{ value: ebn0 }]}
            markers={sim.ber > 0 ? [{ x: ebn0, y: sim.ber, label: t.simulated, color: "#ef4444" }] : []}
            height={420}
            exportName="ber-vs-ebn0"
            ariaLabel={t.berCurve}
          />
        </div>
      </div>
      <Working
        title={t.working}
        lines={[
          `Eb/N0 = ${fmtNum(ebn0)} dB = ${fmtNum(lin(ebn0))},  Es = 1,  N0 = 1 / (k Eb/N0) = ${fmtNum(1 / (k * lin(ebn0)))},  σ = √(N0/2)`,
          (scheme === "bpsk" || scheme === "qpsk") && `Pb = Q(√(2 Eb/N0)) = ${sci(bt)}`,
          scheme === "8psk" && `Ps ≈ 2 Q(√(2 k Eb/N0) sin(π/M)),  Pb ≈ Ps / k = ${sci(bt)}`,
          (scheme === "16qam" || scheme === "64qam") && `P√M = 2 (1 - 1/√M) Q(√(3 k Eb/N0 / (M - 1))),  Ps = 1 - (1 - P√M)²,  Pb ≈ Ps / k = ${sci(bt)}`,
          `Q(x) = ½ erfc(x / √2)`,
          `${t.simLine}: ${sim.rx.length.toLocaleString("en-US")} ${t.symbols}, ${t.minDist}`,
        ]}
      />
      <Note>{t.note}</Note>
    </div>
  );
}
