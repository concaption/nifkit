"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Pause, Play, Plus, Trash2 } from "@/components/icons";
import { Controls, ErrorText, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { Diagram, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working } from "./_eng-structures/ui";

const inv = (a: number) => Math.tan(a) - a;
/** Solve inv(a) = v for a (Newton). */
function invInverse(v: number) {
  let a = Math.cbrt(3 * v);
  for (let i = 0; i < 30; i++) a -= (inv(a) - v) / Math.tan(a) ** 2;
  return a;
}

/** Closed outline of an involute spur gear (SVG path), centre (cx, cy), screen y down. */
function gearPath(z: number, m: number, alpha: number, x: number, rot: number, cx: number, cy: number, s: number) {
  const rp = (m * z) / 2, rb = rp * Math.cos(alpha), ra = rp + m * (1 + x), rf = rp - m * (1.25 - x);
  const psi = (Math.PI / 2 + 2 * x * Math.tan(alpha)) / z;
  const th = (r: number) => psi + inv(alpha) - inv(Math.acos(Math.min(1, rb / r)));
  const r0 = Math.max(rb, rf);
  const N = 8;
  const P = (r: number, a: number) => `${(cx + r * Math.cos(a) * s).toFixed(2)},${(cy - r * Math.sin(a) * s).toFixed(2)}`;
  let d = "";
  for (let k = 0; k < z; k++) {
    const c = rot + (2 * Math.PI * k) / z;
    const flank: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const r = r0 + ((ra - r0) * i) / N;
      flank.push([r, th(r)]);
    }
    const t0 = Math.min(th(r0), Math.PI / z);
    const pts: string[] = [];
    pts.push(P(rf, c - Math.PI / z));
    pts.push(P(rf, c - t0));
    for (const [r, a] of flank) pts.push(P(r, c - Math.min(a, Math.PI / z)));
    for (let i = flank.length - 1; i >= 0; i--) pts.push(P(flank[i][0], c + Math.min(flank[i][1], Math.PI / z)));
    pts.push(P(rf, c + t0));
    d += (k === 0 ? "M" : "L") + pts.join("L");
  }
  return d + "Z";
}

type Mesh = { id: number; a: number; b: number; internal: boolean };
let uid = 10;

export default function GearCalculator({ t }: ToolProps) {
  const [tab, setTab] = useState<"pair" | "train">("pair");
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "pair" as const, label: t.tabPair },
            { value: "train" as const, label: t.tabTrain },
          ]}
          label={t.mode}
        />
      </Controls>
      {tab === "pair" ? <Pair t={t} /> : <Train t={t} />}
    </div>
  );
}

