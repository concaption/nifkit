"use client";
import { type PointerEvent, useState } from "react";
import { Diagram } from "./eng-plot";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { type C, cabs, carg, cinv, cpolar, cscale, cx, deg, fmtC, fmtNum, fmtSI, rad } from "./_eng-electrical/num";
import { gammaOf, lMatch, stubMatch, zOfGamma } from "./_eng-electrical/circuits";
import { ACC, INK, SUB } from "./_eng-electrical/draw";
import { Headline, Note, Qty, Table, U, Working, qv, statFit } from "./_eng-electrical/ui";

const S = 500,
  CEN = 250,
  RAD = 225;
const px = (g: C): [number, number] => [CEN + g.re * RAD, CEN - g.im * RAD];
const R_VALS = [0.2, 0.5, 1, 2, 5];
const X_VALS = [0.2, 0.5, 1, 2, 5];

function Chart({ g, gin, showY, aria, onPick }: { g: C; gin: C | null; showY: boolean; aria: string; onPick: (g: C) => void }) {
  const grid = (sign: 1 | -1, stroke: string, dash?: string) => (
    <g stroke={stroke} strokeWidth={1} fill="none" strokeDasharray={dash} clipPath="url(#smith-clip)">
      {R_VALS.map((r) => (
        <circle key={"r" + r} cx={CEN + sign * (r / (1 + r)) * RAD} cy={CEN} r={RAD / (1 + r)} />
      ))}
      {X_VALS.flatMap((x) => [x, -x]).map((x) => (
        <circle key={"x" + x} cx={CEN + sign * RAD} cy={CEN - (sign * RAD) / x} r={RAD / Math.abs(x)} />
      ))}
    </g>
  );
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointermove" && e.buttons !== 1) return;
    if (!(e.target as Element).closest("svg")) return;
    const svg = e.currentTarget.querySelector("svg");
    if (!svg) return;
    const b = svg.getBoundingClientRect();
    const x = ((e.clientX - b.left) / b.width) * S,
      y = ((e.clientY - b.top) / b.height) * S;
    let gr = cx((x - CEN) / RAD, (CEN - y) / RAD);
    const m = cabs(gr);
    if (m > 0.995) gr = cscale(gr, 0.995 / m);
    onPick(gr);
  };
  const m = cabs(g);
  const [gx, gy] = px(g);
  const [yx, yy] = px(cscale(g, -1));
  return (
    <div onPointerDown={pick} onPointerMove={pick} className="cursor-crosshair touch-none">
      <Diagram width={S} height={S} ariaLabel={aria} exportName="smith-chart">
        <defs>
          <clipPath id="smith-clip">
            <circle cx={CEN} cy={CEN} r={RAD} />
          </clipPath>
        </defs>
        <circle cx={CEN} cy={CEN} r={RAD} fill="var(--color-surface-card)" stroke={INK} strokeWidth={1.5} />
        {showY && grid(-1, "#0ea5e9", "3 3")}
        {grid(1, "var(--color-border)")}
        <line x1={CEN - RAD} y1={CEN} x2={CEN + RAD} y2={CEN} stroke="var(--color-text-tertiary)" />
        {R_VALS.map((r) => (
          <text key={r} x={CEN + ((r - 1) / (r + 1)) * RAD + 3} y={CEN - 4} fontSize={10} fill={SUB}>
            {r}
          </text>
        ))}
        {X_VALS.flatMap((x) => [x, -x]).map((x) => {
          const gg = gammaOf(cx(0, x), 1);
          const [tx, ty] = px(cscale(gg, 1.06));
          return (
            <text key={x} x={tx} y={ty} fontSize={10} fill={SUB} textAnchor="middle" dominantBaseline="middle">
              {x > 0 ? `+j${x}` : `-j${-x}`}
            </text>
          );
        })}
        {/* VSWR circle */}
        <circle cx={CEN} cy={CEN} r={m * RAD} fill="none" stroke={ACC} strokeWidth={1.5} strokeDasharray="5 4" />
        {gin && (
          <>
            <path
              d={(() => {
                // arc from load toward generator (clockwise)
                const a0 = carg(g),
                  a1 = carg(gin);
                let sweep = a0 - a1;
                while (sweep < 0) sweep += 2 * Math.PI;
                const n = 60;
                let d = "";
                for (let i = 0; i <= n; i++) {
                  const [x, y] = px(cpolar(m, a0 - (sweep * i) / n));
                  d += `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
                }
                return d;
              })()}
              fill="none"
              stroke="#22c55e"
              strokeWidth={3}
            />
            <circle cx={px(gin)[0]} cy={px(gin)[1]} r={6} fill="#22c55e" stroke="var(--color-surface-card)" strokeWidth={1.5} />
            <text x={px(gin)[0] + 9} y={px(gin)[1] + 14} fontSize={12} fill={INK} fontWeight={600}>
              Zin
            </text>
          </>
        )}
        <line x1={CEN} y1={CEN} x2={gx} y2={gy} stroke={ACC} strokeWidth={1.5} />
        <circle cx={yx} cy={yy} r={5} fill="#0ea5e9" stroke="var(--color-surface-card)" strokeWidth={1.5} />
        <text x={yx + 8} y={yy - 8} fontSize={12} fill={INK} fontWeight={600}>
          y
        </text>
        <circle cx={gx} cy={gy} r={6.5} fill={ACC} stroke="var(--color-surface-card)" strokeWidth={1.5} />
        <text x={gx + 9} y={gy - 9} fontSize={12} fill={INK} fontWeight={600}>
          zL
        </text>
      </Diagram>
    </div>
  );
}

const lc = (react: number, w: number, isSusceptance: boolean, t: Record<string, string>) => {
  // returns "C 1.2 pF" or "L 3.4 nH"
  if (!Number.isFinite(react) || react === 0) return "-";
  if (isSusceptance) return react > 0 ? `${t.cap} ${fmtSI(react / w, "F")}` : `${t.ind} ${fmtSI(-1 / (w * react), "H")}`;
  return react > 0 ? `${t.ind} ${fmtSI(react / w, "H")}` : `${t.cap} ${fmtSI(-1 / (w * react), "F")}`;
};

export default function SmithChart({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"z" | "g">("z");
  const [z0, setZ0] = useState("50");
  const [r, setR] = useState("25");
  const [x, setX] = useState("-35");
  const [gm, setGm] = useState("0.5");
  const [ga, setGa] = useState("45");
  const [f, setF] = useState("1");
  const [fu, setFu] = useState("G");
  const [len, setLen] = useState("0.1");
  const [showY, setShowY] = useState(false);

  const Z0 = qv(z0, undefined, undefined);
  const F = qv(f, U.hz, fu);
  const w = 2 * Math.PI * F;
  let Z: C, G: C;
  if (mode === "z") {
    Z = cx(qv(r, undefined, undefined), qv(x, undefined, undefined));
    G = gammaOf(Z, Z0);
  } else {
    G = cpolar(qv(gm, undefined, undefined), rad(qv(ga, undefined, undefined)));
    Z = zOfGamma(G, Z0);
  }
  const ok = Z0 > 0 && Number.isFinite(G.re) && Number.isFinite(G.im) && cabs(G) <= 1 + 1e-12 && Z.re >= 0;
  const m = cabs(G);
  const vswr = m < 1 ? (1 + m) / (1 - m) : Infinity;
  const rl = -20 * Math.log10(m);
  const ml = -10 * Math.log10(1 - m * m);
  const zn = cscale(Z, 1 / Z0);
  const Y = cinv(Z);
  const dl = qv(len, undefined, undefined);
  const gin = ok && dl > 0 ? cpolar(m, carg(G) - 4 * Math.PI * dl) : null;
  const Zin = gin ? zOfGamma(gin, Z0) : null;
  const lsol = ok && Z.re > 0 ? lMatch(Z, Z0) : [];
  const ssol = ok && Z.re > 0 ? stubMatch(Z, Z0) : [];

  const onPick = (g: C) => {
    const zz = zOfGamma(g, Z0 > 0 ? Z0 : 50);
    setMode("z");
    setR(String(+zz.re.toPrecision(4)));
    setX(String(+zz.im.toPrecision(4)));
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.input}
          options={[
            { value: "z", label: t.byZ },
            { value: "g", label: t.byG },
          ]}
        />
        <Check label={t.showY} v={showY} set={setShowY} />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Qty label="Z0" value={z0} onChange={setZ0} suffix="Ω" />
        {mode === "z" ? (
          <>
            <Qty label={t.rl} value={r} onChange={setR} suffix="Ω" />
            <Qty label={t.xl} value={x} onChange={setX} suffix="Ω" hint={t.xHint} />
          </>
        ) : (
          <>
            <Qty label="|Γ|" value={gm} onChange={setGm} hint="0 to 1" />
            <Qty label={t.angle} value={ga} onChange={setGa} suffix="°" />
          </>
        )}
        <Qty label={t.freq} value={f} onChange={setF} units={U.hz} unit={fu} onUnit={setFu} hint={t.freqHint} />
        <Qty label={t.line} value={len} onChange={setLen} suffix="λ" hint={t.lineHint} />
      </Controls>
      {ok ? (
        <>
          <Headline label="Γ" value={`${fmtNum(m, 4)} ∠ ${deg(carg(G)).toFixed(2)}°`} sub={`ZL = ${fmtC(Z, "Ω")} · z = ${fmtC(zn)}`} copy={`${G.re} ${G.im >= 0 ? "+" : "-"} j${Math.abs(G.im)}`} c={c} />
          <Stats className={statFit}>
            <Stat label="VSWR" value={Number.isFinite(vswr) ? fmtNum(vswr, 4) : "∞"} />
            <Stat label={t.returnLoss} value={Number.isFinite(rl) ? `${rl.toFixed(2)} dB` : "∞"} />
            <Stat label={t.mismatch} value={Number.isFinite(ml) ? `${ml.toFixed(3)} dB` : "∞"} hint={fmt(t.delivered, { p: ((1 - m * m) * 100).toFixed(1) })} />
            <Stat label={t.admittance} value={`${fmtC(cscale(Y, 1000), "mS", 3)}`} hint={`y = ${fmtC(cscale(Y, Z0), "", 3)}`} />
            {Zin && <Stat label={fmt(t.zin, { l: fmtNum(dl) })} value={fmtC(Zin, "Ω", 4)} />}
          </Stats>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="panel">
              <Chart g={G} gin={gin} showY={showY} aria={t.chart} onPick={onPick} />
              <p className="mt-1 text-xs text-text-tertiary">{t.clickHint}</p>
            </div>
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="text-sm font-medium text-text-primary">{t.lTitle}</div>
                {lsol.length ? (
                  <Table
                    head={["#", t.atLoad, t.towardSource]}
                    rows={lsol.map((s, i) => {
                      const ser = s.X === 0 ? "-" : `${t.series} ${lc(s.X, w, false, t)}`;
                      const sh = s.B === 0 ? "-" : `${t.shunt} ${lc(s.B, w, true, t)}`;
                      return [String(i + 1), s.topology === "shunt-first" ? sh : ser, s.topology === "shunt-first" ? ser : sh];
                    })}
                  />
                ) : (
                  <Note>{t.noL}</Note>
                )}
              </div>
              <div className="space-y-2">
                <div className="text-sm font-medium text-text-primary">{t.stubTitle}</div>
                {ssol.length ? (
                  <Table head={["#", t.dist, t.open, t.short]} rows={ssol.map((s, i) => [String(i + 1), `${s.d.toFixed(4)} λ`, `${s.open.toFixed(4)} λ`, `${s.short.toFixed(4)} λ`])} />
                ) : (
                  <Note>{t.noL}</Note>
                )}
              </div>
              <Working
                title={t.working}
                lines={[
                  `Γ = (ZL - Z0) / (ZL + Z0) = ${fmtC(G, "", 4)}`,
                  `VSWR = (1 + |Γ|) / (1 - |Γ|) = ${fmtNum(vswr, 4)}`,
                  `RL = -20 log10|Γ| = ${Number.isFinite(rl) ? rl.toFixed(2) : "∞"} dB`,
                  Zin && `Γin = Γ e^(-j4π d/λ), Zin = Z0 (1 + Γin) / (1 - Γin) = ${fmtC(Zin, "Ω", 4)}`,
                ]}
              />
            </div>
          </div>
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
