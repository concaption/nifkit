"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, RowsEditor, Working, mkRows, num, type Col, type Row } from "./_eng-civil-industrial/ui";
import { type SievePt, aLine, classifyAASHTO, classifyUSCS, gradation, uLine } from "./_eng-civil-industrial/soil";

type Mode = "pass" | "mass";
type Preset = { rows: (string | number)[][]; ll: number; pl: number; np: boolean; organic?: boolean };

const STD: [string, number][] = [
  ["37.5 mm", 37.5],
  ["19 mm", 19],
  ["9.5 mm", 9.5],
  ["No. 4", 4.75],
  ["No. 10", 2],
  ["No. 20", 0.85],
  ["No. 40", 0.425],
  ["No. 60", 0.25],
  ["No. 100", 0.15],
  ["No. 200", 0.075],
];
const withPass = (p: number[]) => STD.map(([n, s], i) => [n, s, p[i]]);

const PRESETS: Record<string, Preset> = {
  clayeySand: { rows: withPass([100, 100, 92, 70, 62, 55, 48, 41, 35, 30]), ll: 33, pl: 21, np: false },
  wellSand: { rows: withPass([100, 100, 100, 95, 70, 50, 27, 15, 10, 3]), ll: 0, pl: 0, np: true },
  leanClay: { rows: withPass([100, 100, 100, 100, 98, 96, 94, 90, 85, 80]), ll: 45, pl: 25, np: false },
  dualGravel: { rows: withPass([88, 70, 54, 40, 30, 22, 15, 12, 10, 8]), ll: 30, pl: 28, np: false },
  fatClay: { rows: withPass([100, 100, 100, 100, 100, 100, 100, 97, 92, 86]), ll: 70, pl: 38, np: false },
};

