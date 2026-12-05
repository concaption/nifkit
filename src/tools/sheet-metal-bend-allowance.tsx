"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Diagram, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, RowsEditor, type Col, type Row, Working, fx, mkRows, num } from "./_eng-civil-industrial/ui";
import { type Bend, type DimMode, flatLength, kFromTest, kGuide } from "./_eng-civil-industrial/sheetmetal";

type Unit = "mm" | "in";
type AngleMode = "bend" | "included";

export default function SheetMetalBendAllowance({ t }: ToolProps) {
  const [unit, setUnit] = useState<Unit>("mm");
  const [mode, setMode] = useState<DimMode>("outside");
  const [angleMode, setAngleMode] = useState<AngleMode>("bend");
  const [T, setT] = useState(2);
  const [K, setK] = useState(0.33);
  const [width, setWidth] = useState(50);
  const cols: Col[] = [
    { key: "len", label: t.flangeLen },
    { key: "ang", label: t.angleNext, placeholder: "-" },
    { key: "r", label: t.radiusNext, placeholder: "-" },
  ];
  const [rows, setRows] = useState<Row[]>(() =>
    mkRows(cols, [
      [40, 90, 2],
      [60, 90, 2],
      [40, "", ""],
    ]),
  );
  // K-factor from a test bend.
  const [tl1, setTl1] = useState(50);
  const [tl2, setTl2] = useState(50);
  const [tFlat, setTFlat] = useState(96.2);
  const [tR, setTR] = useState(2);
  const [tA, setTA] = useState(90);

  const u = unit;
  const dp = unit === "mm" ? 3 : 4;

  const calc = useMemo(() => {
    const legs = rows.map((r) => num(r, "len"));
    if (legs.length < 1 || legs.some((v) => !(v >= 0))) return { error: t.errLegs };
    const bends: (Bend & { sign: number })[] = [];
    for (let i = 0; i < rows.length - 1; i++) {
      const a0 = num(rows[i], "ang"), R = num(rows[i], "r");
      if (!Number.isFinite(a0) || !(R >= 0)) return { error: fmt(t.errBend, { n: i + 1 }) };
      const sign = a0 < 0 ? -1 : 1;
      const a = angleMode === "bend" ? Math.abs(a0) : 180 - Math.abs(a0);
      if (!(a > 0 && a < 180)) return { error: t.errAngle };
      bends.push({ angle: a, R, sign });
    }
    if (!(T > 0) || !(K >= 0 && K <= 1)) return { error: t.errTK };
    const r = flatLength(T, K, legs, bends, mode);
    if (r.straight.some((s) => s < -1e-9)) return { error: t.errShort };
    return { r, bends, legs };
  }, [rows, T, K, mode, angleMode, t]);

  const ok = "error" in calc ? null : calc;
  const err = "error" in calc ? calc.error : null;
  const test = kFromTest(T, tR, tA, tl1, tl2, tFlat);

  // Profile (mid-surface) drawing.
  const profile = useMemo(() => {
    if (!ok) return null;
    const pts: [number, number][] = [[0, 0]];
    let x = 0, y = 0, h = 0;
    const lines: [number, number][][] = [];
    ok.r.straight.forEach((s, i) => {
      x += s * Math.cos(h);
      y += s * Math.sin(h);
      pts.push([x, y]);
      const b = ok.bends[i];
      if (!b) return;
      const rm = b.R + T / 2;
      const turn = (b.angle * Math.PI) / 180 * b.sign;
      // Centre of the arc is perpendicular to the heading, on the side of the turn.
      const cx = x - Math.sin(h) * rm * b.sign, cy = y + Math.cos(h) * rm * b.sign;
      const a0 = Math.atan2(y - cy, x - cx);
      const seg = Math.max(4, Math.ceil(Math.abs(b.angle) / 6));
      for (let k = 1; k <= seg; k++) {
        const a = a0 + (turn * k) / seg;
        pts.push([cx + rm * Math.cos(a), cy + rm * Math.sin(a)]);
      }
      [x, y] = pts[pts.length - 1];
      h += turn;
    });
    lines.push(pts);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const W = 640, H = 240, pad = 24;
    const sc = Math.min((W - 2 * pad) / Math.max(maxX - minX, 1e-9), (H - 2 * pad) / Math.max(maxY - minY, 1e-9));
    const ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2;
    const d = pts.map((p, i) => `${i ? "L" : "M"}${(ox + (p[0] - minX) * sc).toFixed(2)},${(H - oy - (p[1] - minY) * sc).toFixed(2)}`).join("");
    return { d, sw: Math.max(1.5, T * sc), W, H };
  }, [ok, T]);

  const working = useMemo(() => {
    if (!ok) return [] as string[];
    const n = (v: number) => fx(v, dp);
    const L: string[] = [];
    ok.r.bends.forEach((b, i) => {
      L.push(`# ${fmt(t.bendN, { n: i + 1 })}: θ = ${fx(b.angle, 2)}°, R = ${n(b.R)}, T = ${n(T)}, K = ${fx(K, 3)}`);
      L.push(`BA = π/180 × θ × (R + K·T) = ${fx((b.angle * Math.PI) / 180, 5)} × (${n(b.R)} + ${fx(K, 3)} × ${n(T)}) = ${n(b.BA)} ${u}`);
      L.push(`OSSB = tan(θ/2) × (R + T) = ${fx(Math.tan((b.angle * Math.PI) / 360), 5)} × ${n(b.R + T)} = ${n(b.OSSB)} ${u}`);
      L.push(`BD = 2·OSSB - BA = ${n(2 * b.OSSB)} - ${n(b.BA)} = ${n(b.BD)} ${u}`);
    });
    L.push("# " + t.flatLength);
    const sum = ok.legs.reduce((s, v) => s + v, 0);
    if (mode === "outside") L.push(`L = Σ ${t.outsideLegs} - Σ BD = ${n(sum)} - ${n(ok.r.bends.reduce((s, b) => s + b.BD, 0))} = ${n(ok.r.flat)} ${u}`);
    else if (mode === "inside") L.push(`L = Σ ${t.insideLegs} - Σ (2·ISSB - BA) = ${n(sum)} - ${n(ok.r.bends.reduce((s, b) => s + 2 * b.ISSB - b.BA, 0))} = ${n(ok.r.flat)} ${u}`);
    else L.push(`L = Σ ${t.flatLegs} + Σ BA = ${n(sum)} + ${n(ok.r.bends.reduce((s, b) => s + b.BA, 0))} = ${n(ok.r.flat)} ${u}`);
    return L;
  }, [ok, T, K, mode, dp, u, t]);

  const kOpts = [
    { value: "0.33", label: t.k033 },
    { value: "0.4", label: t.k040 },
    { value: "0.4475", label: t.k0447 },
    { value: "0.5", label: t.k050 },
  ];

  // Flat pattern drawing.
  const FW = 640, FH = 200, fpad = 30;
  const flat = ok ? ok.r.flat : 1;
  const fsc = Math.min((FW - 2 * fpad) / flat, (FH - 60) / Math.max(width, 1e-9));
  const fx0 = (FW - flat * fsc) / 2, fy0 = 24;
  const fh = width * fsc;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={unit}
          onChange={setUnit}
          options={[
            { value: "mm", label: "mm" },
            { value: "in", label: "in" },
          ]}
          label={t.units}
          showLabel
        />
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "outside", label: t.dOutside },
            { value: "inside", label: t.dInside },
            { value: "tangent", label: t.dTangent },
          ]}
          label={t.dimensions}
          showLabel
        />
        <Segmented
          value={angleMode}
          onChange={setAngleMode}
          options={[
            { value: "bend", label: t.aBend },
            { value: "included", label: t.aIncluded },
          ]}
          label={t.angleIs}
          showLabel
        />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.material}</h3>
          <div className="grid grid-cols-2 gap-3">
            <NumIn label={t.thickness} value={T} onChange={setT} unit={u} min={0} />
            <NumIn label={t.kFactor} value={K} onChange={setK} min={0} max={1} hint={fmt(t.kGuideHint, { k: fx(kGuide(ok?.bends[0]?.R ?? T, T), 2) })} />
            <div className="col-span-2">
              <Select label={t.kPreset} value={kOpts.find((o) => Number(o.value) === K)?.value ?? ""} placeholder={t.custom} onChange={(v) => setK(Number(v))} options={kOpts} />
            </div>
            <NumIn label={t.partWidth} value={width} onChange={setWidth} unit={u} min={0} hint={t.partWidthHint} />
          </div>
        </Panel>
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.flanges}</h3>
          <RowsEditor cols={cols} rows={rows} onChange={setRows} addLabel={t.addFlange} removeLabel={t.removeFlange} rowLabel={t.flange} />
          <p className="text-xs text-text-tertiary">{t.flangeHint}</p>
        </Panel>
      </div>

      <ErrorText msg={err} />

      {ok && (
        <>
          <Stats>
            <Stat label={t.flatLength} value={`${fx(ok.r.flat, dp)} ${u}`} />
            <Stat label={t.totalBA} value={`${fx(ok.r.bends.reduce((s, b) => s + b.BA, 0), dp)} ${u}`} />
            <Stat label={t.totalBD} value={`${fx(ok.r.bends.reduce((s, b) => s + b.BD, 0), dp)} ${u}`} />
            <Stat label={t.blank} value={`${fx(ok.r.flat, dp)} × ${fx(width, dp)} ${u}`} />
          </Stats>

          {ok.r.bends.length > 0 && (
            <ResultTable
              head={[t.bend, "θ", "R", "BA", "OSSB", "BD", t.neutralR, t.bendLine]}
              rows={ok.r.bends.map((b, i) => [String(i + 1), `${fx(b.angle, 2)}°`, fx(b.R, dp), fx(b.BA, dp), fx(b.OSSB, dp), fx(b.BD, dp), fx(b.neutralR, dp), fx(ok.r.lines[i].centre, dp)])}
            />
          )}

          <Panel className="space-y-3">
            <h3 className="text-sm font-semibold text-text-primary">{t.profile}</h3>
            {profile && (
              <Diagram width={profile.W} height={profile.H} ariaLabel={t.profile} exportName="bent-profile">
                <path d={profile.d} fill="none" stroke="var(--color-brand-primary)" strokeOpacity={0.85} strokeWidth={profile.sw} strokeLinejoin="round" />
              </Diagram>
            )}
            <h3 className="pt-2 text-sm font-semibold text-text-primary">{t.flatPattern}</h3>
            <Diagram width={FW} height={FH} ariaLabel={t.flatPattern} exportName="flat-pattern">
              <rect x={fx0} y={fy0} width={flat * fsc} height={fh} fill="var(--color-surface-section)" stroke="var(--color-text-primary)" strokeWidth={1.4} />
              {ok.r.lines.map((l, i) => (
                <g key={i}>
                  <rect x={fx0 + l.start * fsc} y={fy0} width={Math.max(0.5, (l.end - l.start) * fsc)} height={fh} fill="var(--color-brand-primary)" opacity={0.15} />
                  <line x1={fx0 + l.centre * fsc} x2={fx0 + l.centre * fsc} y1={fy0 - 6} y2={fy0 + fh + 6} stroke="var(--color-brand-primary)" strokeDasharray="6 3" />
                  <text x={fx0 + l.centre * fsc} y={fy0 + fh + 20} textAnchor="middle" fontSize="11" fill="var(--color-text-secondary)">
                    {fmtEng(l.centre)}
                  </text>
                </g>
              ))}
              <line x1={fx0} x2={fx0 + flat * fsc} y1={FH - 14} y2={FH - 14} stroke="var(--color-text-tertiary)" />
              <text x={fx0 + (flat * fsc) / 2} y={FH - 18} textAnchor="middle" fontSize="12" fill="var(--color-text-primary)">
                {`${fx(flat, dp)} ${u}`}
              </text>
            </Diagram>
            <p className="text-xs text-text-tertiary">{t.flatHint}</p>
          </Panel>

          <Working title={t.working} lines={working} />
        </>
      )}

      <Panel className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">{t.testTitle}</h3>
        <p className="text-xs text-text-tertiary">{t.testHint}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <NumIn label={t.testLeg1} value={tl1} onChange={setTl1} unit={u} min={0} />
          <NumIn label={t.testLeg2} value={tl2} onChange={setTl2} unit={u} min={0} />
          <NumIn label={t.testFlat} value={tFlat} onChange={setTFlat} unit={u} min={0} />
          <NumIn label={t.testR} value={tR} onChange={setTR} unit={u} min={0} />
          <NumIn label={t.testAngle} value={tA} onChange={setTA} unit="°" min={1} max={179} />
        </div>
        <Stats>
          <Stat label={t.kFactor} value={Number.isFinite(test.K) ? fx(test.K, 4) : "-"} hint={test.K < 0 || test.K > 0.5 ? t.kOdd : undefined} />
          <Stat label="BD" value={`${fx(test.BD, dp)} ${u}`} />
          <Stat label="BA" value={`${fx(test.BA, dp)} ${u}`} />
        </Stats>
      </Panel>
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
