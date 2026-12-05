"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working, fx } from "./_eng-civil-industrial/ui";
import { dms, hCurve, parseAngle, station } from "./_eng-civil-industrial/survey";

type Unit = "m" | "ft";
const D2R = Math.PI / 180;

export default function HorizontalCurveCalculator({ t }: ToolProps) {
  const [unit, setUnit] = useState<Unit>("m");
  const [by, setBy] = useState<"R" | "D">("R");
  const [R, setR] = useState(300);
  const [D, setD] = useState(5.7296);
  const [arcStd, setArcStd] = useState("30");
  const [delta, setDelta] = useState("40 00 00");
  const [pi, setPi] = useState(1000);
  const [interval, setStep] = useState(20);
  const [turn, setTurn] = useState<"right" | "left">("right");

  const std = unit === "ft" ? 100 : Number(arcStd);
  const radius = by === "R" ? R : D > 0 ? (std / (D * D2R)) : NaN;
  const dDeg = parseAngle(delta);
  const c = useMemo(() => hCurve(radius, dDeg, pi, interval, std), [radius, dDeg, pi, interval, std]);

  const switchUnit = (u: Unit) => {
    if (u === unit) return;
    const f = u === "ft" ? 1 / 0.3048 : 0.3048;
    setR((v) => +(v * f).toPrecision(6));
    setPi((v) => +(v * f).toPrecision(8));
    setStep(u === "ft" ? 50 : 20);
    setUnit(u);
  };

  const err = !Number.isFinite(dDeg) ? t.errDelta : !c ? t.errInput : null;
  const u = unit;

  const lines = useMemo(() => {
    if (!c) return [];
    const h = c.delta / 2;
    const L: string[] = ["# " + t.wElements];
    if (by === "D") L.push(`R = (${std} / D) × 180/π = (${std} / ${D}) × 57.2958 = ${fx(c.R, 3)} ${u}`);
    L.push(`T = R tan(Δ/2) = ${fx(c.R, 3)} × tan(${dms(h, 1)}) = ${fx(c.T, 3)} ${u}`);
    L.push(`L = π R Δ / 180 = π × ${fx(c.R, 3)} × ${fx(c.delta, 6)} / 180 = ${fx(c.L, 3)} ${u}`);
    L.push(`LC = 2R sin(Δ/2) = ${fx(c.LC, 3)} ${u}`);
    L.push(`E = R (sec(Δ/2) - 1) = ${fx(c.E, 3)} ${u},   M = R (1 - cos(Δ/2)) = ${fx(c.M, 3)} ${u}`);
    L.push(`D = (${std} / R) × 180/π = ${dms(c.Darc, 1)}  (${fmt(t.arcDef, { s: std, u })})`);
    L.push("# " + t.wChainage);
    L.push(`PC = PI - T = ${fx(c.pi, 3)} - ${fx(c.T, 3)} = ${fx(c.pc, 3)}  (${station(c.pc, u)})`);
    L.push(`PT = PC + L = ${fx(c.pc, 3)} + ${fx(c.L, 3)} = ${fx(c.pt, 3)}  (${station(c.pt, u)})`);
    L.push("# " + t.wDeflection);
    L.push(`δ = c / (2R) rad = 1718.87 × c / R ${t.minutes}`);
    const first = c.table[1];
    if (first) L.push(`${t.firstSub}: c₁ = ${fx(first.arc, 3)} -> δ₁ = 1718.87 × ${fx(first.arc, 3)} / ${fx(c.R, 3)} = ${fx(first.defl * 60, 3)}' = ${dms(first.defl, 1)}`);
    L.push(`${t.checkTotal}: Σδ = Δ/2 = ${dms(c.delta / 2, 1)}`);
    return L;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, t, by, D, std, u]);

  // Plot in local coordinates: PC at the origin, back tangent along +x, curve turns to the chosen side.
  const s = turn === "right" ? -1 : 1;
  const plot = useMemo(() => {
    if (!c) return null;
    const d = c.delta * D2R;
    const curve: [number, number][] = [];
    for (let i = 0; i <= 120; i++) {
      const phi = (d * i) / 120;
      curve.push([c.R * Math.sin(phi), s * c.R * (1 - Math.cos(phi))]);
    }
    const ext = c.T * 0.35;
    const piPt: [number, number] = [c.T, 0];
    const ptPt: [number, number] = [c.R * Math.sin(d), s * c.R * (1 - Math.cos(d))];
    const fwd: [number, number] = [ptPt[0] + ext * Math.cos(d), ptPt[1] + s * ext * Math.sin(d)];
    const pegs = c.table.map((r) => {
      const phi = (r.ch - c.pc) / c.R;
      return { x: c.R * Math.sin(phi), y: s * c.R * (1 - Math.cos(phi)) };
    });
    return { curve, tangents: [[-ext, 0], piPt, fwd] as [number, number][], piPt, ptPt, pegs };
  }, [c, s]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={unit} onChange={switchUnit} label={t.unit} showLabel options={[{ value: "m", label: "m" }, { value: "ft", label: "ft" }]} />
        <Segmented value={by} onChange={setBy} label={t.defineBy} showLabel options={[{ value: "R", label: t.radius }, { value: "D", label: t.degree }]} />
        {by === "D" && unit === "m" && (
          <div className="w-36">
            <Select label={t.stdArc} value={arcStd} onChange={setArcStd} options={[{ value: "20", label: "20 m" }, { value: "30", label: "30 m" }, { value: "100", label: "100 m" }]} />
          </div>
        )}
        <Segmented value={turn} onChange={setTurn} label={t.turns} showLabel options={[{ value: "right", label: t.right }, { value: "left", label: t.left }]} />
      </Controls>

      <Panel>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {by === "R" ? <NumIn label={t.radius} value={R} onChange={setR} unit={u} min={0} /> : <NumIn label={fmt(t.degreeArc, { s: std, u })} value={D} onChange={setD} unit="°" min={0} />}
          <div className="min-w-0">
            <label className="label" htmlFor="hc-delta">
              {t.delta}
            </label>
            <input id="hc-delta" className="field tabular-nums" dir="ltr" value={delta} onChange={(e) => setDelta(e.target.value)} spellCheck={false} placeholder="40 00 00" />
          </div>
          <NumIn label={t.piCh} value={pi} onChange={setPi} unit={u} />
          <NumIn label={t.interval} value={interval} onChange={setStep} unit={u} min={0.001} />
        </div>
        <p className="mt-2 text-xs text-text-tertiary">{t.hint}</p>
      </Panel>

      <ErrorText msg={err} />

      {c && plot && (
        <>
          <Stats>
            <Stat label={t.tangent} value={`${fx(c.T, 3)} ${u}`} live />
            <Stat label={t.length} value={`${fx(c.L, 3)} ${u}`} />
            <Stat label={t.longChord} value={`${fx(c.LC, 3)} ${u}`} />
            <Stat label={t.external} value={`${fx(c.E, 3)} ${u}`} />
            <Stat label={t.middle} value={`${fx(c.M, 3)} ${u}`} />
            <Stat label={fmt(t.degreeArc, { s: std, u })} value={dms(c.Darc, 1)} hint={by === "D" ? `R = ${fx(c.R, 3)} ${u}` : undefined} />
            <Stat label="PC" value={station(c.pc, u)} />
            <Stat label="PT" value={station(c.pt, u)} />
          </Stats>

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.table}</h3>
            <ResultTable
              head={[t.point, t.chainage, t.arc, t.chord, t.deflection, fmt(t.totalDefl, { dir: turn === "right" ? t.right : t.left }), t.fromPC, "x", "y"]}
              rows={c.table.map((r) => [r.label || "", station(r.ch, u), r.arc ? fx(r.arc, 3) : "", r.arc ? fx(r.chord, 3) : "", r.arc ? dms(r.defl, 1) : "", dms(r.total, 1), fx(r.longChord, 3), fx(r.x, 3), fx(r.y, 3)])}
            />
            <p className="text-xs text-text-tertiary">{t.tableHint}</p>
          </Panel>

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.plot}</h3>
            <Plot
              height={340}
              equalAspect
              legend={false}
              series={[
                { points: plot.tangents, dashed: true, color: "var(--color-text-tertiary)", width: 1.2 },
                { points: plot.curve, width: 2.5 },
              ]}
              markers={[
                { x: 0, y: 0, label: "PC" },
                { x: plot.piPt[0], y: plot.piPt[1], label: "PI", color: "#ef4444" },
                { x: plot.ptPt[0], y: plot.ptPt[1], label: "PT" },
                ...plot.pegs.slice(1, -1).map((p) => ({ x: p.x, y: p.y, color: "#0ea5e9" })),
              ]}
              xLabel={`${t.alongTangent} (${u})`}
              yLabel={`${t.offset} (${u})`}
              exportName="horizontal-curve"
            />
          </Panel>

          <Working title={t.working} lines={lines} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
