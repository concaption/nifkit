"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Pause, Play } from "@/components/icons";
import { Check, Controls, ErrorText, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { Diagram, Plot, fmtEng } from "./eng-plot";
import { NumIn, Working } from "./_eng-structures/ui";
import { grashof, pose } from "./_eng-structures/fourbar";

const DEG = Math.PI / 180;
const PRESETS: Record<string, [number, number, number, number, number, number]> = {
  crankRocker: [100, 40, 120, 80, 70, 30],
  doubleCrank: [40, 100, 110, 120, 60, -25],
  doubleRocker: [100, 80, 40, 120, 30, 60],
  tripleRocker: [100, 90, 120, 80, 60, 20],
  chebyshev: [100, 125, 50, 125, 25, 0],
  hoeken: [100, 50, 125, 125, 250, 0],
};

export default function FourBarLinkage({ t }: ToolProps) {
  const [preset, setPreset] = useState("crankRocker");
  const [r1, setR1] = useState(100);
  const [r2, setR2] = useState(40);
  const [r3, setR3] = useState(120);
  const [r4, setR4] = useState(80);
  const [pc, setPc] = useState(70);
  const [dl, setDl] = useState(30);
  const [branch, setBranch] = useState<1 | -1>(1);
  const [th2, setTh2] = useState(60);
  const [w2rpm, setW2rpm] = useState(60);
  const [play, setPlay] = useState(false);
  const [trace, setTrace] = useState(true);
  const dir = useRef(1);
  const raf = useRef(0);

  const apply = (k: string) => {
    setPreset(k);
    const [a, b, c, d, p, q] = PRESETS[k];
    setR1(a);
    setR2(b);
    setR3(c);
    setR4(d);
    setPc(p);
    setDl(q);
    setBranch(1);
    // start inside the feasible range
    for (let x = 0; x < 360; x++) if (pose(a, b, c, d, x * DEG, 1, p, q * DEG)) return setTh2(x);
  };

  const g = grashof(r1, r2, r3, r4);
  const w2 = (w2rpm * 2 * Math.PI) / 60;
  const cur = pose(r1, r2, r3, r4, th2 * DEG, branch, pc, dl * DEG, w2);

  // Sweep for curves and limits.
  const sweep = useMemo(() => {
    const curve: [number, number][][] = [[], []];
    const t4: [number, number][] = [], mu: [number, number][] = [], om: [number, number][] = [];
    let feasible = 0, muMin = Infinity, muMax = -Infinity;
    for (let i = 0; i <= 720; i++) {
      const x = i / 2;
      [1, -1].forEach((b, k) => {
        const q = pose(r1, r2, r3, r4, x * DEG, b as 1 | -1, pc, dl * DEG, 1);
        if (q) curve[k].push(q.P);
        else curve[k].push([NaN, NaN]);
        if (b === branch) {
          if (q) {
            feasible++;
            t4.push([x, ((q.th4 / DEG) % 360 + 360) % 360]);
            mu.push([x, q.mu / DEG]);
            om.push([x, q.w4]);
            muMin = Math.min(muMin, q.mu / DEG);
            muMax = Math.max(muMax, q.mu / DEG);
          } else {
            t4.push([x, NaN]);
            mu.push([x, NaN]);
            om.push([x, NaN]);
          }
        }
      });
    }
    // unwrap theta4 jumps for plotting
    for (let i = 1; i < t4.length; i++) if (Math.abs(t4[i][1] - t4[i - 1][1]) > 180) t4[i - 1] = [t4[i - 1][0], NaN];
    return { curve, t4, mu, om, full: feasible >= 1440 / 2 - 1, muMin, muMax };
  }, [r1, r2, r3, r4, pc, dl, branch]);

  const st = useRef({ th: th2, br: branch });
  st.current = { th: th2, br: branch };
  useEffect(() => {
    if (!play) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { th, br } = st.current;
      const speed = Math.max(10, Math.min(360, w2rpm * 6)) * dt; // degrees this frame
      let nx = th + dir.current * speed;
      let nb = br;
      if (!pose(r1, r2, r3, r4, nx * DEG, br, pc, dl * DEG)) {
        // Toggle position: reverse the input and continue on the other assembly branch.
        dir.current *= -1;
        nb = br === 1 ? -1 : 1;
        nx = th;
      }
      nx = ((nx % 360) + 360) % 360;
      st.current = { th: nx, br: nb };
      setTh2(nx);
      if (nb !== br) setBranch(nb);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [play, r1, r2, r3, r4, pc, dl, w2rpm]);

  // Drawing
  const W = 640, H = 400;
  const allPts = [[0, 0], [r1, 0], ...sweep.curve[0].filter((p) => Number.isFinite(p[0])), ...(cur ? [cur.A, cur.B, cur.P] : [])] as [number, number][];
  const xs = allPts.map((p) => p[0]), ys = allPts.map((p) => p[1]);
  const R = Math.max(r2, r3, r4);
  const x0 = Math.min(...xs, -r2) - R * 0.15, x1 = Math.max(...xs, r1 + r4) + R * 0.15, y0 = Math.min(...ys, -r2, -r4) - R * 0.15, y1 = Math.max(...ys, r2, r4) + R * 0.15;
  const s = Math.min(W / (x1 - x0), H / (y1 - y0));
  const ox = (W - (x1 - x0) * s) / 2, oy = (H - (y1 - y0) * s) / 2;
  const X = (x: number) => ox + (x - x0) * s, Y = (y: number) => H - oy - (y - y0) * s;
  const pathOf = (pts: [number, number][]) => {
    let d = "", pen = false;
    for (const p of pts) {
      if (!Number.isFinite(p[0])) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  const kindLabel = t["kind_" + g.kind];
  const valid = r1 > 0 && r2 > 0 && r3 > 0 && r4 > 0;
  const ground = (x: number) => (
    <g>
      <path d={`M${X(x)},${Y(0)} l-10,16 h20 z`} fill="var(--color-surface-section)" stroke="var(--color-text-primary)" strokeWidth={1.3} />
      {[-8, -2, 4, 10].map((o) => (
        <line key={o} x1={X(x) + o} y1={Y(0) + 16} x2={X(x) + o - 5} y2={Y(0) + 22} stroke="var(--color-text-tertiary)" />
      ))}
    </g>
  );

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select label={t.preset} value={preset} onChange={apply} options={Object.keys(PRESETS).map((k) => ({ value: k, label: t["preset_" + k] }))} />
        </div>
        <Segmented
          value={branch === 1 ? "open" : "crossed"}
          onChange={(v) => setBranch(v === "open" ? 1 : -1)}
          options={[
            { value: "open", label: t.open },
            { value: "crossed", label: t.crossed },
          ]}
          label={t.assembly}
          showLabel
        />
        <Check label={t.trace} v={trace} set={setTrace} />
      </Controls>
      <Panel className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <NumIn label={t.ground} value={r1} onChange={setR1} min={0} />
        <NumIn label={t.crank} value={r2} onChange={setR2} min={0} />
        <NumIn label={t.coupler} value={r3} onChange={setR3} min={0} />
        <NumIn label={t.rocker} value={r4} onChange={setR4} min={0} />
        <NumIn label={t.pointDist} value={pc} onChange={setPc} />
        <NumIn label={t.pointAngle} value={dl} onChange={setDl} unit="°" />
      </Panel>
      {!valid && <ErrorText msg={t.errLengths} />}
      {valid && (
        <>
          <Stats>
            <Stat label={t.grashof} value={kindLabel} hint={g.grashof ? (g.change ? "s + l = p + q" : "s + l < p + q") : "s + l > p + q"} />
            <Stat label={t.inputRotates} value={sweep.full ? t.yesFull : t.noFull} />
            <Stat label={t.muRange} value={Number.isFinite(sweep.muMin) ? `${fmtEng(sweep.muMin, 3)}° - ${fmtEng(sweep.muMax, 3)}°` : "-"} hint={sweep.muMin < 40 ? t.muWarn : t.muOk} />
            {cur && <Stat label="θ3 / θ4" value={`${fmtEng(cur.th3 / DEG, 4)}° / ${fmtEng(cur.th4 / DEG, 4)}°`} />}
            {cur && <Stat label="μ" value={`${fmtEng(cur.mu / DEG, 4)}°`} />}
            {cur && <Stat label="ω3 / ω4" value={`${fmtEng(cur.w3)} / ${fmtEng(cur.w4)}`} hint="rad/s" />}
          </Stats>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <IconButton variant="secondary" label={play ? t.pause : t.play} onClick={() => setPlay((p) => !p)}>
                {play ? <Pause size={16} /> : <Play size={16} />}
              </IconButton>
              <div className="min-w-52 flex-1">
                <Slider label={t.inputAngle} min={0} max={359} step={1} value={Math.round(th2) % 360} onChange={setTh2} formatValue={(v) => `${v}°`} />
              </div>
              <NumIn className="w-32" label="ω2" value={w2rpm} onChange={setW2rpm} unit="rpm" />
            </div>
            {!cur && <ErrorText msg={t.errAssembly} />}
            <Diagram width={W} height={H} ariaLabel={t.drawing} exportName="four-bar-linkage">
              {trace && <path d={pathOf(sweep.curve[branch === 1 ? 0 : 1])} fill="none" stroke="#a855f7" strokeWidth={1.4} />}
              {trace && <path d={pathOf(sweep.curve[branch === 1 ? 1 : 0])} fill="none" stroke="#a855f7" strokeWidth={1} strokeDasharray="3 4" opacity={0.5} />}
              <line x1={X(0)} y1={Y(0)} x2={X(r1)} y2={Y(0)} stroke="var(--color-text-tertiary)" strokeWidth={2} strokeDasharray="6 4" />
              {ground(0)}
              {ground(r1)}
              {cur && (
                <g strokeLinecap="round">
                  <polygon points={[cur.A, cur.B, cur.P].map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")} fill="#0ea5e9" fillOpacity={0.12} stroke="none" />
                  <line x1={X(0)} y1={Y(0)} x2={X(cur.A[0])} y2={Y(cur.A[1])} stroke="var(--color-brand-primary)" strokeWidth={6} />
                  <line x1={X(cur.A[0])} y1={Y(cur.A[1])} x2={X(cur.B[0])} y2={Y(cur.B[1])} stroke="#0ea5e9" strokeWidth={6} />
                  <line x1={X(r1)} y1={Y(0)} x2={X(cur.B[0])} y2={Y(cur.B[1])} stroke="#22c55e" strokeWidth={6} />
                  <line x1={X(cur.A[0])} y1={Y(cur.A[1])} x2={X(cur.P[0])} y2={Y(cur.P[1])} stroke="#0ea5e9" strokeWidth={1.5} strokeDasharray="4 3" />
                  <line x1={X(cur.B[0])} y1={Y(cur.B[1])} x2={X(cur.P[0])} y2={Y(cur.P[1])} stroke="#0ea5e9" strokeWidth={1.5} strokeDasharray="4 3" />
                  {[[0, 0], [r1, 0], cur.A, cur.B].map((p, i) => (
                    <circle key={i} cx={X(p[0])} cy={Y(p[1])} r={5} fill="var(--color-surface-card)" stroke="var(--color-text-primary)" strokeWidth={1.6} />
                  ))}
                  <circle cx={X(cur.P[0])} cy={Y(cur.P[1])} r={5} fill="#a855f7" />
                  {[
                    ["O2", [0, 0]],
                    ["O4", [r1, 0]],
                    ["A", cur.A],
                    ["B", cur.B],
                    ["P", cur.P],
                  ].map(([l, p]) => (
                    <text key={l as string} x={X((p as number[])[0]) + 8} y={Y((p as number[])[1]) - 8} fontSize="12" fill="var(--color-text-primary)">
                      {l as string}
                    </text>
                  ))}
                </g>
              )}
            </Diagram>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <h3 className="mb-2 text-sm font-semibold text-text-primary">{t.outputAngle}</h3>
              <Plot series={[{ points: sweep.t4 }]} xDomain={[0, 360]} vLines={[{ value: th2 }]} xLabel="θ2 (°)" yLabel="θ4 (°)" height={240} exportName="four-bar-output-angle" />
            </Panel>
            <Panel>
              <h3 className="mb-2 text-sm font-semibold text-text-primary">{t.transmission}</h3>
              <Plot series={[{ points: sweep.mu, color: "#f59e0b" }]} xDomain={[0, 360]} hLines={[{ value: 40, label: "40°" }, { value: 140, label: "140°" }]} vLines={[{ value: th2 }]} xLabel="θ2 (°)" yLabel="μ (°)" height={240} exportName="four-bar-transmission-angle" />
            </Panel>
          </div>
          {cur && (
            <Working
              title={t.working}
              lines={[
                `s + l = ${fmtEng(Math.min(r1, r2, r3, r4))} + ${fmtEng(Math.max(r1, r2, r3, r4))} = ${fmtEng(Math.min(r1, r2, r3, r4) + Math.max(r1, r2, r3, r4))},  p + q = ${fmtEng(r1 + r2 + r3 + r4 - Math.min(r1, r2, r3, r4) - Math.max(r1, r2, r3, r4))}  ->  ${kindLabel}`,
                `A = r2(cos θ2, sin θ2) = (${fmtEng(cur.A[0])}, ${fmtEng(cur.A[1])})`,
                `B = ${t.intersect} = (${fmtEng(cur.B[0])}, ${fmtEng(cur.B[1])})`,
                `cos μ = (r3² + r4² - |AO4|²)/(2·r3·r4)  ->  μ = ${fmtEng(cur.mu / DEG)}°`,
                `ω3 = ω2·r2·sin(θ4 - θ2) / (r3·sin(θ3 - θ4)) = ${fmtEng(cur.w3)} rad/s`,
                `ω4 = ω2·r2·sin(θ2 - θ3) / (r4·sin(θ4 - θ3)) = ${fmtEng(cur.w4)} rad/s   (ω2 = ${fmtEng(w2)} rad/s)`,
              ]}
            />
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
