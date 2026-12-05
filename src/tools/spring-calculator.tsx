"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Panel, Segmented, Stat, Stats, ErrorText, type ToolProps } from "./kit";
import { Diagram, Plot, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, Working } from "./_eng-structures/ui";

/** Wire: [A (MPa·mm^m), m, G (GPa), E (GPa), density kg/m³, Ssy/Sut torsional yield ratio]. Sut = A / d^m (d in mm). */
const WIRES: Record<string, [number, number, number, number, number, number]> = {
  music: [2211, 0.145, 81, 203.4, 7850, 0.45],
  hardDrawn: [1783, 0.19, 80, 197.9, 7850, 0.45],
  oilTempered: [1855, 0.187, 77.2, 196.5, 7850, 0.5],
  chromeVanadium: [2005, 0.168, 77.2, 203.4, 7850, 0.5],
  chromeSilicon: [1974, 0.108, 77.2, 203.4, 7850, 0.5],
  stainless302: [1867, 0.146, 69, 193, 7920, 0.35],
  phosphorBronze: [932, 0.064, 41.4, 103.4, 8860, 0.35],
};
type End = "plain" | "plainGround" | "squared" | "squaredGround";
const END: Record<End, { Ne: number; solidPlus: number }> = {
  plain: { Ne: 0, solidPlus: 1 },
  plainGround: { Ne: 1, solidPlus: 0 },
  squared: { Ne: 2, solidPlus: 1 },
  squaredGround: { Ne: 2, solidPlus: 0 },
};
const ALPHA: Record<string, number> = { flat: 0.5, flatPivot: 0.707, pivot: 1, free: 2 };

