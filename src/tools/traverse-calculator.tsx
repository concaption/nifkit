"use client";
import { useMemo, useState } from "react";
import { Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, RowsEditor, Working, fx, mkRows, num, type Col, type Row } from "./_eng-civil-industrial/ui";
import { adjustTraverse, dms, loopAzimuths, parseAngle, parseBearing, quadrant } from "./_eng-civil-industrial/survey";

type Input = "bearing" | "angle";
type Rule = "bowditch" | "transit";
type Closure = "loop" | "link";

const BEARING_DATA: (string | number)[][] = [
  ["A-B", "N 26 13 00 E", 285.18],
  ["B-C", "S 75 22 30 E", 611.34],
  ["C-D", "S 16 18 40 W", 620.87],
  ["D-E", "N 75 21 10 W", 421.43],
  ["E-A", "N 19 15 10 W", 410.74],
];
const ANGLE_DATA: (string | number)[][] = [
  ["A", "134 31 55", 285.18],
  ["B", "101 35 20", 611.34],
  ["C", "88 19 00", 620.87],
  ["D", "91 39 50", 421.43],
  ["E", "123 54 10", 410.74],
];

export default function TraverseCalculator({ t }: ToolProps) {
  const bCols: Col[] = [
    { key: "name", label: t.line, text: true, width: "min-w-16" },
    { key: "brg", label: t.bearing, text: true, width: "min-w-36", placeholder: "N 45 30 00 E" },
    { key: "len", label: t.length, width: "min-w-24" },
  ];
  const aCols: Col[] = [
    { key: "name", label: t.station, text: true, width: "min-w-16" },
    { key: "brg", label: t.interior, text: true, width: "min-w-32", placeholder: "90 00 00" },
    { key: "len", label: t.legLength, width: "min-w-24" },
  ];
  const [input, setInput] = useState<Input>("bearing");
  const [rule, setRule] = useState<Rule>("bowditch");
  const [closure, setClosure] = useState<Closure>("loop");
  const [unit, setUnit] = useState<"m" | "ft">("m");
  const [bRows, setBRows] = useState<Row[]>(() => mkRows(bCols, BEARING_DATA));
  const [aRows, setARows] = useState<Row[]>(() => mkRows(aCols, ANGLE_DATA));
  const [az0, setAz0] = useState("N 26 13 00 E");
  const [dir, setDir] = useState<"cw" | "ccw">("cw");
  const [n0, setN0] = useState(1000);
  const [e0, setE0] = useState(1000);
  const [n1, setN1] = useState(1000);
  const [e1, setE1] = useState(1000);

  type Calc = { err: string } | { res: ReturnType<typeof adjustTraverse>; names: string[]; angle: ReturnType<typeof loopAzimuths> | null };
  const calc = useMemo((): Calc => {
    let legs: { length: number; az: number }[];
    let names: string[];
    let angle: ReturnType<typeof loopAzimuths> | null = null;
    if (input === "bearing") {
      legs = bRows.map((r) => ({ length: num(r, "len"), az: parseBearing(r.brg ?? "") }));
      names = bRows.map((r, i) => r.name || `${i + 1}`);
      const bad = legs.findIndex((l) => !Number.isFinite(l.az));
      if (bad >= 0) return { err: fmt(t.errBearing, { n: bad + 1 }) };
    } else {
      const angles = aRows.map((r) => parseAngle(r.brg ?? ""));
      const bad = angles.findIndex((a) => !(a > 0 && a < 360));
      if (bad >= 0) return { err: fmt(t.errAngle, { n: bad + 1 }) };
      const a0 = parseBearing(az0);
      if (!Number.isFinite(a0)) return { err: t.errAz0 };
      angle = loopAzimuths(a0, angles, dir);
      legs = aRows.map((r, i) => ({ length: num(r, "len"), az: angle!.az[i] }));
      names = aRows.map((r, i) => `${r.name || i + 1}-${aRows[(i + 1) % aRows.length].name || ((i + 1) % aRows.length) + 1}`);
    }
    if (legs.some((l) => !(l.length > 0))) return { err: t.errLength };
    const res = adjustTraverse(legs, { n: n0, e: e0 }, rule, closure === "link" && input === "bearing" ? { n: n1, e: e1 } : undefined);
    if (!res.ok) return { err: t.errLegs };
    return { res, names, angle };
  }, [input, bRows, aRows, az0, dir, rule, closure, n0, e0, n1, e1, t]);

  const ok = "res" in calc ? calc : null;
  const u = unit;
  const isLoop = closure === "loop" || input === "angle";

  const lines = useMemo(() => {
    if (!ok) return [];
    const { res, angle } = ok;
    const L: string[] = [];
    if (angle) {
      L.push("# " + t.wAngles);
      L.push(`Σ ${t.interior} = ${dms(angle.sum, 1)},  (n - 2) × 180° = ${dms(angle.required)}`);
      L.push(`${t.angMis} = ${(angle.mis * 3600).toFixed(1)}",  ${t.perAngle} = ${((-angle.mis * 3600) / angle.corr.length).toFixed(2)}"`);
      L.push(`${dir === "cw" ? "Az(next) = Az + 180° - α" : "Az(next) = Az + 180° + α"}  ${t.check}: ${dms(angle.check, 1)}`);
    }
    L.push("# " + t.wLatDep);
    L.push(`Lat = L · cos(Az),  Dep = L · sin(Az)`);
    L.push(`ΣL = ${fx(res.sumL)} ${u},  ΣLat = ${fx(res.sumLat, 4)},  ΣDep = ${fx(res.sumDep, 4)}`);
    L.push("# " + t.wClosure);
    L.push(`e = √(eLat² + eDep²) = ${fx(res.misclosure, 4)} ${u}  ${t.atBearing} ${quadrant(res.misAz)}`);
    L.push(`${t.precision} = 1 : (ΣL / e) = 1 : ${Number.isFinite(res.precision) ? Math.round(res.precision) : "∞"}`);
    L.push("# " + (rule === "bowditch" ? t.bowditch : t.transit));
    L.push(rule === "bowditch" ? "cLat = -eLat · L / ΣL,  cDep = -eDep · L / ΣL" : "cLat = -eLat · |Lat| / Σ|Lat|,  cDep = -eDep · |Dep| / Σ|Dep|");
    const l0 = res.legs[0];
    L.push(`${ok.names[0]}: cLat = ${fx(l0.cLat, 4)}, cDep = ${fx(l0.cDep, 4)}`);
    if (isLoop) L.push(`${t.area} = ½ |Σ (Eᵢ·Nᵢ₊₁ - Eᵢ₊₁·Nᵢ)| = ${fx(res.area, 2)} ${u}²`);
    return L;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, t, rule, dir, u]);

  const ptsLabel = (i: number) => (input === "angle" ? aRows[i % aRows.length]?.name || String(i + 1) : i === 0 ? ok?.names[0]?.split("-")[0] || "1" : ok?.names[i - 1]?.split("-").pop() || String(i + 1));

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={input} onChange={setInput} label={t.inputBy} showLabel options={[{ value: "bearing", label: t.byBearing }, { value: "angle", label: t.byAngle }]} />
        <Segmented value={rule} onChange={setRule} label={t.rule} showLabel options={[{ value: "bowditch", label: t.bowditch }, { value: "transit", label: t.transit }]} />
        {input === "bearing" && <Segmented value={closure} onChange={setClosure} label={t.closesOn} showLabel options={[{ value: "loop", label: t.loop }, { value: "link", label: t.link }]} />}
        <Segmented value={unit} onChange={setUnit} label={t.unit} showLabel options={[{ value: "m", label: "m" }, { value: "ft", label: "ft" }]} />
      </Controls>

      <Panel className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumIn label={t.startN} value={n0} onChange={setN0} unit={u} />
          <NumIn label={t.startE} value={e0} onChange={setE0} unit={u} />
          {input === "bearing" && closure === "link" && (
            <>
              <NumIn label={t.endN} value={n1} onChange={setN1} unit={u} />
              <NumIn label={t.endE} value={e1} onChange={setE1} unit={u} />
            </>
          )}
          {input === "angle" && (
            <>
              <div className="min-w-0">
                <label className="label" htmlFor="tv-az0">
                  {t.az0}
                </label>
                <input id="tv-az0" className="field" dir="ltr" value={az0} onChange={(e) => setAz0(e.target.value)} spellCheck={false} />
              </div>
              <Segmented value={dir} onChange={setDir} label={t.direction} showLabel options={[{ value: "cw", label: t.cw }, { value: "ccw", label: t.ccw }]} />
            </>
          )}
        </div>
        {input === "bearing" ? (
          <RowsEditor cols={bCols} rows={bRows} onChange={setBRows} addLabel={t.addLine} removeLabel={t.removeRow} rowLabel={t.row} minRows={2} />
        ) : (
          <RowsEditor cols={aCols} rows={aRows} onChange={setARows} addLabel={t.addStation} removeLabel={t.removeRow} rowLabel={t.row} minRows={3} />
        )}
        <p className="text-xs text-text-tertiary">{input === "bearing" ? t.bearingHint : t.angleHint}</p>
      </Panel>

      <ErrorText msg={"err" in calc ? calc.err : null} />

      {ok && (
        <>
          <Stats>
            <Stat label={t.misclosure} value={`${fx(ok.res.misclosure, 4)} ${u}`} hint={`eLat ${fx(ok.res.sumLat - (isLoop ? 0 : n1 - n0), 4)} · eDep ${fx(ok.res.sumDep - (isLoop ? 0 : e1 - e0), 4)}`} live />
            <Stat label={t.precision} value={`1 : ${Number.isFinite(ok.res.precision) ? Math.round(ok.res.precision).toLocaleString() : "∞"}`} hint={ok.res.precision >= 10000 ? t.precGood : ok.res.precision >= 5000 ? t.precOk : t.precLow} />
            <Stat label={t.perimeter} value={`${fx(ok.res.sumL, 3)} ${u}`} />
            {ok.angle && <Stat label={t.angMis} value={`${(ok.angle.mis * 3600).toFixed(1)}"`} hint={fmt(t.perAngleHint, { c: ((-ok.angle.mis * 3600) / ok.angle.corr.length).toFixed(2) })} />}
            {isLoop && <Stat label={t.area} value={`${fx(ok.res.area, 2)} ${u}²`} hint={u === "m" ? `${fx(ok.res.area / 10000, 4)} ha` : `${fx(ok.res.area / 43560, 4)} acre`} />}
          </Stats>

          <ResultTable
            head={[t.line, t.length, t.bearing, "Lat", "Dep", "cLat", "cDep", t.adjLat, t.adjDep, "N", "E"]}
            rows={ok.res.legs.map((l, i) => [ok.names[i], fx(l.length, 3), quadrant(l.az), fx(l.lat, 3), fx(l.dep, 3), fx(l.cLat, 4), fx(l.cDep, 4), fx(l.aLat, 3), fx(l.aDep, 3), fx(ok.res.pts[i + 1].n, 3), fx(ok.res.pts[i + 1].e, 3)])}
          />
          <ResultTable head={[t.line, t.adjLength, t.adjBearing]} rows={ok.res.legs.map((l, i) => [ok.names[i], fx(l.aLen, 3), quadrant(l.aAz)])} />

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.plot}</h3>
            <Plot
              height={380}
              equalAspect
              series={[
                { points: ok.res.pts.map((p) => [p.ue, p.un]), label: t.unadjusted, dashed: true, color: "#ef4444" },
                { points: ok.res.pts.map((p) => [p.e, p.n]), label: t.adjusted },
              ]}
              markers={ok.res.pts.slice(0, isLoop ? -1 : undefined).map((p, i) => ({ x: p.e, y: p.n, label: ptsLabel(i) }))}
              xLabel={`E (${u})`}
              yLabel={`N (${u})`}
              exportName="traverse"
            />
          </Panel>

          <Working title={t.working} lines={lines} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