export default function SoilClassification({ t }: ToolProps) {
  const cols: Col[] = [
    { key: "name", label: t.sieve, text: true, width: "min-w-24" },
    { key: "size", label: t.sizeMm, width: "min-w-20" },
    { key: "v", label: t.colPass, width: "min-w-20" },
  ];
  const colsMass: Col[] = [cols[0], cols[1], { key: "v", label: t.colMass, width: "min-w-20" }];
  const [preset, setPreset] = useState("clayeySand");
  const [mode, setMode] = useState<Mode>("pass");
  const [rows, setRows] = useState<Row[]>(() => mkRows(cols, PRESETS.clayeySand.rows));
  const [pan, setPan] = useState(0);
  const [ll, setLl] = useState(33);
  const [pl, setPl] = useState(21);
  const [np, setNp] = useState(false);
  const [organic, setOrganic] = useState(false);

  const applyPreset = (k: string) => {
    const p = PRESETS[k];
    setPreset(k);
    setMode("pass");
    setRows(mkRows(cols, p.rows));
    setLl(p.ll);
    setPl(p.pl);
    setNp(p.np);
    setOrganic(!!p.organic);
  };

  // Switching input mode converts the current values (1000 g sample) so the example keeps working.
  const switchMode = (m: Mode) => {
    if (m === mode) return;
    const sorted = [...rows].sort((a, b) => num(b, "size") - num(a, "size"));
    if (m === "mass") {
      let prev = 100;
      const out = sorted.map((r) => {
        const p = num(r, "v");
        const ret = Number.isFinite(p) ? Math.max(0, (prev - p) * 10) : NaN;
        if (Number.isFinite(p)) prev = p;
        return { ...r, v: Number.isFinite(ret) ? String(+ret.toFixed(2)) : "" };
      });
      setPan(+(prev * 10).toFixed(2));
      setRows(out);
    } else if (!("err" in calc)) {
      setRows(sorted.map((r) => {
        const pt = calc.pts.find((p) => p.size === num(r, "size"));
        return { ...r, v: pt ? String(+pt.pass.toFixed(2)) : "" };
      }));
    }
    setMode(m);
  };

  const calc = useMemo(() => {
    const good = rows.map((r) => ({ name: r.name, size: num(r, "size"), v: num(r, "v") })).filter((r) => r.size > 0 && Number.isFinite(r.v));
    good.sort((a, b) => b.size - a.size);
    let pts: SievePt[];
    let total = NaN;
    if (mode === "mass") {
      total = good.reduce((s, r) => s + r.v, 0) + pan;
      let cum = 0;
      pts = good.map((r) => {
        cum += r.v;
        return { size: r.size, pass: total > 0 ? 100 - (100 * cum) / total : NaN };
      });
    } else pts = good.map((r) => ({ size: r.size, pass: r.v }));
    if (pts.length < 2) return { err: t.errSieves } as const;
    if (pts.some((p, i) => p.pass < -1e-9 || p.pass > 100 + 1e-9 || (i > 0 && p.pass > pts[i - 1].pass + 1e-9))) return { err: t.errMonotonic } as const;
    if (Math.min(...pts.map((p) => p.size)) > 0.075 + 1e-9) return { err: t.errNo200 } as const;
    const g = gradation(pts);
    const plast = { ll, pl, np, organic };
    if (!np && pl > ll) return { err: t.errPlastic } as const;
    const u = classifyUSCS(g, plast);
    const a = classifyAASHTO(g, plast);
    if (!u.ok) return { err: t.errD10 } as const;
    return { pts, g, u, a, total, good } as const;
  }, [rows, mode, pan, ll, pl, np, organic, t]);

  const presetOpts = Object.keys(PRESETS).map((k) => ({ value: k, label: t["preset_" + k] ?? k }));
  const pi = np ? 0 : Math.max(0, ll - pl);
  const n = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : "-");

  const working = useMemo(() => {
    if ("err" in calc) return [];
    const { g, u, a } = calc;
    const L: string[] = [];
    L.push("# " + t.wGradation);
    L.push(`${t.gravel} = 100 - P(4.75) = 100 - ${n(g.p4750)} = ${n(g.gravel)} %`);
    L.push(`${t.sand} = P(4.75) - P(0.075) = ${n(g.p4750)} - ${n(g.p75)} = ${n(g.sand)} %`);
    L.push(`${t.fines} = P(0.075) = ${n(g.p75)} %`);
    L.push(`D10 = ${fmtEng(g.d10)} mm, D30 = ${fmtEng(g.d30)} mm, D60 = ${fmtEng(g.d60)} mm  (${t.wLogInterp})`);
    L.push(`Cu = D60 / D10 = ${fmtEng(g.d60)} / ${fmtEng(g.d10)} = ${n(g.cu)}`);
    L.push(`Cc = D30² / (D10 · D60) = ${fmtEng(g.d30)}² / (${fmtEng(g.d10)} · ${fmtEng(g.d60)}) = ${n(g.cc)}`);
    L.push("# " + t.wPlasticity);
    L.push(np ? `PI = 0 (${t.np})` : `PI = LL - PL = ${ll} - ${pl} = ${n(pi, 1)}`);
    L.push(`${t.aLine}: PI = 0.73 (LL - 20) = 0.73 × (${ll} - 20) = ${n(aLine(ll))}  -> ${pi >= aLine(ll) ? t.above : t.below}`);
    L.push("# USCS");
    if (g.fines >= 50) L.push(fmt(t.wFine, { f: n(g.fines, 1) }));
    else {
      L.push(fmt(t.wCoarse, { f: n(g.fines, 1) }));
      L.push(g.gravel > g.sand ? fmt(t.wGravelly, { g: n(g.gravel, 1), s: n(g.sand, 1) }) : fmt(t.wSandy, { g: n(g.gravel, 1), s: n(g.sand, 1) }));
      if (g.fines <= 12) L.push(fmt(t.wGrading, { cu: n(g.cu), min: g.gravel > g.sand ? 4 : 6, cc: n(g.cc) }));
      if (g.fines >= 5 && g.fines <= 12) L.push(t.wDual);
    }
    L.push(`=> ${u.symbol}: ${u.name}`);
    L.push("# AASHTO");
    L.push(`P(No.10) = ${n(g.p2000, 1)} %, P(No.40) = ${n(g.p425, 1)} %, P(No.200) = ${n(g.p75, 1)} %, LL = ${np ? "-" : ll}, PI = ${n(pi, 1)}`);
    L.push(t.wElimination);
    if (/^A-2-[67]$/.test(a.group)) L.push(`GI = 0.01 (F - 15)(PI - 10) = 0.01 × (${n(g.p75, 1)} - 15) × (${n(pi, 1)} - 10)`);
    else if (/^A-[4-7]/.test(a.group)) L.push(`GI = (F - 35)[0.2 + 0.005 (LL - 40)] + 0.01 (F - 15)(PI - 10) = (${n(g.p75, 1)} - 35)[0.2 + 0.005 × (${ll} - 40)] + 0.01 × (${n(g.p75, 1)} - 15) × (${n(pi, 1)} - 10)`);
    else L.push(`GI = 0 (${a.group})`);
    L.push(`=> ${a.label}`);
    return L;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc, t, ll, pl, np]);

  const ok = "err" in calc ? null : calc;
  const llMax = Math.max(100, ll + 10);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select label={t.example} value={preset} onChange={applyPreset} options={presetOpts} />
        </div>
        <Segmented
          value={mode}
          onChange={switchMode}
          label={t.inputAs}
          showLabel
          options={[
            { value: "pass", label: t.modePass },
            { value: "mass", label: t.modeMass },
          ]}
        />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.sieveData}</h3>
          <RowsEditor cols={mode === "pass" ? cols : colsMass} rows={rows} onChange={setRows} addLabel={t.addSieve} removeLabel={t.removeRow} rowLabel={t.row} minRows={2} />
          {mode === "mass" && <NumIn className="max-w-48" label={t.pan} value={pan} onChange={setPan} unit="g" min={0} hint={ok && Number.isFinite(ok.total) ? fmt(t.totalMass, { m: fmtEng(ok.total) }) : undefined} />}
          <p className="text-xs text-text-tertiary">{t.sieveHint}</p>
        </Panel>
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.atterberg}</h3>
          <div className="grid grid-cols-2 gap-3">
            <NumIn label={t.ll} value={ll} onChange={setLl} unit="%" min={0} />
            <NumIn label={t.pl} value={pl} onChange={setPl} unit="%" min={0} />
          </div>
          <div className="flex flex-wrap gap-x-6">
            <Check label={t.np} v={np} set={setNp} />
            <Check label={t.organic} v={organic} set={setOrganic} />
          </div>
          <p className="text-xs text-text-tertiary">{fmt(t.piIs, { pi: n(pi, 1) })}</p>
        </Panel>
      </div>

      <ErrorText msg={"err" in calc ? calc.err : null} />

      {ok && (
        <>
          <Stats>
            <Stat label={t.uscs} value={ok.u.symbol} hint={ok.u.name} live />
            <Stat label={t.aashto} value={ok.a.label} hint={/^A-[123]/.test(ok.a.group) ? t.ratingGood : t.ratingPoor} />
            <Stat label={t.composition} value={`${n(ok.g.gravel, 1)} / ${n(ok.g.sand, 1)} / ${n(ok.g.fines, 1)}`} hint={t.compositionHint} />
            <Stat label="Cu / Cc" value={`${n(ok.g.cu)} / ${n(ok.g.cc)}`} hint={`D10 ${fmtEng(ok.g.d10)} · D30 ${fmtEng(ok.g.d30)} · D60 ${fmtEng(ok.g.d60)} mm`} />
          </Stats>

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.gradationCurve}</h3>
            <Plot
              height={300}
              xLog
              xDomain={[Math.min(0.05, ...ok.pts.map((p) => p.size)), Math.max(10, ...ok.pts.map((p) => p.size))]}
              yDomain={[0, 100]}
              series={[{ points: ok.pts.map((p) => [p.size, p.pass]), label: t.passing }, { points: ok.pts.map((p) => [p.size, p.pass]), dots: true }]}
              markers={[
                { x: ok.g.d10, y: 10, label: "D10" },
                { x: ok.g.d30, y: 30, label: "D30" },
                { x: ok.g.d60, y: 60, label: "D60" },
              ].filter((m) => Number.isFinite(m.x))}
              vLines={[
                { value: 4.75, label: "No. 4" },
                { value: 0.075, label: "No. 200" },
              ]}
              legend={false}
              xLabel={t.sizeMm}
              yLabel={t.colPass}
              exportName="gradation-curve"
            />
          </Panel>

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.plasticityChart}</h3>
            <Plot
              height={300}
              xDomain={[0, llMax]}
              yDomain={[0, Math.max(60, pi + 10)]}
              series={[
                { points: [[20, 0], [llMax, aLine(llMax)]], label: t.aLine, color: "var(--color-text-primary)" },
                { points: [[16, uLine(16)], [llMax, uLine(llMax)]], label: t.uLine, dashed: true, color: "#ef4444" },
                { points: [[8 + 4 / 0.9, 4], [20 + 4 / 0.73, 4]], color: "#64748b", dashed: true },
                { points: [[8 + 7 / 0.9, 7], [20 + 7 / 0.73, 7]], color: "#64748b", dashed: true },
              ]}
              vLines={[{ value: 50, label: "LL = 50" }]}
              markers={np ? [] : [{ x: ll, y: pi, label: ok.u.coarse ? ok.u.symbol.split("-").pop() : ok.u.symbol }]}
              xLabel={`${t.ll} (%)`}
              yLabel={`PI (%)`}
              exportName="plasticity-chart"
              overlay={(s) => (
                <g fontSize="11" fill="var(--color-text-tertiary)">
                  <text x={s.x(30)} y={s.y(aLine(30) + 7)}>CL / OL</text>
                  <text x={s.x(70)} y={s.y(aLine(70) + 10)}>CH / OH</text>
                  <text x={s.x(35)} y={s.y(aLine(35) - 6)}>ML / OL</text>
                  <text x={s.x(75)} y={s.y(aLine(75) - 12)}>MH / OH</text>
                  <text x={s.x(13)} y={s.y(5)}>CL-ML</text>
                </g>
              )}
            />
          </Panel>

          <ResultTable head={[t.sieve, t.sizeMm, t.colPass]} rows={ok.pts.map((p, i) => [ok.good[i].name || "-", fmtEng(p.size), p.pass.toFixed(1)])} />

          <Working title={t.working} lines={working} />
        </>
      )}
      <CodeNote>{t.codeNote}</CodeNote>
    </div>
  );
}
