"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, fmtEng } from "./eng-plot";
import { type Col, CodeNote, NumIn, ResultTable, type Row, RowsEditor, Working, mkRows, num } from "./_eng-civil-industrial/ui";
import { type Beam, type PointLoad, type Qty, envelope, ilArea, ilPoints, ordinate, trainExtreme, udlExtreme } from "./_eng-civil-industrial/influence";

const PRESETS: Record<string, { L: number; xA: number; xB: number; x: number }> = {
  simple: { L: 20, xA: 0, xB: 20, x: 8 },
  overhangBoth: { L: 24, xA: 3, xB: 21, x: 12 },
  overhangRight: { L: 16, xA: 0, xB: 12, x: 6 },
};

export default function InfluenceLineDiagram({ t }: ToolProps) {
  const [preset, setPreset] = useState("simple");
  const [L, setL] = useState(20);
  const [xA, setXA] = useState(0);
  const [xB, setXB] = useState(20);
  const [x, setX] = useState(8);
  const [q, setQ] = useState<Qty>("M");
  const cols: Col[] = [
    { key: "P", label: `P (kN)` },
    { key: "o", label: t.offset },
  ];
  const [rows, setRows] = useState<Row[]>(() => mkRows(cols, [[35, 0], [145, 4.3], [145, 8.6]]));
  const [w, setW] = useState(9.3);
  const [len, setLen] = useState(0);

  const applyPreset = (p: string) => {
    setPreset(p);
    const v = PRESETS[p];
    setL(v.L);
    setXA(v.xA);
    setXB(v.xB);
    setX(v.x);
  };

  const beam: Beam = { L, xA, xB };
  const valid = L > 0 && xA >= 0 && xB <= L && xB > xA && x >= 0 && x <= L;
  const loads: PointLoad[] = rows
    .map((r) => ({ P: num(r, "P"), offset: num(r, "o") }))
    .filter((l) => Number.isFinite(l.P) && Number.isFinite(l.offset) && l.offset >= 0);

  const res = useMemo(() => {
    if (!valid) return null;
    const pts = ilPoints(beam, q, x);
    const tMax = loads.length ? trainExtreme(beam, q, x, loads, 1) : null;
    const tMin = loads.length ? trainExtreme(beam, q, x, loads, -1) : null;
    const uMax = w ? udlExtreme(beam, q, x, w, len, 1) : null;
    const uMin = w ? udlExtreme(beam, q, x, w, len, -1) : null;
    const env = envelope(beam, loads, w, len, 160);
    let absM = env[0], absMn = env[0];
    for (const e of env) {
      if (e.Mmax > absM.Mmax) absM = e;
      if (e.Mmin < absMn.Mmin) absMn = e;
    }
    return { pts, tMax, tMin, uMax, uMin, env, absM, absMn };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, xA, xB, x, q, rows, w, len, valid]);

  const unit = q === "M" ? "kN·m" : "kN";
  const ordUnit = q === "M" ? "m" : "";
  const qOpts = [
    { value: "M" as Qty, label: t.moment },
    { value: "V" as Qty, label: t.shear },
    { value: "RA" as Qty, label: "RA" },
    { value: "RB" as Qty, label: "RB" },
  ];
  const presetOpts = Object.keys(PRESETS).map((k) => ({ value: k, label: t["preset_" + k] }));
  const loadPos = (lead: number, rev: boolean) => loads.map((l) => (rev ? lead - l.offset : lead + l.offset));
  const total = (a: number, b: number) => a + b;
  const maxVal = res ? total(res.tMax?.value ?? 0, res.uMax?.value ?? 0) : 0;
  const minVal = res ? total(res.tMin?.value ?? 0, res.uMin?.value ?? 0) : 0;

  const qName = q === "M" ? fmt(t.momentAt, { x }) : q === "V" ? fmt(t.shearAt, { x }) : q === "RA" ? fmt(t.reactionAt, { x: xA }) : fmt(t.reactionAt, { x: xB });

  const steps = useMemo(() => {
    if (!res || !valid) return [] as string[];
    const n = (v: number) => fmtEng(v);
    const span = xB - xA;
    const lines: string[] = ["# " + t.stepIl];
    lines.push(`RA(s) = (${n(xB)} - s) / ${n(span)},   RB(s) = (s - ${n(xA)}) / ${n(span)}`);
    if (q === "V") lines.push(`V(s) = Σ ${t.reactionsLeft} - 1·[s < ${n(x)}]`);
    if (q === "M") lines.push(`M(s) = Σ R·(${n(x)} - x_R) ${t.leftOf} - 1·(${n(x)} - s)·[s < ${n(x)}]`);
    const key = [...new Set([0, xA, xB, x, L])].sort((a, b) => a - b);
    lines.push(key.map((s) => `y(${n(s)}) = ${n(ordinate(beam, q, x, s))}`).join(",   "));
    for (const [label, r] of [[t.maxPos, res.tMax], [t.maxNeg, res.tMin]] as const) {
      if (!r || !loads.length) continue;
      lines.push("# " + fmt(t.stepTrain, { which: label }));
      const pos = loadPos(r.lead, r.reversed);
      const terms = loads.map((l, i) => (Number.isFinite(r.ordinates[i]) ? `${n(l.P)} × ${n(r.ordinates[i])}` : null)).filter(Boolean);
      lines.push(`${t.positions}: ${pos.map((p) => n(p)).join(", ")} m${r.reversed ? " (" + t.reversed + ")" : ""}`);
      lines.push(`Σ P·y = ${terms.join(" + ") || "0"} = ${n(r.value)} ${unit}`);
    }
    if (w) {
      lines.push("# " + t.stepUdl);
      for (const [label, r] of [[t.maxPos, res.uMax], [t.maxNeg, res.uMin]] as const) {
        if (!r) continue;
        const A = ilArea(beam, q, x, r.start, r.end);
        lines.push(`${label}: w × ${t.area}(${n(r.start)} .. ${n(r.end)}) = ${n(w)} × ${n(len > 0 ? A : r.value / w)} = ${n(r.value)} ${unit}`);
      }
    }
    return lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res, t, q, x]);

  const overlay = (r: { lead: number; reversed: boolean } | null, u: { start: number; end: number } | null) =>
    function Ov(s: { x: (v: number) => number; y: (v: number) => number; inner: { left: number; top: number; width: number; height: number } }) {
      return (
        <g>
          <defs>
            <marker id="il-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#ef4444" />
            </marker>
          </defs>
          {u && u.end > u.start && <rect x={s.x(u.start)} y={s.inner.top + 2} width={s.x(u.end) - s.x(u.start)} height={8} fill="#0ea5e9" opacity={0.35} />}
          {r &&
            loadPos(r.lead, r.reversed).map((p, i) =>
              p >= -1e-9 && p <= L + 1e-9 ? (
                <g key={i}>
                  <line x1={s.x(p)} x2={s.x(p)} y1={s.inner.top + 12} y2={s.inner.top + 34} stroke="#ef4444" strokeWidth={1.8} markerEnd="url(#il-ar)" />
                  <text x={s.x(p) + 3} y={s.inner.top + 22} fontSize="10" fill="#ef4444">
                    {fmtEng(loads[i].P)}
                  </text>
                </g>
              ) : null,
            )}
        </g>
      );
    };

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select label={t.beamType} value={preset} onChange={applyPreset} options={presetOpts} />
        </div>
        <Segmented value={q} onChange={setQ} options={qOpts} label={t.quantity} showLabel />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.beam}</h3>
          <div className="grid grid-cols-2 gap-3">
            <NumIn label={t.length} value={L} onChange={setL} unit="m" min={0} />
            <NumIn label={t.section} value={x} onChange={setX} unit="m" min={0} max={L} />
            <NumIn label={t.supportA} value={xA} onChange={setXA} unit="m" min={0} />
            <NumIn label={t.supportB} value={xB} onChange={setXB} unit="m" min={0} />
          </div>
          {!valid && <p className="text-sm text-semantic-error">{t.errGeometry}</p>}
          <h3 className="pt-1 text-sm font-semibold text-text-primary">{t.udl}</h3>
          <div className="grid grid-cols-2 gap-3">
            <NumIn label="w" value={w} onChange={setW} unit="kN/m" />
            <NumIn label={t.udlLength} value={len} onChange={setLen} unit="m" min={0} hint={t.udlLengthHint} />
          </div>
        </Panel>
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.train}</h3>
          <RowsEditor cols={cols} rows={rows} onChange={setRows} addLabel={t.addLoad} removeLabel={t.remove} rowLabel={t.load} minRows={0} />
          <p className="text-xs text-text-tertiary">{t.trainHint}</p>
        </Panel>
      </div>

      {res && (
        <>
          <Stats>
            <Stat live label={t.maxPos} value={`${fmtEng(maxVal)} ${unit}`} hint={qName} />
            <Stat label={t.maxNeg} value={`${fmtEng(minVal)} ${unit}`} hint={qName} />
            <Stat label={t.absMax} value={`${fmtEng(res.absM.Mmax)} kN·m`} hint={`x = ${fmtEng(res.absM.x)} m`} />
            <Stat label={t.absMin} value={`${fmtEng(res.absMn.Mmin)} kN·m`} hint={`x = ${fmtEng(res.absMn.x)} m`} />
          </Stats>

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{fmt(t.ilTitle, { q: qName })}</h3>
            <Plot
              height={260}
              xDomain={[0, L]}
              series={[{ points: res.pts, area: true }]}
              xLabel="s (m)"
              yLabel={`${t.ordinate}${ordUnit ? ` (${ordUnit})` : ""}`}
              exportName="influence-line"
              vLines={[{ value: xA, label: "A" }, { value: xB, label: "B" }, ...(q === "M" || q === "V" ? [{ value: x, label: "x" }] : [])]}
              overlay={overlay(res.tMax, res.uMax)}
            />
            <p className="text-xs text-text-tertiary">{t.critical}</p>
            {res.tMax && (
              <ResultTable
                head={[t.load, "P (kN)", `s (m)`, t.ordinate, `P·y (${unit})`]}
                rows={loads.map((l, i) => {
                  const s = loadPos(res.tMax!.lead, res.tMax!.reversed)[i];
                  const y = res.tMax!.ordinates[i];
                  return [String(i + 1), fmtEng(l.P), Number.isFinite(y) ? fmtEng(s) : t.offBeam, Number.isFinite(y) ? fmtEng(y) : "-", Number.isFinite(y) ? fmtEng(l.P * y) : "-"];
                })}
              />
            )}
          </Panel>

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.envM}</h3>
            <Plot
              height={220}
              xDomain={[0, L]}
              series={[
                { points: res.env.map((e) => [e.x, e.Mmax] as [number, number]), label: t.maxPos, area: true },
                { points: res.env.map((e) => [e.x, e.Mmin] as [number, number]), label: t.maxNeg, color: "#ef4444", area: true },
              ]}
              yLabel="M (kN·m)"
              exportName="moment-envelope"
              markers={[{ x: res.absM.x, y: res.absM.Mmax, label: fmtEng(res.absM.Mmax) }]}
            />
            <h3 className="pt-2 text-sm font-semibold text-text-primary">{t.envV}</h3>
            <Plot
              height={220}
              xDomain={[0, L]}
              series={[
                { points: res.env.map((e) => [e.x, e.Vmax] as [number, number]), label: t.maxPos, color: "#0ea5e9", area: true },
                { points: res.env.map((e) => [e.x, e.Vmin] as [number, number]), label: t.maxNeg, color: "#a855f7", area: true },
              ]}
              yLabel="V (kN)"
              xLabel="x (m)"
              exportName="shear-envelope"
            />
          </Panel>

          <Working title={t.working} lines={steps} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
