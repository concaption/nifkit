"use client";
import { useEffect, useRef, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { ExportButtons } from "./eng-plot";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, parseNum } from "./_eng-systems/num";
import { fk, ik2, ik3, ikDls } from "./_eng-systems/sci";
import { Note, Qty, Table, Working, statFit } from "./_eng-systems/ui";

const D2R = Math.PI / 180;
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

export default function RobotArm({ t }: ToolProps) {
  const [links, setLinks] = useState<"2" | "3">("2");
  const [l1, setL1] = useState("1");
  const [l2, setL2] = useState("0.8");
  const [l3, setL3] = useState("0.3");
  const [th, setTh] = useState<number[]>(() => [...(ik2(1, 0.8, 1.2, 0.6, false) ?? [0, 0]).map((v) => v / D2R), 0]);
  const [mode, setMode] = useState<"fk" | "ik">("ik");
  const [elbowUp, setElbowUp] = useState(false);
  const [tx, setTx] = useState("1.2");
  const [ty, setTy] = useState("0.6");
  const [phi, setPhi] = useState("0");
  const [msg, setMsg] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState(false);

  const nL = links === "3" ? 3 : 2;
  const L = [parseNum(l1), parseNum(l2), parseNum(l3)].slice(0, nL);
  const ok = L.every((v) => v > 0);
  const reach = ok ? L.reduce((a, b) => a + b, 0) : 1;
  const inner = ok ? Math.max(0, 2 * Math.max(...L) - reach) : 0;
  const ang = th.slice(0, nL).map((d) => d * D2R);
  const pose = ok ? fk(L, ang) : null;

  const solve = (x: number, y: number, phiDeg: number | null) => {
    if (!ok) return;
    let res: number[] | null = null;
    if (nL === 2) {
      res = ik2(L[0], L[1], x, y, elbowUp);
      if (!res) {
        // project onto the reachable annulus
        const r = Math.hypot(x, y) || 1e-9;
        const rr = Math.min(reach * 0.99999, Math.max(inner * 1.00001 + 1e-9, r));
        res = ik2(L[0], L[1], (x / r) * rr, (y / r) * rr, elbowUp);
        setMsg(t.unreachable);
      } else setMsg(null);
    } else {
      res = phiDeg === null ? null : ik3(L, x, y, phiDeg * D2R, elbowUp);
      if (!res) {
        res = ikDls(L, ang, x, y);
        setMsg(phiDeg === null ? null : t.noOrient);
      } else setMsg(null);
    }
    if (res) setTh([...res.map((v) => wrap(v / D2R)), ...th.slice(res.length)].slice(0, 3));
  };

  useEffect(() => {
    if (mode === "ik") solve(parseNum(tx), parseNum(ty), nL === 3 ? parseNum(phi) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elbowUp, links, l1, l2, l3]);

  const W = 520,
    H = 440,
    ox = W / 2,
    oy = H / 2;
  const sc = (Math.min(W, H) / 2 - 20) / reach;
  const toS = ([x, y]: [number, number]) => [ox + x * sc, oy - y * sc] as [number, number];
  const fromClient = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const r = p.matrixTransform(svg.getScreenCTM()!.inverse());
    return [(r.x - ox) / sc, (oy - r.y) / sc] as [number, number];
  };
  const onDrag = (e: React.PointerEvent) => {
    const [x, y] = fromClient(e);
    setTx(fmtNum(x, 4));
    setTy(fmtNum(y, 4));
    solve(x, y, nL === 3 && mode === "ik" ? parseNum(phi) : null);
  };

  const eff = pose ? pose.pts[pose.pts.length - 1] : [0, 0];
  const cum: number[] = [];
  ang.reduce((a, v) => (cum.push(a + v), a + v), 0);
  // overall homogeneous transform (planar, as 4x4)
  const phiTot = pose?.phi ?? 0;
  const T = [
    [Math.cos(phiTot), -Math.sin(phiTot), 0, eff[0]],
    [Math.sin(phiTot), Math.cos(phiTot), 0, eff[1]],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
  const detJ = nL === 2 && ok ? L[0] * L[1] * Math.sin(ang[1]) : NaN;

  return (
    <div className="space-y-4">
      <Controls className="items-end">
        <Segmented value={links} onChange={setLinks} label={t.links} options={[{ value: "2", label: t.two }, { value: "3", label: t.three }]} />
        <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "ik", label: t.ik }, { value: "fk", label: t.fk }]} />
        <Check label={t.elbowUp} v={elbowUp} set={setElbowUp} />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Qty label="L1" value={l1} onChange={setL1} />
        <Qty label="L2" value={l2} onChange={setL2} />
        {nL === 3 && <Qty label="L3" value={l3} onChange={setL3} />}
      </Controls>
      {mode === "fk" ? (
        <Controls className="grid items-start gap-4 sm:grid-cols-3">
          {Array.from({ length: nL }, (_, i) => (
            <Slider key={i} label={`θ${i + 1}`} value={th[i]} onChange={(v) => setTh(th.map((x, j) => (j === i ? v : x)))} min={-180} max={180} step={1} showValue formatValue={(v) => `${v}°`} />
          ))}
        </Controls>
      ) : (
        <Controls className="grid items-start gap-4 sm:grid-cols-3">
          <Qty label={t.tx} value={tx} onChange={(v) => (setTx(v), solve(parseNum(v), parseNum(ty), nL === 3 ? parseNum(phi) : null))} />
          <Qty label={t.ty} value={ty} onChange={(v) => (setTy(v), solve(parseNum(tx), parseNum(v), nL === 3 ? parseNum(phi) : null))} />
          {nL === 3 && <Qty label={t.phi} value={phi} onChange={(v) => (setPhi(v), solve(parseNum(tx), parseNum(ty), parseNum(v)))} suffix="°" />}
        </Controls>
      )}
      {msg && <Note tone="warn">{msg}</Note>}
      {ok && pose ? (
        <>
          <Stats className={statFit}>
            <Stat label={t.endPos} value={`(${fmtNum(eff[0])}, ${fmtNum(eff[1])})`} />
            <Stat label={t.orient} value={`${fmtNum(wrap(phiTot / D2R))}°`} />
            {th.slice(0, nL).map((d, i) => (
              <Stat key={i} label={`θ${i + 1}`} value={`${fmtNum(d)}°`} />
            ))}
            {nL === 2 && <Stat label="det J" value={fmtNum(detJ)} hint={Math.abs(detJ) < 0.02 * L[0] * L[1] ? t.singular : t.detHint} />}
          </Stats>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="panel min-w-0 space-y-2" dir="ltr">
              <p className="text-xs text-text-tertiary">{t.dragHint}</p>
              <svg
                ref={svgRef}
                viewBox={`0 0 ${W} ${H}`}
                className="block h-auto w-full touch-none select-none rounded-xl bg-surface-section"
                role="img"
                aria-label={t.canvas}
                onPointerDown={(e) => {
                  (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                  setDrag(true);
                  setMode("ik");
                  onDrag(e);
                }}
                onPointerMove={(e) => drag && onDrag(e)}
                onPointerUp={() => setDrag(false)}
              >
                <circle cx={ox} cy={oy} r={reach * sc} fill="var(--color-brand-primary)" opacity={0.08} stroke="var(--color-brand-primary)" strokeDasharray="4 4" />
                {inner > 0 && <circle cx={ox} cy={oy} r={inner * sc} fill="var(--color-surface-section)" stroke="var(--color-brand-primary)" strokeDasharray="4 4" />}
                <line x1={20} x2={W - 20} y1={oy} y2={oy} stroke="var(--color-border)" />
                <line x1={ox} x2={ox} y1={20} y2={H - 20} stroke="var(--color-border)" />
                <text x={W - 24} y={oy - 6} fontSize={11} textAnchor="end" fill="var(--color-text-tertiary)">
                  x
                </text>
                <text x={ox + 6} y={28} fontSize={11} fill="var(--color-text-tertiary)">
                  y
                </text>
                {pose.pts.slice(0, -1).map((p, i) => {
                  const a = toS(p),
                    b = toS(pose.pts[i + 1]);
                  return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={i === 0 ? "var(--color-brand-primary)" : i === 1 ? "#0ea5e9" : "#22c55e"} strokeWidth={10} strokeLinecap="round" />;
                })}
                {pose.pts.slice(0, -1).map((p, i) => {
                  const a = toS(p);
                  return <circle key={i} cx={a[0]} cy={a[1]} r={8} fill="var(--color-surface-card)" stroke="var(--color-text-primary)" strokeWidth={2.5} />;
                })}
                {(() => {
                  const e = toS(eff as [number, number]);
                  const a = phiTot;
                  return (
                    <g>
                      <circle cx={e[0]} cy={e[1]} r={11} fill="var(--color-text-primary)" opacity={0.15} />
                      <circle cx={e[0]} cy={e[1]} r={6} fill="var(--color-text-primary)" />
                      <line x1={e[0]} y1={e[1]} x2={e[0] + 26 * Math.cos(a)} y2={e[1] - 26 * Math.sin(a)} stroke="#ef4444" strokeWidth={2} />
                      <line x1={e[0]} y1={e[1]} x2={e[0] - 26 * Math.sin(a)} y2={e[1] - 26 * Math.cos(a)} stroke="#22c55e" strokeWidth={2} />
                    </g>
                  );
                })()}
                <rect x={ox - 16} y={oy + 8} width={32} height={8} fill="var(--color-text-tertiary)" />
              </svg>
              <div className="flex justify-end">
                <ExportButtons target={svgRef} name="robot-arm" />
              </div>
            </div>
            <div className="space-y-4">
              <div className="panel min-w-0">
                <div className="mb-2 text-sm font-medium text-text-primary">{t.dh}</div>
                <Table head={[t.joint, "aᵢ", "αᵢ", "dᵢ", "θᵢ"]} rows={L.map((l, i) => [String(i + 1), fmtNum(l), "0°", "0", `${fmtNum(th[i])}°`])} />
              </div>
              <div className="panel min-w-0">
                <div className="mb-2 text-sm font-medium text-text-primary">{fmt(t.transform, { n: nL })}</div>
                <pre dir="ltr" className="overflow-x-auto font-mono text-[13px] leading-6 text-text-secondary">
                  {T.map((r) => r.map((v) => fmtNum(Math.abs(v) < 1e-12 ? 0 : v, 4).padStart(9)).join(" ")).join("\n")}
                </pre>
              </div>
            </div>
          </div>
          <Working
            title={t.working}
            lines={[
              `x = ${L.map((_, i) => `L${i + 1} cos(${Array.from({ length: i + 1 }, (_, k) => `θ${k + 1}`).join(" + ")})`).join(" + ")} = ${fmtNum(eff[0])}`,
              `y = ${L.map((_, i) => `L${i + 1} sin(${Array.from({ length: i + 1 }, (_, k) => `θ${k + 1}`).join(" + ")})`).join(" + ")} = ${fmtNum(eff[1])}`,
              `φ = ${L.map((_, i) => `θ${i + 1}`).join(" + ")} = ${fmtNum(wrap(phiTot / D2R))}°`,
              nL === 2 && `IK: cos θ2 = (x² + y² - L1² - L2²) / (2 L1 L2) = ${fmtNum(Math.cos(ang[1]))}`,
              nL === 2 && `θ1 = atan2(y, x) - atan2(L2 sin θ2, L1 + L2 cos θ2)`,
              nL === 3 && `IK: wrist (xw, yw) = (x - L3 cos φ, y - L3 sin φ), then solve the 2-link problem`,
              `${t.reach}: ${fmtNum(inner)} ≤ r ≤ ${fmtNum(reach)}`,
              nL === 2 && `det J = L1 L2 sin θ2 = ${fmtNum(detJ)}`,
            ]}
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}

