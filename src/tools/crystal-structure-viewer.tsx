"use client";
import { useMemo, useRef, useState } from "react";
import { RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { ExportButtons } from "./eng-plot";
import {
  INFO, PRESETS, STRUCTURES, atoms, cellVolume, directionSegment, dot, edges, planePolygon, reflectionAllowed, siteShares,
  type Site, type Structure, type V3,
} from "./_eng-reference/crystal";

const NA = 6.02214076e23;
const SITE_COLOR: Record<Site, string> = { corner: "var(--color-brand-primary)", face: "#0ea5e9", body: "#22c55e", edge: "#a855f7", interior: "#f59e0b" };
const W = 520, H = 440;
type Size = "small" | "hard";

export default function CrystalStructureViewer({ t }: ToolProps) {
  const [s, setS] = useState<Structure>("bcc");
  const [ca, setCa] = useState<number | null>(1.633);
  const [size, setSize] = useState<Size>("small");
  const [yaw, setYaw] = useState(-35);
  const [pitch, setPitch] = useState(22);
  const [R, setR] = useState<number | null>(0.1241);
  const [A, setA] = useState<number | null>(55.845);
  const [showPlane, setShowPlane] = useState(true);
  const [hkl, setHkl] = useState<[number, number, number]>([1, 1, 0]);
  const [showDir, setShowDir] = useState(true);
  const [uvw, setUvw] = useState<[number, number, number]>([1, 1, 1]);
  const [lambda, setLambda] = useState<number | null>(0.15406);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  const cubic = s !== "hcp";
  const c_a = s === "hcp" ? ca ?? 1.633 : 1;
  const info = INFO[s];

  const geom = useMemo(() => {
    const at = atoms(s, c_a);
    const ed = edges(s, c_a);
    // Centre of the cell, so it rotates about its middle.
    const cen: V3 = cubic ? [0.5, 0.5, 0.5] : [0, 0, c_a / 2];
    return { at, ed, cen };
  }, [s, c_a, cubic]);

  const proj = useMemo(() => {
    const cy = Math.cos((yaw * Math.PI) / 180), sy = Math.sin((yaw * Math.PI) / 180);
    const cp = Math.cos((pitch * Math.PI) / 180), sp = Math.sin((pitch * Math.PI) / 180);
    const span = cubic ? 1.75 : Math.max(2.3, c_a * 1.25);
    const scale = Math.min(W, H) / span;
    return (p: V3) => {
      const x = p[0] - geom.cen[0], y = p[1] - geom.cen[1], z = p[2] - geom.cen[2];
      const x1 = x * cy - y * sy, y1 = x * sy + y * cy; // yaw about z
      const y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp; // pitch about screen x
      return { X: W / 2 + x1 * scale, Y: H / 2 - z2 * scale, depth: y2, scale };
    };
  }, [yaw, pitch, geom, cubic, c_a]);

  const rFrac = 1 / info.aOverR; // R in units of a
  const atomR = size === "hard" ? rFrac : 0.09;
  const apf = (info.n * (4 / 3) * Math.PI * rFrac ** 3) / cellVolume(s, c_a);

  const sorted = geom.at.map((a) => ({ a, q: proj(a.p) })).sort((x, y) => y.q.depth - x.q.depth);
  const poly = cubic && showPlane ? planePolygon(...hkl) : [];
  const dir = cubic && showDir ? directionSegment(...uvw) : null;

  const aNm = R ? R * info.aOverR : null;
  const volNm3 = aNm ? aNm ** 3 * cellVolume(s, c_a) : null;
  const rho = volNm3 && A ? (info.n * A) / (volNm3 * 1e-21 * NA) : null;
  const dSpacing = aNm && cubic && (hkl[0] || hkl[1] || hkl[2]) ? aNm / Math.hypot(...hkl) : null;
  const sinT = dSpacing && lambda ? lambda / (2 * dSpacing) : null;
  const twoTheta = sinT !== null && sinT <= 1 ? (2 * Math.asin(sinT) * 180) / Math.PI : null;
  const allowed = reflectionAllowed(s, ...hkl);
  const angle = (() => {
    const n = Math.hypot(...hkl), m = Math.hypot(...uvw);
    if (!n || !m) return null;
    return (Math.acos(Math.max(-1, Math.min(1, dot(hkl, uvw) / (n * m)))) * 180) / Math.PI;
  })();

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, yaw, pitch };
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const d = drag.current;
    setYaw(d.yaw + (e.clientX - d.x) * 0.6);
    setPitch(Math.max(-89, Math.min(89, d.pitch + (e.clientY - d.y) * 0.6)));
  };
  const onUp = () => (drag.current = null);

  const applyPreset = (el: string) => {
    const p = PRESETS.find((x) => x.el === el);
    if (!p) return;
    setS(p.s);
    setR(p.r);
    setA(p.A);
    if (p.ca) setCa(p.ca);
  };

  const idx = (v: [number, number, number], set: (v: [number, number, number]) => void, label: string) => (
    <div className="grid grid-cols-3 gap-2">
      {[0, 1, 2].map((i) => (
        <NumberField key={i} aria-label={`${label} ${"hkl"[i]}`} value={v[i]} onChange={(x) => set(v.map((y, j) => (j === i ? x ?? 0 : y)) as [number, number, number])} min={-6} max={6} step={1} />
      ))}
    </div>
  );

  const axis = (to: V3, label: string) => {
    const o = proj(cubic ? [0, 0, 0] : [0, 0, 0]);
    const e = proj(to);
    return (
      <g>
        <line x1={o.X} y1={o.Y} x2={e.X} y2={e.Y} stroke="var(--color-text-tertiary)" strokeWidth={1} />
        <text x={e.X + (e.X - o.X) * 0.08} y={e.Y + (e.Y - o.Y) * 0.08 + 4} fontSize={12} fill="var(--color-text-tertiary)" textAnchor="middle">
          {label}
        </text>
      </g>
    );
  };

  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select label={t.structure} value={s} onChange={(v) => setS(v as Structure)} options={STRUCTURES.map((k) => ({ value: k, label: t[`s_${k}`] }))} />
        <Select label={t.preset} placeholder={t.presetPick} value="" onChange={applyPreset} options={PRESETS.map((p) => ({ value: p.el, label: `${p.el} (${t[`s_${p.s}`]})` }))} />
        <Segmented label={t.atomSize} showLabel value={size} onChange={setSize} options={[{ value: "small", label: t.small }, { value: "hard", label: t.hard }]} />
        {s === "hcp" && <NumberField label={t.ca} value={ca} onChange={setCa} min={1.4} max={2} step={0.001} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="panel space-y-2" dir="ltr">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="block h-auto w-full cursor-grab touch-none select-none active:cursor-grabbing"
            role="img"
            aria-label={fmt(t.cellAria, { s: t[`s_${s}`] })}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <defs>
              <radialGradient id="cs-shine" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#fff" stopOpacity={0.75} />
                <stop offset="45%" stopColor="#fff" stopOpacity={0} />
                <stop offset="100%" stopColor="#000" stopOpacity={0.3} />
              </radialGradient>
              <marker id="cs-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="#ef4444" />
              </marker>
            </defs>
            {cubic ? (
              <>
                {axis([1.25, 0, 0], "x")}
                {axis([0, 1.25, 0], "y")}
                {axis([0, 0, 1.25], "z")}
              </>
            ) : (
              <>
                {axis([1.3, 0, 0], "a₁")}
                {axis([Math.cos((2 * Math.PI) / 3) * 1.3, Math.sin((2 * Math.PI) / 3) * 1.3, 0], "a₂")}
                {axis([0, 0, c_a * 1.15], "c")}
              </>
            )}
            {geom.ed.map(([a, b], i) => {
              const p = proj(a), q = proj(b);
              const back = (p.depth + q.depth) / 2 > 0.15;
              return <line key={i} x1={p.X} y1={p.Y} x2={q.X} y2={q.Y} stroke="var(--color-text-secondary)" strokeWidth={1.4} strokeDasharray={back ? "4 4" : undefined} opacity={back ? 0.6 : 1} />;
            })}
            {poly.length >= 3 && (
              <polygon points={poly.map((p) => { const q = proj(p); return `${q.X},${q.Y}`; }).join(" ")} fill="var(--color-brand-primary)" fillOpacity={0.22} stroke="var(--color-brand-primary)" strokeWidth={1.5} />
            )}
            {sorted.map(({ a, q }, i) => (
              <g key={i}>
                <circle cx={q.X} cy={q.Y} r={atomR * q.scale} fill={SITE_COLOR[a.site]} fillOpacity={size === "hard" ? 0.85 : 1} stroke="var(--color-surface-card)" strokeWidth={1} />
                <circle cx={q.X} cy={q.Y} r={atomR * q.scale} fill="url(#cs-shine)" />
              </g>
            ))}
            {dir && (() => {
              const p = proj(dir[0]), q = proj(dir[1]);
              return <line x1={p.X} y1={p.Y} x2={q.X} y2={q.Y} stroke="#ef4444" strokeWidth={3} markerEnd="url(#cs-arrow)" />;
            })()}
          </svg>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-secondary">
              {siteShares(s).map((x) => (
                <span key={x.site} className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: SITE_COLOR[x.site] }} aria-hidden="true" />
                  {t[`site_${x.site}`]}
                </span>
              ))}
            </div>
            <div className="ms-auto flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => { setYaw(-35); setPitch(22); }}>
                <RotateCcw size={14} aria-hidden="true" />
                {t.resetView}
              </Button>
              <ExportButtons target={svgRef} name={`unit-cell-${s}`} />
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.dragHint}</p>
        </div>

        <div className="space-y-4">
          <Stats className="sm:grid-cols-2 lg:grid-cols-2">
            <Stat label={t.atomsPerCell} value={info.n} hint={siteShares(s).map((x) => `${x.count}×${x.share === 1 ? "1" : `1/${Math.round(1 / x.share)}`}`).join(" + ")} />
            <Stat label={t.coordination} value={info.cn} />
            <Stat label={t.apf} value={<span dir="ltr">{apf.toFixed(4)}</span>} hint={s === "hcp" ? undefined : info.apfExpr} live />
            <Stat label={t.latticeRel} value={<span dir="ltr" className="text-base">{info.aExpr}</span>} />
          </Stats>
          <div className="panel space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">{t.densityCalc}</h2>
            <div className="grid grid-cols-2 gap-3">
              <NumberField label={t.radius} value={R} onChange={setR} min={0.01} max={1} step={0.0001} suffix="nm" />
              <NumberField label={t.molar} value={A} onChange={setA} min={1} max={300} step={0.001} suffix="g/mol" />
            </div>
            <Stats className="sm:grid-cols-2 lg:grid-cols-2">
              <Stat label={t.latticeA} value={<span dir="ltr">{aNm ? `${aNm.toFixed(4)} nm` : "-"}</span>} hint={s === "hcp" && aNm ? <span dir="ltr">c = {(aNm * c_a).toFixed(4)} nm</span> : undefined} />
              <Stat label={t.density} value={<span dir="ltr">{rho ? `${rho.toFixed(3)} g/cm³` : "-"}</span>} />
            </Stats>
          </div>
        </div>
      </div>

      {cubic ? (
        <div className="panel grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Check label={t.showPlane} v={showPlane} set={setShowPlane} />
            {idx(hkl, setHkl, t.plane)}
            <p className="text-sm text-text-secondary" dir="ltr">
              ({hkl.map((x) => (x < 0 ? `${-x}\u0305` : x)).join(" ")})
            </p>
            <Stats className="sm:grid-cols-2 lg:grid-cols-2">
              <Stat label={t.dSpacing} value={<span dir="ltr">{dSpacing ? `${dSpacing.toFixed(4)} nm` : "-"}</span>} />
              <Stat label={t.twoTheta} value={<span dir="ltr">{twoTheta !== null ? `${twoTheta.toFixed(2)}°` : "-"}</span>} hint={allowed ? t.allowed : <span className="text-semantic-warning">{t.forbidden}</span>} />
            </Stats>
            <NumberField label={t.wavelength} value={lambda} onChange={setLambda} min={0.01} max={1} step={0.00001} suffix="nm" hint={t.wavelengthHint} />
          </div>
          <div className="space-y-2">
            <Check label={t.showDir} v={showDir} set={setShowDir} />
            {idx(uvw, setUvw, t.direction)}
            <p className="text-sm text-text-secondary" dir="ltr">
              [{uvw.map((x) => (x < 0 ? `${-x}\u0305` : x)).join(" ")}]
            </p>
            <Stats className="sm:grid-cols-2 lg:grid-cols-2">
              <Stat label={t.angleNormal} value={<span dir="ltr">{angle !== null ? `${angle.toFixed(2)}°` : "-"}</span>} hint={angle !== null && Math.abs(angle - 90) < 1e-6 ? t.inPlane : angle !== null && angle < 1e-6 ? t.normalTo : undefined} />
              <Stat label={t.dirLength} value={<span dir="ltr">{aNm && Math.hypot(...uvw) ? `${(aNm * Math.hypot(...uvw)).toFixed(4)} nm` : "-"}</span>} />
            </Stats>
          </div>
        </div>
      ) : (
        <p className="text-sm text-text-secondary">{t.hcpNote}</p>
      )}
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
