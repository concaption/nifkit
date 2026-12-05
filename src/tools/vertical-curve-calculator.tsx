"use client";
import { useMemo, useState } from "react";
import { Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working, fx } from "./_eng-civil-industrial/ui";
import { minLengthSSD, station, vCurve } from "./_eng-civil-industrial/survey";

type Unit = "m" | "ft";

export default function VerticalCurveCalculator({ t }: ToolProps) {
  const [unit, setUnit] = useState<Unit>("ft");
  const [by, setBy] = useState<"L" | "K">("L");
  const [g1, setG1] = useState(3);
  const [g2, setG2] = useState(-2.4);
  const [len, setLen] = useState(600);
  const [K, setK] = useState(111.1);
  const [pvi, setPvi] = useState(4670);
  const [pviEl, setPviEl] = useState(853.48);
  const [step, setStep] = useState(100);
  const [ssd, setSsd] = useState(400);
  const [qSt, setQSt] = useState(4750);

  const A = g2 - g1;
  const L = by === "L" ? len : K * Math.abs(A);
  const c = useMemo(() => vCurve(g1, g2, L, pvi, pviEl, step), [g1, g2, L, pvi, pviEl, step]);
  const u = unit;
  const crest = A < 0;

  const switchUnit = (v: Unit) => {
    if (v === unit) return;
    const f = v === "m" ? 0.3048 : 1 / 0.3048;
    setLen((x) => +(x * f).toPrecision(6));
    setK((x) => +(x * f).toPrecision(5));
    setPvi((x) => +(x * f).toPrecision(8));
    setPviEl((x) => +(x * f).toPrecision(8));
    setSsd((x) => +(x * f).toPrecision(5));
    setQSt((x) => +(x * f).toPrecision(8));
    setStep(v === "m" ? 20 : 100);
    setUnit(v);
  };

  const req = minLengthSSD(A, ssd, crest, u === "m");
  const q = c && qSt >= c.pvc && qSt <= c.pvt ? c.pvcEl + (c.g1 / 100) * (qSt - c.pvc) + (c.r * (qSt - c.pvc) ** 2) / 2 : NaN;

  const lines = useMemo(() => {
    if (!c) return [];
    const W: string[] = ["# " + t.wBasics];
    W.push(`A = g2 - g1 = ${g2} - (${g1}) = ${fx(A, 3)} %  -> ${crest ? t.crest : t.sag}`);
    if (by === "K") W.push(`L = K |A| = ${K} × ${fx(Math.abs(A), 3)} = ${fx(L, 3)} ${u}`);
    W.push(`K = L / |A| = ${fx(L, 3)} / ${fx(Math.abs(A), 3)} = ${fx(c.K, 2)} ${u}/%`);
    W.push(`r = (g2 - g1) / L = (${g2 / 100} - ${g1 / 100}) / ${fx(L, 3)} = ${c.r.toExponential(4)} ${t.perUnit}`);
    W.push("# PVC / PVT");
    W.push(`PVC = PVI - L/2 = ${fx(pvi, 3)} - ${fx(L / 2, 3)} = ${fx(c.pvc, 3)},  ${t.elev} = ${fx(pviEl, 3)} - ${g1 / 100} × ${fx(L / 2, 3)} = ${fx(c.pvcEl, 3)}`);
    W.push(`PVT = PVI + L/2 = ${fx(c.pvt, 3)},  ${t.elev} = ${fx(pviEl, 3)} + ${g2 / 100} × ${fx(L / 2, 3)} = ${fx(c.pvtEl, 3)}`);
    W.push("# " + t.wElev);
    W.push(`y(x) = ${t.elev}PVC + g1·x + (r/2)·x² = ${fx(c.pvcEl, 3)} + ${g1 / 100}·x + ${(c.r / 2).toExponential(4)}·x²`);
    W.push(`${t.midOffset}: e = A·L / 800 = ${fx(A, 3)} × ${fx(L, 3)} / 800 = ${fx(c.e, 4)} ${u}`);
    if (c.turn) W.push(`${crest ? t.high : t.low}: x = -g1 / r = ${fx(c.turn.x, 3)} ${u} -> ${station(c.turn.st, u)}, ${t.elev} ${fx(c.turn.el, 3)}`);
    if (Number.isFinite(req)) {
      W.push("# " + t.wSight);
      W.push(crest ? (u === "m" ? "L = A S² / 658 (S < L);  L = 2S - 658 / A (S > L)" : "L = A S² / 2158 (S < L);  L = 2S - 2158 / A (S > L)") : u === "m" ? "L = A S² / (120 + 3.5 S) (S < L);  L = 2S - (120 + 3.5 S) / A (S > L)" : "L = A S² / (400 + 3.5 S) (S < L);  L = 2S - (400 + 3.5 S) / A (S > L)");
      W.push(`S = ${ssd} ${u}: L ${t.min} = ${fx(req, 2)} ${u}  -> ${L >= req ? t.ok : t.short}`);
    }
    return W;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, t, req, by, K]);

  const plot = useMemo(() => {
    if (!c) return null;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 120; i++) {
      const x = (c.L * i) / 120;
      pts.push([c.pvc + x, c.pvcEl + (c.g1 / 100) * x + (c.r * x * x) / 2]);
    }
    const ext = c.L * 0.2;
    const tan: [number, number][] = [
      [c.pvc - ext, c.pvcEl - (c.g1 / 100) * ext],
      [c.pvi, c.pviEl],
      [c.pvt + ext, c.pvtEl + (c.g2 / 100) * ext],
    ];
    return { pts, tan };
  }, [c]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={unit} onChange={switchUnit} label={t.unit} showLabel options={[{ value: "ft", label: "ft" }, { value: "m", label: "m" }]} />
        <Segmented value={by} onChange={setBy} label={t.lengthBy} showLabel options={[{ value: "L", label: t.byLength }, { value: "K", label: t.byK }]} />
      </Controls>

      <Panel>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumIn label={t.g1} value={g1} onChange={setG1} unit="%" />
          <NumIn label={t.g2} value={g2} onChange={setG2} unit="%" />
          {by === "L" ? <NumIn label={t.length} value={len} onChange={setLen} unit={u} min={0} /> : <NumIn label="K" value={K} onChange={setK} unit={`${u}/%`} min={0} />}
          <NumIn label={t.pvi} value={pvi} onChange={setPvi} unit={u} hint={station(pvi, u)} />
          <NumIn label={t.pviEl} value={pviEl} onChange={setPviEl} unit={u} />
          <NumIn label={t.interval} value={step} onChange={setStep} unit={u} min={0.001} />
          <NumIn label={t.ssd} value={ssd} onChange={setSsd} unit={u} min={0} hint={t.ssdHint} />
          <NumIn label={t.queryStation} value={qSt} onChange={setQSt} unit={u} hint={Number.isFinite(q) ? fmt(t.queryResult, { e: fx(q, 3) }) : t.outside} />
        </div>
      </Panel>

      <ErrorText msg={!c ? t.errInput : null} />

      {c && plot && (
        <>
          <Stats>
            <Stat label="PVC" value={station(c.pvc, u)} hint={`${t.elev} ${fx(c.pvcEl, 3)} ${u}`} live />
            <Stat label="PVT" value={station(c.pvt, u)} hint={`${t.elev} ${fx(c.pvtEl, 3)} ${u}`} />
            <Stat label="A / K" value={`${fx(A, 2)} % / ${fx(c.K, 1)}`} hint={crest ? t.crest : t.sag} />
            <Stat label={t.midOffset} value={`${fx(c.e, 3)} ${u}`} />
            {c.turn ? <Stat label={crest ? t.high : t.low} value={station(c.turn.st, u)} hint={`${t.elev} ${fx(c.turn.el, 3)} ${u}`} /> : <Stat label={t.turning} value={t.none} />}
            {Number.isFinite(req) && <Stat label={t.minL} value={`${fx(req, 1)} ${u}`} hint={L >= req ? t.ok : t.short} />}
          </Stats>

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.profile}</h3>
            <Plot
              height={300}
              series={[
                { points: plot.tan, dashed: true, color: "var(--color-text-tertiary)", width: 1.2, label: t.tangents },
                { points: plot.pts, label: t.curve, width: 2.5 },
              ]}
              markers={[
                { x: c.pvc, y: c.pvcEl, label: "PVC" },
                { x: c.pvi, y: c.pviEl, label: "PVI", color: "#ef4444" },
                { x: c.pvt, y: c.pvtEl, label: "PVT" },
                ...(c.turn ? [{ x: c.turn.st, y: c.turn.el, label: crest ? t.highShort : t.lowShort, color: "#22c55e" }] : []),
              ]}
              xLabel={`${t.stationAxis} (${u})`}
              yLabel={`${t.elev} (${u})`}
              exportName="vertical-curve"
            />
          </Panel>

          <ResultTable
            head={[t.stationCol, "x", t.tangentEl, t.offsetCol, t.curveEl]}
            rows={c.table.map((r) => [`${station(r.st, u)}${r.x === 0 ? " PVC" : r.x === c.L ? " PVT" : ""}`, fx(r.x, 2), fx(r.tangent, 3), fx(r.offset, 4), fx(r.el, 3)])}
          />

          <Working title={t.working} lines={lines} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