function Pair({ t }: { t: Record<string, string> }) {
  const [sys, setSys] = useState<"module" | "dp">("module");
  const [m, setM] = useState(3);
  const [dp, setDp] = useState(8);
  const [z1, setZ1] = useState(18);
  const [z2, setZ2] = useState(42);
  const [pa, setPa] = useState("20");
  const [x1, setX1] = useState(0);
  const [x2, setX2] = useState(0);
  const [rpm, setRpm] = useState(1450);
  const [torque, setTorque] = useState(50);
  const [play, setPlay] = useState(false);
  const [phi, setPhi] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    if (!play) return;
    let last = performance.now();
    const step = (now: number) => {
      setPhi((p) => (p + ((now - last) / 1000) * 0.6) % (2 * Math.PI * 1000));
      last = now;
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [play]);

  const mm = sys === "module" ? m : 25.4 / dp;
  const alpha = (Number(pa) * Math.PI) / 180;
  const valid = mm > 0 && z1 >= 3 && z2 >= 3 && Number.isInteger(z1) && Number.isInteger(z2);
  const g = useMemo(() => {
    const d1 = mm * z1, d2 = mm * z2;
    const db1 = d1 * Math.cos(alpha), db2 = d2 * Math.cos(alpha);
    const a0 = (mm * (z1 + z2)) / 2;
    const invW = inv(alpha) + (2 * Math.tan(alpha) * (x1 + x2)) / (z1 + z2);
    const aw = x1 + x2 === 0 ? alpha : invInverse(invW);
    const a = (a0 * Math.cos(alpha)) / Math.cos(aw);
    const da1 = d1 + 2 * mm * (1 + x1), da2 = d2 + 2 * mm * (1 + x2);
    const df1 = d1 - 2 * mm * (1.25 - x1), df2 = d2 - 2 * mm * (1.25 - x2);
    const pb = Math.PI * mm * Math.cos(alpha);
    const eps = (Math.sqrt((da1 / 2) ** 2 - (db1 / 2) ** 2) + Math.sqrt((da2 / 2) ** 2 - (db2 / 2) ** 2) - a * Math.sin(aw)) / pb;
    const zmin = 2 / Math.sin(alpha) ** 2;
    return { d1, d2, db1, db2, a0, a, aw, da1, da2, df1, df2, pb, eps, zmin, s1: mm * (Math.PI / 2 + 2 * x1 * Math.tan(alpha)), s2: mm * (Math.PI / 2 + 2 * x2 * Math.tan(alpha)) };
  }, [mm, z1, z2, alpha, x1, x2]);
  const ratio = z2 / z1;
  const v = (Math.PI * g.d1 * rpm) / 60000; // m/s
  const Ft = (2 * torque) / (g.d1 / 1000); // N
  const underCut = (z: number, x: number) => z < g.zmin * (1 - x);

  // Drawing.
  const W = 640;
  const ra1 = g.da1 / 2, ra2 = g.da2 / 2;
  const spanX = ra1 + g.a + ra2, spanY = 2 * Math.max(ra1, ra2);
  const H = Math.max(200, Math.min(420, (W - 40) * (spanY / spanX) + 40));
  const s = Math.min((W - 40) / spanX, (H - 40) / spanY);
  const c1x = 20 + ra1 * s + (W - 40 - spanX * s) / 2, cy = H / 2;
  const c2x = c1x + g.a * s;
  const phi2 = -(phi * z1) / z2;

  return (
    <>
      <Panel className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Segmented
            value={sys}
            onChange={setSys}
            options={[
              { value: "module" as const, label: t.module },
              { value: "dp" as const, label: t.dp },
            ]}
            label={t.system}
            showLabel
          />
          {sys === "module" ? <NumIn label={t.moduleM} value={m} onChange={setM} unit="mm" min={0} /> : <NumIn label={t.dpP} value={dp} onChange={setDp} unit="1/in" min={0} />}
          <div className="min-w-0">
            <Select label={t.pressureAngle} value={pa} onChange={setPa} options={["14.5", "20", "25"].map((v) => ({ value: v, label: `${v}°` }))} />
          </div>
          <div />
          <NumIn label={t.z1} value={z1} onChange={(v) => setZ1(Math.round(v))} min={3} />
          <NumIn label={t.z2} value={z2} onChange={(v) => setZ2(Math.round(v))} min={3} />
          <NumIn label={t.x1} value={x1} onChange={setX1} min={-1} max={1.5} />
          <NumIn label={t.x2} value={x2} onChange={setX2} min={-1} max={1.5} />
          <NumIn label={t.speed} value={rpm} onChange={setRpm} unit="rpm" min={0} />
          <NumIn label={t.torque} value={torque} onChange={setTorque} unit="N·m" min={0} />
        </div>
      </Panel>
      {!valid ? (
        <ErrorText msg={t.errInput} />
      ) : (
        <>
          <Stats>
            <Stat label={t.ratio} value={`${fmtEng(ratio)} : 1`} hint={`${fmtEng(rpm / ratio)} rpm, ${fmtEng(torque * ratio)} N·m ${t.ideal}`} />
            <Stat label={t.centre} value={`${fmtEng(g.a)} mm`} hint={x1 + x2 ? `${t.standard} ${fmtEng(g.a0)} mm, αw = ${fmtEng((g.aw * 180) / Math.PI)}°` : `${fmtEng(g.a / 25.4)} in`} />
            <Stat label={t.contact} value={fmtEng(g.eps, 3)} hint={g.eps < 1.2 ? t.contactLow : t.contactOk} />
            <Stat label={t.pitchVel} value={`${fmtEng(v)} m/s`} />
            <Stat label={t.tangential} value={`${fmtEng(Ft)} N`} hint={`${t.radial} ${fmtEng(Ft * Math.tan(g.aw))} N`} />
            <Stat label={t.undercut} value={underCut(z1, x1) || underCut(z2, x2) ? t.yes : t.no} hint={`z_min = ${fmtEng(g.zmin, 3)}`} />
          </Stats>
          <ResultTable
            head={["", t.pinion, t.gear]}
            rows={[
              [t.teeth, z1, z2],
              [t.pitchD, `${fmtEng(g.d1)} mm`, `${fmtEng(g.d2)} mm`],
              [t.baseD, `${fmtEng(g.db1)} mm`, `${fmtEng(g.db2)} mm`],
              [t.tipD, `${fmtEng(g.da1)} mm`, `${fmtEng(g.da2)} mm`],
              [t.rootD, `${fmtEng(g.df1)} mm`, `${fmtEng(g.df2)} mm`],
              [t.addendum, `${fmtEng(mm * (1 + x1))} mm`, `${fmtEng(mm * (1 + x2))} mm`],
              [t.dedendum, `${fmtEng(mm * (1.25 - x1))} mm`, `${fmtEng(mm * (1.25 - x2))} mm`],
              [t.thickness, `${fmtEng(g.s1)} mm`, `${fmtEng(g.s2)} mm`],
              [t.circPitch, `${fmtEng(Math.PI * mm)} mm`, `${fmtEng(Math.PI * mm)} mm`],
              [t.basePitch, `${fmtEng(g.pb)} mm`, `${fmtEng(g.pb)} mm`],
            ]}
          />
          <Panel className="space-y-2">
            <div className="flex items-center gap-2">
              <IconButton variant="secondary" label={play ? t.pause : t.play} onClick={() => setPlay((p) => !p)}>
                {play ? <Pause size={16} /> : <Play size={16} />}
              </IconButton>
              <span className="text-xs text-text-tertiary">{t.animHint}</span>
            </div>
            <Diagram width={W} height={H} ariaLabel={t.drawing} exportName="spur-gear-pair">
              <path d={gearPath(z1, mm, alpha, x1, phi, c1x, cy, s)} fill="var(--color-brand-primary)" fillOpacity={0.18} stroke="var(--color-brand-primary)" strokeWidth={1.2} />
              <path d={gearPath(z2, mm, alpha, x2, Math.PI + Math.PI / z2 + phi2, c2x, cy, s)} fill="#0ea5e9" fillOpacity={0.15} stroke="#0ea5e9" strokeWidth={1.2} />
              {[
                [c1x, g.d1 / 2],
                [c2x, g.d2 / 2],
              ].map(([x, r], i) => (
                <g key={i}>
                  <circle cx={x} cy={cy} r={r * s} fill="none" stroke="var(--color-text-tertiary)" strokeDasharray="4 4" strokeWidth={0.8} />
                  <circle cx={x} cy={cy} r={3} fill="var(--color-text-primary)" />
                  <line x1={x} y1={cy} x2={x + r * s * 0.6 * Math.cos(i ? phi2 : phi)} y2={cy - r * s * 0.6 * Math.sin(i ? phi2 : phi)} stroke="var(--color-text-secondary)" strokeWidth={1.2} />
                </g>
              ))}
              {/* line of action */}
              {(() => {
                const px = c1x + (g.a * s * z1) / (z1 + z2);
                const L = 0.35 * g.d1 * s;
                return <line x1={px - L * Math.sin(g.aw)} y1={cy - L * Math.cos(g.aw)} x2={px + L * Math.sin(g.aw)} y2={cy + L * Math.cos(g.aw)} stroke="#f59e0b" strokeWidth={1.2} strokeDasharray="5 3" />;
              })()}
            </Diagram>
          </Panel>
          <Working
            title={t.working}
            lines={[
              ...(sys === "dp" ? [`m = 25.4 / P = 25.4 / ${fmtEng(dp)} = ${fmtEng(mm)} mm`] : []),
              `d = m·z: d₁ = ${fmtEng(mm)} × ${z1} = ${fmtEng(g.d1)} mm, d₂ = ${fmtEng(mm)} × ${z2} = ${fmtEng(g.d2)} mm`,
              `d_b = d·cos α = ${fmtEng(g.db1)}, ${fmtEng(g.db2)} mm`,
              `a₀ = m(z₁ + z₂)/2 = ${fmtEng(g.a0)} mm` + (x1 + x2 ? `,  inv αw = inv α + 2tanα(x₁ + x₂)/(z₁ + z₂)  ->  a = a₀·cosα/cosαw = ${fmtEng(g.a)} mm` : ""),
              `i = z₂/z₁ = ${z2}/${z1} = ${fmtEng(ratio)}`,
              `ε = [√(ra₁² - rb₁²) + √(ra₂² - rb₂²) - a·sin αw] / (π·m·cos α) = ${fmtEng(g.eps)}`,
              `z_min (no undercut) = 2 / sin²α = ${fmtEng(g.zmin)}`,
              `v = π·d₁·n/60000 = ${fmtEng(v)} m/s,   Ft = 2T/d₁ = ${fmtEng(Ft)} N`,
            ]}
          />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </>
  );
}

function Train({ t }: { t: Record<string, string> }) {
  const [meshes, setMeshes] = useState<Mesh[]>([
    { id: 1, a: 20, b: 60, internal: false },
    { id: 2, a: 18, b: 54, internal: false },
  ]);
  const [rpm, setRpm] = useState(1800);
  const [T, setT] = useState(20);
  const [eff, setEff] = useState(98);
  const set = (id: number, p: Partial<Mesh>) => setMeshes((ms) => ms.map((x) => (x.id === id ? { ...x, ...p } : x)));
  let ratio = 1, sign = 1;
  const rows: (string | number)[][] = [];
  let n = rpm;
  meshes.forEach((ms, i) => {
    const r = ms.b / ms.a;
    ratio *= r;
    if (!ms.internal) sign *= -1;
    n = n / r;
    rows.push([i + 1, `${ms.a} -> ${ms.b}`, fmtEng(r), `${fmtEng(Math.abs(n))} rpm`]);
  });
  const effTot = (eff / 100) ** meshes.length;
  const valid = meshes.every((m) => m.a > 0 && m.b > 0);
  return (
    <>
      <Panel className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{t.meshes}</h3>
          <Button size="sm" variant="secondary" onClick={() => setMeshes((ms) => [...ms, { id: uid++, a: 20, b: 40, internal: false }])}>
            <Plus size={14} aria-hidden="true" />
            {t.addMesh}
          </Button>
        </div>
        {meshes.map((ms, i) => (
          <div key={ms.id} className="flex flex-wrap items-end gap-2 border-b border-border pb-2 last:border-0">
            <span className="h-9 w-5 pt-2 text-sm font-medium text-text-secondary">{i + 1}</span>
            <NumIn compact className="w-28" label={t.driver} value={ms.a} onChange={(v) => set(ms.id, { a: Math.round(v) })} min={1} />
            <NumIn compact className="w-28" label={t.driven} value={ms.b} onChange={(v) => set(ms.id, { b: Math.round(v) })} min={1} />
            <div className="w-40">
              <Select size="sm" label={t.meshType} value={ms.internal ? "int" : "ext"} onChange={(v) => set(ms.id, { internal: v === "int" })} options={[{ value: "ext", label: t.external }, { value: "int", label: t.internal }]} />
            </div>
            <IconButton label={t.remove} disabled={meshes.length < 2} onClick={() => setMeshes((ms2) => ms2.filter((x) => x.id !== ms.id))}>
              <Trash2 size={15} />
            </IconButton>
          </div>
        ))}
        <p className="text-xs text-text-tertiary">{t.trainHint}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <NumIn label={t.inputSpeed} value={rpm} onChange={setRpm} unit="rpm" min={0} />
          <NumIn label={t.inputTorque} value={T} onChange={setT} unit="N·m" min={0} />
          <NumIn label={t.meshEff} value={eff} onChange={setEff} unit="%" min={0} max={100} />
        </div>
      </Panel>
      {valid && (
        <>
          <Stats>
            <Stat label={t.totalRatio} value={`${fmtEng(ratio)} : 1`} />
            <Stat label={t.outputSpeed} value={`${fmtEng(rpm / ratio)} rpm`} hint={sign > 0 ? t.sameDir : t.oppositeDir} />
            <Stat label={t.outputTorque} value={`${fmtEng(T * ratio * effTot)} N·m`} hint={`η = ${fmtEng(effTot * 100, 3)}%`} />
            <Stat label={t.power} value={`${fmtEng((T * rpm * 2 * Math.PI) / 60 / 1000)} kW`} hint={`${t.out} ${fmtEng(((T * rpm * 2 * Math.PI) / 60 / 1000) * effTot)} kW`} />
          </Stats>
          <ResultTable head={["#", t.teeth, t.ratio, t.speedAfter]} rows={rows} />
          <Working title={t.working} lines={[`i = Π (z_driven / z_driver) = ${meshes.map((m) => `${m.b}/${m.a}`).join(" × ")} = ${fmtEng(ratio)}`, `n_out = n_in / i = ${fmtEng(rpm)} / ${fmtEng(ratio)} = ${fmtEng(rpm / ratio)} rpm`, `T_out = T_in · i · η^${meshes.length} = ${fmtEng(T)} × ${fmtEng(ratio)} × ${fmtEng(effTot)} = ${fmtEng(T * ratio * effTot)} N·m`, t.directionRule]} />
        </>
      )}
    </>
  );
}