export default function SpringCalculator({ t }: ToolProps) {
  const [type, setType] = useState<"comp" | "ext">("comp");
  const [wire, setWire] = useState("music");
  const [d, setD] = useState(2);
  const [OD, setOD] = useState(22);
  const [Na, setNa] = useState(8);
  const [L0, setL0] = useState(60);
  const [end, setEnd] = useState<End>("squaredGround");
  const [seat, setSeat] = useState("flat");
  const [F, setF] = useState(40);
  const [Fi, setFi] = useState(8);
  const [Gc, setGc] = useState<number | null>(null);
  const w = WIRES[wire];
  const G = (Gc ?? w[2]) * 1000; // MPa
  const D = OD - d;
  const C = D / d;
  const valid = d > 0 && D > 0 && C > 1 && Na > 0 && L0 > 0;

  const r = useMemo(() => {
    const KW = (4 * C - 1) / (4 * C - 4) + 0.615 / C;
    const KB = (4 * C + 2) / (4 * C - 3);
    const k = (G * d ** 4) / (8 * D ** 3 * Na); // N/mm
    const tauOf = (f: number) => (KW * 8 * f * D) / (Math.PI * d ** 3);
    const Sut = w[0] / d ** w[1];
    const Ssy = w[5] * Sut;
    const mass = (Math.PI ** 2 * d * d * D * Na * w[4] * 1e-9) / 4; // kg (active coils)
    const fn = 0.5 * Math.sqrt((k * 1000) / mass); // Hz, fixed-fixed
    if (type === "comp") {
      const { Ne, solidPlus } = END[end];
      const Nt = Na + Ne;
      const Ls = d * (Nt + solidPlus);
      const p = end === "plain" ? (L0 - d) / Na : end === "plainGround" ? L0 / (Na + 1) : end === "squared" ? (L0 - 3 * d) / Na : (L0 - 2 * d) / Na;
      const ys = L0 - Ls;
      const y = F / k;
      const Fs = k * ys;
      const crit = (2.63 * D) / ALPHA[seat];
      return { KW, KB, k, tau: tauOf(F), tauS: tauOf(Fs), Sut, Ssy, mass, fn, Nt, Ls, p, ys, y, Fs, crit, L: L0 - y, helix: (Math.atan(p / (Math.PI * D)) * 180) / Math.PI };
    }
    const Ew = w[3] * 1000;
    const Nb = Na - G / Ew;
    const y = Math.max(0, (F - Fi) / k);
    const C1 = C, C2 = 4;
    const KA = (4 * C1 * C1 - C1 - 1) / (4 * C1 * (C1 - 1));
    const KBh = (4 * C2 - 1) / (4 * C2 - 4);
    const sigA = F * ((KA * 16 * D) / (Math.PI * d ** 3) + 4 / (Math.PI * d * d));
    const tauB = (KBh * 8 * F * D) / (Math.PI * d ** 3);
    const tauI = (8 * Fi * D) / (Math.PI * d ** 3);
    const tauIc = 231 / Math.exp(0.105 * C);
    const band = 6.9 * (4 - (C - 3) / 6.5);
    return { KW, KB, k, tau: tauOf(F), Sut, Ssy, mass, fn, Nb, y, sigA, tauB, tauI, tauImin: tauIc - band, tauImax: tauIc + band, Lhooks: (2 * C - 1 + Nb) * d, L: L0 + y };
  }, [type, C, G, d, D, Na, L0, end, seat, F, Fi, w]);

  const fs = r.Ssy / r.tau;
  const loadLine: [number, number][] =
    type === "comp" ? [[0, 0], [r.ys ?? 0, (r.ys ?? 0) * r.k]] : [[0, Fi], [Math.max(r.y * 1.5, 1), Fi + Math.max(r.y * 1.5, 1) * r.k]];

  // Side view sketch.
  const sketch = (() => {
    const Wd = 340, H = 120, n = Math.max(2, Math.min(40, Math.round(type === "comp" ? (r.Nt ?? Na) : Na)));
    const len = 280, h = 70, x0 = 30, y0 = (H - h) / 2;
    const pts: string[] = [];
    for (let i = 0; i <= n * 2; i++) pts.push(`${x0 + (len * i) / (n * 2)},${i % 2 ? y0 + h : y0}`);
    return (
      <Diagram width={Wd} height={H} ariaLabel={t.sketch}>
        {type === "ext" && (
          <>
            <circle cx={x0 - 14} cy={H / 2} r={14} fill="none" stroke="var(--color-text-primary)" strokeWidth={2} />
            <circle cx={x0 + len + 14} cy={H / 2} r={14} fill="none" stroke="var(--color-text-primary)" strokeWidth={2} />
          </>
        )}
        <polyline points={pts.join(" ")} fill="none" stroke="var(--color-brand-primary)" strokeWidth={Math.max(1.5, Math.min(5, (d / OD) * 40))} strokeLinejoin="round" />
        <line x1={x0} x2={x0 + len} y1={H - 6} y2={H - 6} stroke="var(--color-border)" />
        <text x={x0 + len / 2} y={H - 9} textAnchor="middle" fontSize="10" fill="var(--color-text-tertiary)">
          L₀ = {fmtEng(L0)} mm
        </text>
        <text x={x0 + len + 4} y={y0 + h / 2} fontSize="10" fill="var(--color-text-tertiary)">
          OD {fmtEng(OD)}
        </text>
      </Diagram>
    );
  })();

  const lines: (string | [string, string])[] = [
    `D = OD - d = ${fmtEng(OD)} - ${fmtEng(d)} = ${fmtEng(D)} mm,   C = D/d = ${fmtEng(C)}`,
    `K_W = (4C - 1)/(4C - 4) + 0.615/C = ${fmtEng(r.KW)}   (Bergsträsser K_B = ${fmtEng(r.KB)})`,
    `k = G·d⁴/(8·D³·Na) = ${fmtEng(G)} × ${fmtEng(d)}⁴ / (8 × ${fmtEng(D)}³ × ${fmtEng(Na)}) = ${fmtEng(r.k)} N/mm`,
    `τ = K_W·8FD/(πd³) = ${fmtEng(r.KW)} × 8 × ${fmtEng(F)} × ${fmtEng(D)} / (π × ${fmtEng(d)}³) = ${fmtEng(r.tau)} MPa`,
    `Sut = A/d^m = ${w[0]} / ${fmtEng(d)}^${w[1]} = ${fmtEng(r.Sut)} MPa,   Ssy = ${w[5]}·Sut = ${fmtEng(r.Ssy)} MPa`,
    ...(type === "comp"
      ? [
          `Nt = Na + Ne = ${fmtEng(r.Nt!)},   Ls = ${fmtEng(r.Ls!)} mm,   y_solid = L₀ - Ls = ${fmtEng(r.ys!)} mm`,
          `F_solid = k·y_solid = ${fmtEng(r.Fs!)} N,   τ_solid = ${fmtEng(r.tauS!)} MPa,   FS_solid = ${fmtEng(r.Ssy / r.tauS!)}`,
          `${t.buckling}: L₀ < 2.63·D/α = 2.63 × ${fmtEng(D)} / ${ALPHA[seat]} = ${fmtEng(r.crit!)} mm`,
        ]
      : [
          `Nb = Na - G/E = ${fmtEng(r.Nb!)},   δ = (F - Fi)/k = ${fmtEng(r.y)} mm`,
          `σ_A (hook bending) = F·[K_A·16D/(πd³) + 4/(πd²)] = ${fmtEng(r.sigA!)} MPa  (${t.allowHook} 0.75·Sut = ${fmtEng(0.75 * r.Sut)})`,
          `τ_B (hook torsion, r₂ = 2d) = ${fmtEng(r.tauB!)} MPa  (${t.allowHook} 0.40·Sut = ${fmtEng(0.4 * r.Sut)})`,
          `τi = 8·Fi·D/(πd³) = ${fmtEng(r.tauI!)} MPa,  ${t.preferred} ${fmtEng(r.tauImin!)} - ${fmtEng(r.tauImax!)} MPa`,
        ]),
    `f_n = ½·√(k/m) = ${fmtEng(r.fn)} Hz  (m = ${fmtEng(r.mass * 1000)} g, ${t.fixedEnds})`,
  ];

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={type}
          onChange={setType}
          options={[
            { value: "comp" as const, label: t.compression },
            { value: "ext" as const, label: t.extension },
          ]}
          label={t.type}
          showLabel
        />
        <div className="min-w-52 flex-1">
          <Select
            label={t.material}
            value={wire}
            onChange={(v) => {
              setWire(v);
              setGc(null);
            }}
            options={Object.keys(WIRES).map((k) => ({ value: k, label: t["w_" + k] }))}
          />
        </div>
        {type === "comp" && (
          <div className="min-w-44">
            <Select label={t.ends} value={end} onChange={(v) => setEnd(v as End)} options={(Object.keys(END) as End[]).map((k) => ({ value: k, label: t["end_" + k] }))} />
          </div>
        )}
      </Controls>
      <Panel className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumIn label={t.wire} value={d} onChange={setD} unit="mm" min={0} />
        <NumIn label={t.od} value={OD} onChange={setOD} unit="mm" min={0} />
        <NumIn label={t.active} value={Na} onChange={setNa} min={0} />
        <NumIn label={t.free} value={L0} onChange={setL0} unit="mm" min={0} />
        <NumIn label={t.load} value={F} onChange={setF} unit="N" min={0} />
        {type === "ext" && <NumIn label={t.initial} value={Fi} onChange={setFi} unit="N" min={0} />}
        <NumIn label="G" value={Gc ?? w[2]} onChange={setGc} unit="GPa" min={0} />
        {type === "comp" && (
          <div className="min-w-0">
            <Select label={t.seat} value={seat} onChange={setSeat} options={Object.keys(ALPHA).map((k) => ({ value: k, label: t["seat_" + k] }))} />
          </div>
        )}
      </Panel>
      {!valid ? (
        <ErrorText msg={t.errInput} />
      ) : (
        <>
          <Stats>
            <Stat label={t.rate} value={`${fmtEng(r.k)} N/mm`} hint={`${fmtEng(r.k * 5.71015)} lbf/in`} />
            <Stat label={t.index} value={fmtEng(C, 3)} hint={C < 4 || C > 12 ? t.indexWarn : t.indexOk} />
            <Stat label={t.deflection} value={`${fmtEng(r.y)} mm`} hint={`L = ${fmtEng(r.L)} mm`} />
            <Stat label={t.shear} value={`${fmtEng(r.tau)} MPa`} hint={`K_W = ${fmtEng(r.KW, 3)}`} />
            <Stat label={t.safety} value={fmtEng(fs, 3)} hint={`Ssy = ${fmtEng(r.Ssy)} MPa`} />
            {type === "comp" ? (
              <>
                <Stat label={t.solidLength} value={`${fmtEng(r.Ls!)} mm`} hint={`Nt = ${fmtEng(r.Nt!)}`} />
                <Stat label={t.solidForce} value={`${fmtEng(r.Fs!)} N`} hint={`FS ${fmtEng(r.Ssy / r.tauS!, 3)} ${t.atSolid}`} />
                <Stat label={t.pitchLabel} value={`${fmtEng(r.p!)} mm`} hint={`${t.helix} ${fmtEng(r.helix!, 3)}°`} />
                <Stat label={t.bucklingLabel} value={L0 < r.crit! ? t.stable : t.mayBuckle} hint={`L₀ ${L0 < r.crit! ? "<" : "≥"} ${fmtEng(r.crit!)} mm`} />
              </>
            ) : (
              <>
                <Stat label={t.hookBending} value={`${fmtEng(r.sigA!)} MPa`} hint={`FS ${fmtEng((0.75 * r.Sut) / r.sigA!, 3)}`} />
                <Stat label={t.hookTorsion} value={`${fmtEng(r.tauB!)} MPa`} hint={`FS ${fmtEng((0.4 * r.Sut) / r.tauB!, 3)}`} />
                <Stat label={t.initialStress} value={`${fmtEng(r.tauI!)} MPa`} hint={`${t.preferred} ${fmtEng(r.tauImin!, 3)} - ${fmtEng(r.tauImax!, 3)}`} />
                <Stat label={t.bodyLength} value={`${fmtEng(r.Lhooks!)} mm`} hint={t.bodyHint} />
              </>
            )}
            <Stat label={t.frequency} value={`${fmtEng(r.fn)} Hz`} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <Plot
                series={[{ points: loadLine, label: t.loadLine }]}
                markers={[{ x: r.y, y: F, label: `${fmtEng(F)} N` }, ...(type === "comp" ? [{ x: r.ys!, y: r.Fs!, label: t.solidShort, color: "#ef4444" }] : [])]}
                xLabel={t.deflectionAxis}
                yLabel={t.forceAxis}
                height={300}
                xDomain={[0, Math.max(loadLine[1][0], r.y) * 1.05]}
                yDomain={[0, Math.max(loadLine[1][1], F) * 1.1]}
                exportName="spring-load-deflection"
              />
            </Panel>
            <Panel className="flex items-center">{sketch}</Panel>
          </div>
          <Working title={t.working} lines={lines} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
