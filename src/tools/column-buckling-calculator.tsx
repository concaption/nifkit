"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { Diagram, Plot, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, Working } from "./_eng-structures/ui";
import { UNITS, type UnitSys, convertUnit } from "./_eng-structures/units";

type Sec = "direct" | "circle" | "rect" | "pipe" | "tube";
type End = "pp" | "ff" | "fp" | "fx" | "custom";
const K: Record<End, [number, number]> = { pp: [1, 1], fx: [2, 2.1], fp: [0.699, 0.8], ff: [0.5, 0.65], custom: [1, 1] };

export default function ColumnBucklingCalculator({ t }: ToolProps) {
  const [sys, setSys] = useState<UnitSys>("si");
  const [L, setL] = useState(3);
  const [E, setE] = useState(200);
  const [fy, setFy] = useState(250);
  const [sec, setSec] = useState<Sec>("pipe");
  const [g, setG] = useState({ A: 3000, I: 5e6, d: 60, b: 50, h: 100, D: 114.3, tw: 6 });
  const [end, setEnd] = useState<End>("pp");
  const [design, setDesign] = useState(false);
  const [kc, setKc] = useState(1);
  const [fs, setFs] = useState(2);
  const [P, setP] = useState(150);
  const U = UNITS[sys];
  const lu = sys === "si" ? "mm" : "in";
  const lf = sys === "si" ? 1e-3 : 0.0254;

  const switchSys = (v: UnitSys) => {
    const c = (x: number, k: Parameters<typeof convertUnit>[1]) => convertUnit(x, k, sys, v);
    const r = (x: number) => +((x * (sys === "si" ? 1e-3 : 0.0254)) / (v === "si" ? 1e-3 : 0.0254)).toPrecision(4);
    setL(c(L, "len"));
    setE(c(E, "E"));
    setFy(c(fy, "stress"));
    setP(c(P, "force"));
    setG({ A: c(g.A, "area"), I: c(g.I, "I"), d: r(g.d), b: r(g.b), h: r(g.h), D: r(g.D), tw: r(g.tw) });
    setSys(v);
  };

  // Section A and Imin in SI.
  const s = useMemo(() => {
    const m = lf;
    switch (sec) {
      case "direct":
        return { A: g.A * U.area.f, I: g.I * U.I.f, ok: g.A > 0 && g.I > 0 };
      case "circle": {
        const d = g.d * m;
        return { A: (Math.PI * d * d) / 4, I: (Math.PI * d ** 4) / 64, ok: d > 0 };
      }
      case "rect": {
        const b = g.b * m, h = g.h * m;
        return { A: b * h, I: (Math.max(b, h) * Math.min(b, h) ** 3) / 12, ok: b > 0 && h > 0 };
      }
      case "pipe": {
        const D = g.D * m, di = (g.D - 2 * g.tw) * m;
        return { A: (Math.PI * (D * D - di * di)) / 4, I: (Math.PI * (D ** 4 - di ** 4)) / 64, ok: D > 0 && di >= 0 && g.tw > 0 };
      }
      case "tube": {
        const B = g.b * m, bi = (g.b - 2 * g.tw) * m;
        return { A: B * B - bi * bi, I: (B ** 4 - bi ** 4) / 12, ok: B > 0 && bi >= 0 && g.tw > 0 };
      }
    }
  }, [sec, g, U, lf]);

  const k = end === "custom" ? kc : K[end][design ? 1 : 0];
  const Ls = L * U.len.f, Es = E * U.E.f, Fy = fy * U.stress.f;
  const Le = k * Ls;
  const r = Math.sqrt(s.I / s.A);
  const lam = Le / r;
  const Cc = Math.sqrt((2 * Math.PI ** 2 * Es) / Fy);
  const sEuler = (Math.PI ** 2 * Es) / lam ** 2;
  const sJohn = Fy - ((Fy / (2 * Math.PI)) ** 2 / Es) * lam ** 2;
  const useJ = lam < Cc;
  const sCr = useJ ? sJohn : sEuler;
  const Pcr = sCr * s.A;
  const PEuler = (Math.PI ** 2 * Es * s.I) / Le ** 2;
  const Pall = Pcr / fs;
  const Pap = P * U.force.f;
  const valid = s.ok && Ls > 0 && Es > 0 && Fy > 0 && k > 0;

  const dS = (v: number) => v / U.stress.f;
  const dF = (v: number) => v / U.force.f;
  const lamMax = Math.max(250, lam * 1.3);
  const curveE: [number, number][] = [];
  const curveJ: [number, number][] = [];
  for (let i = 1; i <= 300; i++) {
    const x = (lamMax * i) / 300;
    curveE.push([x, Math.min(dS((Math.PI ** 2 * Es) / x ** 2), dS(Fy) * 3)]);
    if (x <= Cc) curveJ.push([x, dS(Fy - ((Fy / (2 * Math.PI)) ** 2 / Es) * x * x)]);
  }
  curveJ.unshift([0, dS(Fy)]);

  const endOpts: { value: End; label: string }[] = [
    { value: "pp", label: t.end_pp },
    { value: "fx", label: t.end_fx },
    { value: "fp", label: t.end_fp },
    { value: "ff", label: t.end_ff },
    { value: "custom", label: t.end_custom },
  ];
  const secOpts = [
    { value: "pipe", label: t.sec_pipe },
    { value: "tube", label: t.sec_tube },
    { value: "circle", label: t.sec_circle },
    { value: "rect", label: t.sec_rect },
    { value: "direct", label: t.sec_direct },
  ];
  const fld = (key: keyof typeof g, label: string) => <NumIn key={key} label={label} value={g[key]} onChange={(v) => setG((o) => ({ ...o, [key]: v }))} unit={key === "A" ? U.area.u : key === "I" ? U.I.u : lu} min={0} />;

  // Buckled shape sketch for the end condition.
  const shape = (() => {
    const H = 150, W = 120, x0 = 60, top = 12, bot = top + H;
    const raw: number[] = [];
    for (let i = 0; i <= 40; i++) {
      const y = i / 40;
      let dx = 0;
      if (end === "pp" || end === "custom") dx = Math.sin(Math.PI * y);
      else if (end === "fx") dx = 1 - Math.cos((Math.PI * y) / 2);
      else if (end === "ff") dx = (1 - Math.cos(2 * Math.PI * y)) / 2;
      else {
        // Fixed at the bottom, pinned at the top: v = sin kz - k cos kz - kz + k, with tan k = k (k = 4.4934).
        const kk = 4.4934;
        dx = Math.sin(kk * y) - kk * Math.cos(kk * y) - kk * y + kk;
      }
      raw.push(dx);
    }
    const mx = Math.max(...raw.map(Math.abs)) || 1;
    const pts = raw.map((dx, i) => `${x0 + (dx / mx) * 26},${bot - (i / 40) * H}`);
    const fixedTop = end === "ff";
    const fixedBot = end !== "pp" && end !== "custom";
    const hatch = (y: number) => (
      <g>
        <line x1={x0 - 22} x2={x0 + 22} y1={y} y2={y} stroke="var(--color-text-primary)" strokeWidth={2} />
        {[-18, -9, 0, 9, 18].map((o) => (
          <line key={o} x1={x0 + o} y1={y} x2={x0 + o - 6} y2={y + (y > 80 ? 7 : -7)} stroke="var(--color-text-tertiary)" />
        ))}
      </g>
    );
    return (
      <Diagram width={W} height={H + 26} ariaLabel={t.shapeAria}>
        <line x1={x0} x2={x0} y1={top} y2={bot} stroke="var(--color-border)" strokeDasharray="4 3" />
        <polyline points={pts.join(" ")} fill="none" stroke="var(--color-brand-primary)" strokeWidth={3} />
        {fixedBot ? hatch(bot) : <path d={`M${x0},${bot} l-8,12 h16 z`} fill="none" stroke="var(--color-text-primary)" />}
        {end === "fx" ? null : fixedTop ? hatch(top) : <path d={`M${x0},${top} l-8,-10 h16 z`} fill="none" stroke="var(--color-text-primary)" />}
        <text x={x0 + 30} y={top + H / 2} fontSize="11" fill="var(--color-text-secondary)">
          K = {fmtEng(k, 3)}
        </text>
      </Diagram>
    );
  })();

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={sys} onChange={switchSys} options={[{ value: "si" as UnitSys, label: "SI" }, { value: "imp" as UnitSys, label: "US" }]} label={t.units} showLabel />
        <div className="min-w-52 flex-1">
          <Select label={t.endCondition} value={end} onChange={(v) => setEnd(v as End)} options={endOpts} />
        </div>
        {end === "custom" ? <NumIn className="w-28" label="K" value={kc} onChange={setKc} min={0} /> : <Check label={t.designK} v={design} set={setDesign} />}
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
        <Panel className="space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <NumIn label={t.length} value={L} onChange={setL} unit={U.len.u} min={0} />
            <NumIn label="E" value={E} onChange={setE} unit={U.E.u} min={0} />
            <NumIn label={t.yield} value={fy} onChange={setFy} unit={U.stress.u} min={0} />
            <NumIn label={t.fs} value={fs} onChange={setFs} min={0} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="col-span-2">
              <Select label={t.section} value={sec} onChange={(v) => setSec(v as Sec)} options={secOpts} />
            </div>
            {sec === "direct" && [fld("A", t.area), fld("I", t.inertia)]}
            {sec === "circle" && fld("d", t.dia)}
            {sec === "rect" && [fld("b", "b"), fld("h", "h")]}
            {sec === "pipe" && [fld("D", t.outerD), fld("tw", t.wall)]}
            {sec === "tube" && [fld("b", t.outerB), fld("tw", t.wall)]}
          </div>
          <NumIn className="max-w-56" label={t.applied} value={P} onChange={setP} unit={U.force.u} min={0} />
        </Panel>
        <Panel className="flex items-center justify-center lg:w-44">{shape}</Panel>
      </div>
      {!valid && <ErrorText msg={t.errInput} />}
      {valid && (
        <>
          <Stats>
            <Stat label={t.slenderness} value={fmtEng(lam)} hint={`Le = ${fmtEng(Le / U.len.f)} ${U.len.u}, r = ${fmtEng(r / lf)} ${lu}`} />
            <Stat label="Cc" value={fmtEng(Cc)} hint={useJ ? t.intermediate : t.long} />
            <Stat label={t.critStress} value={`${fmtEng(dS(sCr))} ${U.stress.u}`} hint={useJ ? "Johnson" : "Euler"} />
            <Stat label={t.critLoad} value={`${fmtEng(dF(Pcr))} ${U.force.u}`} />
            <Stat label={t.eulerLoad} value={`${fmtEng(dF(PEuler))} ${U.force.u}`} hint={useJ ? t.eulerNotValid : undefined} />
            <Stat label={t.allowable} value={`${fmtEng(dF(Pall))} ${U.force.u}`} hint={`FS = ${fmtEng(fs)}`} />
            <Stat label={t.utilization} value={`${fmtEng((Pap / Pall) * 100, 3)}%`} hint={Pap <= Pall ? t.ok : t.fails} />
            <Stat label={t.squash} value={`${fmtEng(dF(Fy * s.A))} ${U.force.u}`} hint="A·σy" />
          </Stats>
          <Panel>
            <Plot
              series={[
                { points: curveE, label: "Euler", color: "#0ea5e9", dashed: true },
                { points: curveJ, label: "Johnson", color: "#f59e0b" },
                {
                  points: (() => {
                    const pts: [number, number][] = [];
                    for (let i = 0; i <= 300; i++) {
                      const x = (lamMax * i) / 300;
                      pts.push([x, dS(x < Cc ? Fy - ((Fy / (2 * Math.PI)) ** 2 / Es) * x * x : (Math.PI ** 2 * Es) / x ** 2)]);
                    }
                    return pts;
                  })(),
                  label: t.governing,
                  width: 3,
                },
              ]}
              hLines={[{ value: dS(Fy), label: "σy" }]}
              vLines={[{ value: Cc, label: "Cc" }]}
              markers={[{ x: lam, y: dS(sCr), label: `${fmtEng(lam, 3)}, ${fmtEng(dS(sCr), 3)}` }]}
              yDomain={[0, dS(Fy) * 1.2]}
              xDomain={[0, lamMax]}
              xLabel={t.slendernessAxis}
              yLabel={`σcr (${U.stress.u})`}
              exportName="column-buckling-curve"
            />
          </Panel>
          <Working
            title={t.working}
            lines={[
              `Le = K·L = ${fmtEng(k)} × ${fmtEng(L)} = ${fmtEng(Le / U.len.f)} ${U.len.u}`,
              `r = √(I/A) = √(${fmtEng(s.I / lf ** 4)} / ${fmtEng(s.A / lf ** 2)}) = ${fmtEng(r / lf)} ${lu}`,
              `λ = Le/r = ${fmtEng(lam)}`,
              `Cc = √(2π²E/σy) = √(2π² × ${fmtEng(E)} / ${fmtEng(fy)} ${sys === "si" ? "× 1000" : ""}) = ${fmtEng(Cc)}`,
              `σE = π²E/λ² = ${fmtEng(dS(sEuler))} ${U.stress.u}`,
              useJ
                ? `λ < Cc  ->  Johnson: σcr = σy - (σy/2π)²·λ²/E = ${fmtEng(fy)} - (${fmtEng(fy)}/2π)² × ${fmtEng(lam)}² / ${fmtEng(dS(Es))} = ${fmtEng(dS(sJohn))} ${U.stress.u}`
                : `λ ≥ Cc  ->  ${t.eulerGoverns}: σcr = ${fmtEng(dS(sEuler))} ${U.stress.u}`,
              `Pcr = σcr·A = ${fmtEng(dS(sCr))} × ${fmtEng(s.A / U.area.f)} ${U.area.u} = ${fmtEng(dF(Pcr))} ${U.force.u}`,
              `P_allow = Pcr / FS = ${fmtEng(dF(Pcr))} / ${fmtEng(fs)} = ${fmtEng(dF(Pall))} ${U.force.u}`,
            ]}
          />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
