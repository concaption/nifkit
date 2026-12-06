"use client";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Check, Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { ExportButtons, fmtEng } from "./eng-plot";
import { NumIn, ResultTable, Working } from "./_eng-structures/ui";
import { type TMember, type TNode, solveTruss } from "./_eng-structures/truss";
import { UNITS, type UnitSys, convertUnit } from "./_eng-structures/units";

type Sup = TNode["support"];
type Model = { nodes: TNode[]; members: TMember[]; E: number; A: number };
type Mode = "move" | "node" | "member" | "delete";

const N = (x: number, y: number, support: Sup = "none", fy = 0, fx = 0): TNode => ({ x, y, support, fx, fy });
const M = (pairs: [number, number][]): TMember[] => pairs.map(([i, j]) => ({ i, j }));

/** Presets in SI display units (m, kN, GPa, mm²). */
const PRESETS: Record<string, () => Model> = {
  pratt: () => ({
    nodes: [N(0, 0, "pin"), N(3, 0, "none", -10), N(6, 0, "none", -10), N(9, 0, "none", -10), N(12, 0, "rollerX"), N(3, 4), N(6, 4), N(9, 4)],
    members: M([[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 4], [1, 5], [2, 6], [3, 7], [5, 2], [7, 2]]),
    E: 200,
    A: 2000,
  }),
  howe: () => ({
    nodes: [N(0, 0, "pin"), N(3, 0, "none", -10), N(6, 0, "none", -10), N(9, 0, "none", -10), N(12, 0, "rollerX"), N(3, 4), N(6, 4), N(9, 4)],
    members: M([[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 4], [1, 5], [2, 6], [3, 7], [1, 6], [3, 6]]),
    E: 200,
    A: 2000,
  }),
  warren: () => ({
    nodes: [N(0, 0, "pin"), N(4, 0, "none", -15), N(8, 0, "none", -15), N(12, 0, "rollerX"), N(2, 3), N(6, 3), N(10, 3)],
    members: M([[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [0, 4], [4, 1], [1, 5], [5, 2], [2, 6], [6, 3]]),
    E: 200,
    A: 2000,
  }),
  kingpost: () => ({
    nodes: [N(0, 0, "pin"), N(4, 0, "none", -20), N(8, 0, "rollerX"), N(4, 3)],
    members: M([[0, 1], [1, 2], [0, 3], [3, 2], [1, 3]]),
    E: 200,
    A: 1500,
  }),
  cantilever: () => ({
    nodes: [N(0, 0, "pin"), N(0, 3, "rollerY"), N(3, 0), N(3, 3), N(6, 0, "none", -12), N(6, 3)],
    members: M([[0, 2], [2, 4], [1, 3], [3, 5], [0, 3], [2, 3], [2, 5], [4, 5]]),
    E: 200,
    A: 1800,
  }),
  roof: () => ({
    nodes: [N(0, 0, "pin"), N(4, 0), N(8, 0), N(12, 0, "rollerX"), N(4, 2, "none", -8), N(6, 3, "none", -8), N(8, 2, "none", -8)],
    members: M([[0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [5, 6], [6, 3], [1, 4], [1, 5], [5, 2], [2, 6]]),
    E: 200,
    A: 1500,
  }),
};

const W = 640;

export default function TrussSolver({ t }: ToolProps) {
  const [sys, setSys] = useState<UnitSys>("si");
  const [preset, setPreset] = useState("pratt");
  const [m, setM] = useState<Model>(PRESETS.pratt);
  const [mode, setMode] = useState<Mode>("move");
  const [pending, setPending] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(1);
  const [snap, setSnap] = useState(true);
  const [grid, setGrid] = useState(1);
  const [deformed, setDeformed] = useState(false);
  const [labels, setLabels] = useState(true);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const [frozen, setFrozen] = useState<[number, number, number, number] | null>(null);
  const U = UNITS[sys];

  const conv = (mm: Model, from: UnitSys, to: UnitSys): Model => ({
    nodes: mm.nodes.map((n) => ({ ...n, x: convertUnit(n.x, "len", from, to), y: convertUnit(n.y, "len", from, to), fx: convertUnit(n.fx, "force", from, to), fy: convertUnit(n.fy, "force", from, to) })),
    members: mm.members,
    E: convertUnit(mm.E, "E", from, to),
    A: convertUnit(mm.A, "area", from, to),
  });
  const switchSys = (v: UnitSys) => {
    setM((o) => conv(o, sys, v));
    setGrid(v === "si" ? 1 : 2);
    setSys(v);
  };
  const applyPreset = (p: string) => {
    setPreset(p);
    setM(sys === "si" ? PRESETS[p]() : conv(PRESETS[p](), "si", sys));
    setSel(null);
    setPending(null);
  };

  const res = useMemo(() => {
    const nodes = m.nodes.map((n) => ({ ...n, x: n.x * U.len.f, y: n.y * U.len.f, fx: n.fx * U.force.f, fy: n.fy * U.force.f }));
    return solveTruss(nodes, m.members, m.E * U.E.f * m.A * U.area.f);
  }, [m, U]);
  const ok = res.ok ? res : null;
  const err = !res.ok ? ({ unstable: t.errUnstable, empty: t.errEmpty, zeroLength: t.errZero, badMember: t.errBad } as const)[res.error] : null;

  // View transform.
  const xs = m.nodes.map((n) => n.x), ys = m.nodes.map((n) => n.y);
  let minX = Math.min(0, ...xs), maxX = Math.max(1, ...xs), minY = Math.min(0, ...ys), maxY = Math.max(1, ...ys);
  const span = Math.max(maxX - minX, maxY - minY, 1e-9);
  const pad = span * 0.14;
  minX -= pad;
  maxX += pad;
  minY -= pad;
  maxY += pad;
  // Keep the view still while a node is dragged.
  if (frozen) [minX, maxX, minY, maxY] = frozen;
  const scale = Math.min((W - 40) / (maxX - minX), 420 / (maxY - minY));
  const H = Math.max(240, Math.min(480, (maxY - minY) * scale + 40));
  const ox = (W - (maxX - minX) * scale) / 2, oy = (H - (maxY - minY) * scale) / 2;
  const sx = (x: number) => ox + (x - minX) * scale;
  const sy = (y: number) => H - oy - (y - minY) * scale;
  const toWorld = (cx: number, cy: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = cx;
    pt.y = cy;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    let x = minX + (p.x - ox) / scale, y = minY + (H - oy - p.y) / scale;
    if (snap && grid > 0) {
      x = Math.round(x / grid) * grid;
      y = Math.round(y / grid) * grid;
    }
    return { x: +x.toPrecision(8), y: +y.toPrecision(8) };
  };

  const setNode = (i: number, p: Partial<TNode>) => setM((o) => ({ ...o, nodes: o.nodes.map((n, k) => (k === i ? { ...n, ...p } : n)) }));
  const removeNode = (i: number) => {
    setM((o) => ({ ...o, nodes: o.nodes.filter((_, k) => k !== i), members: o.members.filter((mb) => mb.i !== i && mb.j !== i).map((mb) => ({ i: mb.i > i ? mb.i - 1 : mb.i, j: mb.j > i ? mb.j - 1 : mb.j })) }));
    setSel(null);
    setPending(null);
  };
  const removeMember = (e: number) => setM((o) => ({ ...o, members: o.members.filter((_, k) => k !== e) }));
  const addMember = (i: number, j: number) => {
    if (i === j) return;
    setM((o) => (o.members.some((mb) => (mb.i === i && mb.j === j) || (mb.i === j && mb.j === i)) ? o : { ...o, members: [...o.members, { i, j }] }));
  };

  const onNodeDown = (i: number, e: React.PointerEvent) => {
    e.stopPropagation();
    if (mode === "delete") return removeNode(i);
    if (mode === "member") {
      if (pending === null) setPending(i);
      else {
        addMember(pending, i);
        setPending(i);
      }
      return;
    }
    setSel(i);
    if (mode === "move") {
      drag.current = i;
      setFrozen([minX, maxX, minY, maxY]);
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    }
  };
  const onMove = (e: React.PointerEvent) => {
    if (drag.current === null) return;
    const p = toWorld(e.clientX, e.clientY);
    setNode(drag.current, p);
  };
  const onBgDown = (e: React.PointerEvent) => {
    if (mode === "node") {
      const p = toWorld(e.clientX, e.clientY);
      setM((o) => ({ ...o, nodes: [...o.nodes, N(p.x, p.y)] }));
    } else setPending(null);
  };

  const maxN = ok ? Math.max(1e-12, ...ok.N.map(Math.abs)) : 1;
  const colorOf = (v: number) => (Math.abs(v) < maxN * 1e-6 ? "var(--color-text-tertiary)" : v > 0 ? "#2563eb" : "#dc2626");
  const maxU = ok ? Math.max(1e-15, ...Array.from(ok.u).map(Math.abs)) : 1;
  const defScale = ok ? (span * 0.08) / (maxU / U.len.f) : 0;
  const pos = (i: number) => {
    const n = m.nodes[i];
    if (deformed && ok) return { x: sx(n.x + (ok.u[2 * i] / U.len.f) * defScale), y: sy(n.y + (ok.u[2 * i + 1] / U.len.f) * defScale) };
    return { x: sx(n.x), y: sy(n.y) };
  };

  const supOpts = [
    { value: "none", label: t.free },
    { value: "pin", label: t.pin },
    { value: "rollerX", label: t.rollerX },
    { value: "rollerY", label: t.rollerY },
  ];
  const fF = (v: number) => v / U.force.f;

  // Joint equilibrium check for the selected node.
  const joint = useMemo(() => {
    if (!ok || sel === null || sel >= m.nodes.length) return [] as (string | [string, string])[];
    const n = m.nodes[sel];
    const lines: (string | [string, string])[] = ["# " + fmt(t.jointCheck, { n: sel + 1 })];
    let sxF = 0, syF = 0;
    m.members.forEach((mb, e) => {
      if (mb.i !== sel && mb.j !== sel) return;
      const o = m.nodes[mb.i === sel ? mb.j : mb.i];
      const L = Math.hypot(o.x - n.x, o.y - n.y);
      const c = (o.x - n.x) / L, s = (o.y - n.y) / L;
      const F = fF(ok.N[e]);
      sxF += F * c;
      syF += F * s;
      lines.push(`${t.member} ${mb.i + 1}-${mb.j + 1}: N = ${fmtEng(F)}  ->  Fx = N·cosθ = ${fmtEng(F)} × ${fmtEng(c)} = ${fmtEng(F * c)},  Fy = N·sinθ = ${fmtEng(F)} × ${fmtEng(s)} = ${fmtEng(F * s)}`);
    });
    if (n.fx || n.fy) lines.push(`${t.load}: Fx = ${fmtEng(n.fx)}, Fy = ${fmtEng(n.fy)}`);
    const r = ok.reactions.find((rr) => rr.node === sel);
    if (r) lines.push(`${t.reaction}: Rx = ${fmtEng(fF(r.rx))}, Ry = ${fmtEng(fF(r.ry))}`);
    const tx = sxF + n.fx + (r ? fF(r.rx) : 0), ty = syF + n.fy + (r ? fF(r.ry) : 0);
    const tol = maxN / U.force.f * 1e-9;
    lines.push(`ΣFx = ${fmtEng(Math.abs(tx) < tol ? 0 : tx)} ${U.force.u},  ΣFy = ${fmtEng(Math.abs(ty) < tol ? 0 : ty)} ${U.force.u}`);
    return lines;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, sel, m, sys, t]);

  const det = ok ? ok.m + ok.r - 2 * ok.j : 0;
  const tens = ok ? Math.max(0, ...ok.N) : 0, comp = ok ? Math.min(0, ...ok.N) : 0;
  const A = m.A * U.area.f;
  const arrowLen = 36;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={sys} onChange={switchSys} options={[{ value: "si" as UnitSys, label: "SI (kN, m)" }, { value: "imp" as UnitSys, label: "US (kip, ft)" }]} label={t.units} showLabel />
        <div className="min-w-44 flex-1">
          <Select label={t.preset} value={preset} onChange={applyPreset} options={Object.keys(PRESETS).map((k) => ({ value: k, label: t["preset_" + k] ?? k }))} />
        </div>
        <NumIn className="w-32" label="E" value={m.E} onChange={(v) => setM((o) => ({ ...o, E: v }))} unit={U.E.u} min={0} />
        <NumIn className="w-32" label={t.area} value={m.A} onChange={(v) => setM((o) => ({ ...o, A: v }))} unit={U.area.u} min={0} />
      </Controls>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Segmented
            value={mode}
            onChange={(v) => {
              setMode(v);
              setPending(null);
            }}
            options={[
              { value: "move" as Mode, label: t.modeMove },
              { value: "node" as Mode, label: t.modeNode },
              { value: "member" as Mode, label: t.modeMember },
              { value: "delete" as Mode, label: t.modeDelete },
            ]}
            label={t.mode}
            showLabel
          />
          <Check label={t.snap} v={snap} set={setSnap} />
          {snap && <NumIn compact className="w-28" ariaLabel={t.grid} value={grid} onChange={setGrid} unit={U.len.u} min={0} />}
          <Check label={t.deformed} v={deformed} set={setDeformed} />
          <Check label={t.showLabels} v={labels} set={setLabels} />
        </div>
        <p className="text-xs text-text-tertiary">{t["hint_" + mode]}</p>
        <div dir="ltr" className="space-y-2">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="block h-auto w-full touch-none select-none rounded-xl border border-border"
            role="img"
            aria-label={t.diagram}
            onPointerMove={onMove}
            onPointerUp={() => ((drag.current = null), setFrozen(null))}
            onPointerLeave={() => ((drag.current = null), setFrozen(null))}
          >
            <defs>
              <marker id="ts-load" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0,0 L10,5 L0,10 z" fill="var(--color-brand-primary)" />
              </marker>
              <marker id="ts-react" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0,0 L10,5 L0,10 z" fill="#16a34a" />
              </marker>
            </defs>
            <rect x={0} y={0} width={W} height={H} fill="var(--color-surface-card)" onPointerDown={onBgDown} style={{ cursor: mode === "node" ? "crosshair" : "default" }} />
            {snap &&
              grid > 0 &&
              (maxX - minX) / grid < 120 &&
              (() => {
                const out = [];
                for (let gx = Math.ceil(minX / grid) * grid; gx <= maxX; gx += grid) for (let gy = Math.ceil(minY / grid) * grid; gy <= maxY; gy += grid) out.push(<circle key={gx + "," + gy} cx={sx(gx)} cy={sy(gy)} r={1} fill="var(--color-border)" pointerEvents="none" />);
                return out;
              })()}
            {deformed &&
              m.members.map((mb, e) => (
                <line key={"u" + e} x1={sx(m.nodes[mb.i].x)} y1={sy(m.nodes[mb.i].y)} x2={sx(m.nodes[mb.j].x)} y2={sy(m.nodes[mb.j].y)} stroke="var(--color-border)" strokeDasharray="4 4" strokeWidth={1.5} pointerEvents="none" />
              ))}
            {m.members.map((mb, e) => {
              const a = pos(mb.i), b = pos(mb.j);
              const v = ok ? ok.N[e] : 0;
              const w = ok ? 2 + (4 * Math.abs(v)) / maxN : 2.5;
              const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
              return (
                <g key={"m" + e} onPointerDown={(ev) => (ev.stopPropagation(), mode === "delete" ? removeMember(e) : setPending(null))} style={{ cursor: mode === "delete" ? "pointer" : "default" }}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={14} />
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={ok ? colorOf(v) : "var(--color-text-secondary)"} strokeWidth={w} strokeLinecap="round" />
                  {labels && ok && (
                    <g pointerEvents="none">
                      <rect x={mx - 24} y={my - 8} width={48} height={16} rx={4} fill="var(--color-surface-card)" opacity={0.9} />
                      <text x={mx} y={my + 4} textAnchor="middle" fontSize="10.5" fill={colorOf(v)}>
                        {fmtEng(fF(v), 3)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
            {/* supports */}
            {m.nodes.map((n, i) => {
              if (n.support === "none") return null;
              const { x, y } = pos(i);
              if (n.support === "rollerY")
                return (
                  <g key={"s" + i} pointerEvents="none">
                    <path d={`M${x},${y} L${x - 16},${y - 10} L${x - 16},${y + 10} Z`} fill="var(--color-surface-section)" stroke="var(--color-text-primary)" strokeWidth={1.3} />
                    <circle cx={x - 20} cy={y - 5} r={3} fill="none" stroke="var(--color-text-primary)" />
                    <circle cx={x - 20} cy={y + 5} r={3} fill="none" stroke="var(--color-text-primary)" />
                    <line x1={x - 24} y1={y - 13} x2={x - 24} y2={y + 13} stroke="var(--color-text-primary)" strokeWidth={1.4} />
                  </g>
                );
              return (
                <g key={"s" + i} pointerEvents="none">
                  <path d={`M${x},${y} L${x - 10},${y + 16} L${x + 10},${y + 16} Z`} fill="var(--color-surface-section)" stroke="var(--color-text-primary)" strokeWidth={1.3} />
                  {n.support === "rollerX" ? (
                    <>
                      <circle cx={x - 5} cy={y + 19.5} r={3} fill="none" stroke="var(--color-text-primary)" />
                      <circle cx={x + 5} cy={y + 19.5} r={3} fill="none" stroke="var(--color-text-primary)" />
                      <line x1={x - 13} y1={y + 24} x2={x + 13} y2={y + 24} stroke="var(--color-text-primary)" strokeWidth={1.4} />
                    </>
                  ) : (
                    <line x1={x - 13} y1={y + 16} x2={x + 13} y2={y + 16} stroke="var(--color-text-primary)" strokeWidth={1.4} />
                  )}
                </g>
              );
            })}
            {/* loads */}
            {m.nodes.map((n, i) => {
              const mag = Math.hypot(n.fx, n.fy);
              if (!mag) return null;
              const { x, y } = pos(i);
              const ux = n.fx / mag, uy = -n.fy / mag;
              return (
                <g key={"l" + i} pointerEvents="none">
                  <line x1={x - ux * arrowLen} y1={y - uy * arrowLen} x2={x - ux * 6} y2={y - uy * 6} stroke="var(--color-brand-primary)" strokeWidth={2} markerEnd="url(#ts-load)" />
                  <text x={x - ux * (arrowLen + 6) + 4} y={y - uy * (arrowLen + 6)} fontSize="10.5" fill="var(--color-brand-primary)">
                    {fmtEng(mag, 3)} {U.force.u}
                  </text>
                </g>
              );
            })}
            {/* reactions */}
            {ok &&
              ok.reactions.flatMap((r) => {
                const { x, y } = pos(r.node);
                const out = [];
                if (r.ry) {
                  const d = r.ry > 0 ? 1 : -1;
                  out.push(
                    <g key={"ry" + r.node} pointerEvents="none">
                      <line x1={x} y1={y + 30 + 26 * (d > 0 ? 1 : 0)} x2={x} y2={y + 30 + 26 * (d > 0 ? 0 : 1)} stroke="#16a34a" strokeWidth={1.8} markerEnd="url(#ts-react)" />
                      <text x={x + 5} y={y + 52} fontSize="10" fill="#16a34a">
                        {fmtEng(Math.abs(fF(r.ry)), 3)}
                      </text>
                    </g>,
                  );
                }
                if (r.rx) {
                  const d = r.rx > 0 ? 1 : -1;
                  out.push(
                    <g key={"rx" + r.node} pointerEvents="none">
                      <line x1={x - 34 - 24 * (d > 0 ? 1 : 0)} y1={y} x2={x - 34 - 24 * (d > 0 ? 0 : 1)} y2={y} stroke="#16a34a" strokeWidth={1.8} markerEnd="url(#ts-react)" />
                      <text x={x - 58} y={y - 5} fontSize="10" fill="#16a34a">
                        {fmtEng(Math.abs(fF(r.rx)), 3)}
                      </text>
                    </g>,
                  );
                }
                return out;
              })}
            {/* nodes */}
            {m.nodes.map((_, i) => {
              const { x, y } = pos(i);
              const active = sel === i || pending === i;
              return (
                <g key={"n" + i} onPointerDown={(e) => onNodeDown(i, e)} style={{ cursor: mode === "move" ? "grab" : "pointer" }}>
                  <circle cx={x} cy={y} r={12} fill="transparent" />
                  <circle cx={x} cy={y} r={active ? 6.5 : 5} fill={active ? "var(--color-brand-primary)" : "var(--color-surface-card)"} stroke="var(--color-text-primary)" strokeWidth={1.6} />
                  {labels && (
                    <text x={x + 8} y={y - 8} fontSize="11" fontWeight={600} fill="var(--color-text-primary)">
                      {i + 1}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1 w-4 rounded-sm bg-[#2563eb]" aria-hidden="true" />
              {t.tension}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1 w-4 rounded-sm bg-[#dc2626]" aria-hidden="true" />
              {t.compression}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1 w-4 rounded-sm bg-[#16a34a]" aria-hidden="true" />
              {t.reactions}
            </span>
            <div className="ms-auto">
              <ExportButtons target={svgRef} name="truss" />
            </div>
          </div>
        </div>
      </Panel>
      <ErrorText msg={err} />

      {ok && (
        <Stats>
          <Stat label={t.maxTension} value={`${fmtEng(fF(tens))} ${U.force.u}`} hint={`σ = ${fmtEng(tens / A / U.stress.f)} ${U.stress.u}`} />
          <Stat label={t.maxCompression} value={`${fmtEng(fF(comp))} ${U.force.u}`} hint={`σ = ${fmtEng(comp / A / U.stress.f)} ${U.stress.u}`} />
          <Stat label={t.maxDisp} value={`${fmtEng(maxU / U.defl.f)} ${U.defl.u}`} />
          <Stat label={t.determinacy} value={`m + r = ${ok.m + ok.r}, 2j = ${2 * ok.j}`} hint={det === 0 ? t.determinate : det > 0 ? fmt(t.indeterminate, { n: det }) : t.deficient} />
        </Stats>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.nodes}</h3>
            <Button size="sm" variant="secondary" onClick={() => setM((o) => ({ ...o, nodes: [...o.nodes, N(0, 0)] }))}>
              <Plus size={14} aria-hidden="true" />
              {t.addNode}
            </Button>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[520px] space-y-1.5">
              <div className="grid grid-cols-[2rem_1fr_1fr_8.5rem_1fr_1fr_2rem] gap-1.5 text-xs text-text-tertiary">
                <span>#</span>
                <span>x ({U.len.u})</span>
                <span>y ({U.len.u})</span>
                <span>{t.support}</span>
                <span>Fx ({U.force.u})</span>
                <span>Fy ({U.force.u})</span>
                <span />
              </div>
              {m.nodes.map((n, i) => (
                <div key={i} className={`grid grid-cols-[2rem_1fr_1fr_8.5rem_1fr_1fr_2rem] items-center gap-1.5 rounded-lg ${sel === i ? "bg-brand-primary-light" : ""}`} onFocus={() => setSel(i)}>
                  <span className="text-sm font-medium text-text-secondary">{i + 1}</span>
                  <NumIn compact ariaLabel={`x ${i + 1}`} value={n.x} onChange={(v) => setNode(i, { x: v })} />
                  <NumIn compact ariaLabel={`y ${i + 1}`} value={n.y} onChange={(v) => setNode(i, { y: v })} />
                  <Select size="sm" aria-label={`${t.support} ${i + 1}`} value={n.support} onChange={(v) => setNode(i, { support: v as Sup })} options={supOpts} />
                  <NumIn compact ariaLabel={`Fx ${i + 1}`} value={n.fx} onChange={(v) => setNode(i, { fx: v })} />
                  <NumIn compact ariaLabel={`Fy ${i + 1}`} value={n.fy} onChange={(v) => setNode(i, { fy: v })} />
                  <IconButton size="sm" label={t.remove} onClick={() => removeNode(i)}>
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              ))}
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.loadHint}</p>
        </Panel>
        <Panel className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.members}</h3>
            <Button size="sm" variant="secondary" disabled={m.nodes.length < 2} onClick={() => addMember(0, 1)}>
              <Plus size={14} aria-hidden="true" />
              {t.addMember}
            </Button>
          </div>
          <div className="max-h-[28rem] overflow-auto">
            <table className="w-full min-w-[420px] text-sm tabular-nums">
              <thead className="text-xs text-text-tertiary">
                <tr>
                  <th className="py-1 text-start font-medium">{t.member}</th>
                  <th className="py-1 text-start font-medium">L ({U.len.u})</th>
                  <th className="py-1 text-start font-medium">N ({U.force.u})</th>
                  <th className="py-1 text-start font-medium">σ ({U.stress.u})</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {m.members.map((mb, e) => (
                  <tr key={e} className="border-t border-border">
                    <td className="py-1">
                      <div className="flex items-center gap-1">
                        <NumIn compact className="w-14" ariaLabel={`${t.member} ${e + 1} ${t.start}`} value={mb.i + 1} min={1} max={m.nodes.length} onChange={(v) => setM((o) => ({ ...o, members: o.members.map((x, k) => (k === e ? { ...x, i: Math.round(v) - 1 } : x)) }))} />
                        <span className="text-text-tertiary">-</span>
                        <NumIn compact className="w-14" ariaLabel={`${t.member} ${e + 1} ${t.end}`} value={mb.j + 1} min={1} max={m.nodes.length} onChange={(v) => setM((o) => ({ ...o, members: o.members.map((x, k) => (k === e ? { ...x, j: Math.round(v) - 1 } : x)) }))} />
                      </div>
                    </td>
                    <td className="py-1" dir="ltr">
                      {ok ? fmtEng(ok.lengths[e] / U.len.f) : "-"}
                    </td>
                    <td className="py-1 font-medium" dir="ltr" style={{ color: ok ? colorOf(ok.N[e]) : undefined }}>
                      {ok ? `${fmtEng(fF(ok.N[e]))} ${ok.N[e] > maxN * 1e-6 ? "T" : ok.N[e] < -maxN * 1e-6 ? "C" : ""}` : "-"}
                    </td>
                    <td className="py-1" dir="ltr">
                      {ok ? fmtEng(ok.N[e] / A / U.stress.f) : "-"}
                    </td>
                    <td className="py-1 text-end">
                      <IconButton size="sm" label={t.remove} onClick={() => removeMember(e)}>
                        <Trash2 size={14} />
                      </IconButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      {ok && (
        <ResultTable
          head={[t.node, `Rx (${U.force.u})`, `Ry (${U.force.u})`]}
          rows={ok.reactions.map((r) => [`${r.node + 1} (${supOpts.find((o) => o.value === m.nodes[r.node].support)?.label})`, fmtEng(fF(r.rx)), fmtEng(fF(r.ry))])}
        />
      )}

      {ok && (
        <Working
          title={t.working}
          lines={[
            "# " + t.method,
            "k_e = (EA/L) · [c² cs -c² -cs; cs s² -cs -s²; -c² -cs c² cs; -cs -s² cs s²],  c = cosθ, s = sinθ",
            "K·u = F   " + t.supportRows,
            "N = (EA/L) · [c (u_j - u_i) + s (v_j - v_i)]   " + t.signN,
            `EA = ${fmtEng(m.E)} ${U.E.u} × ${fmtEng(m.A)} ${U.area.u} = ${fmtEng((m.E * U.E.f * m.A * U.area.f) / U.force.f)} ${U.force.u}`,
            "# " + t.determinacyTitle,
            `m + r = ${ok.m} + ${ok.r} = ${ok.m + ok.r},  2j = 2 × ${ok.j} = ${2 * ok.j}  ->  ${det === 0 ? t.determinate : det > 0 ? fmt(t.indeterminate, { n: det }) : t.deficient}`,
            ...joint,
          ]}
        />
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
