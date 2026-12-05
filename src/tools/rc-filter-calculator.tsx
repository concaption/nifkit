"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Diagram, Plot, sample } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { cabs, carg, deg, fmtNum, fmtSI } from "./_eng-electrical/num";
import { type FilterKind, crossings, filterChar, filterH } from "./_eng-electrical/circuits";
import { Dot, Part, Terminal, Wire, type Kind } from "./_eng-electrical/draw";
import { Headline, Note, Qty, U, Working, qv, statFit } from "./_eng-electrical/ui";

const KINDS: FilterKind[] = ["rc-lp", "rc-hp", "rl-lp", "rl-hp", "rlc-bp", "rlc-bs", "rlc-lp", "rlc-hp"];
const TOPO: Record<FilterKind, { ser: Kind[]; sh: Kind[] }> = {
  "rc-lp": { ser: ["R"], sh: ["C"] },
  "rc-hp": { ser: ["C"], sh: ["R"] },
  "rl-lp": { ser: ["L"], sh: ["R"] },
  "rl-hp": { ser: ["R"], sh: ["L"] },
  "rlc-bp": { ser: ["L", "C"], sh: ["R"] },
  "rlc-bs": { ser: ["R"], sh: ["L", "C"] },
  "rlc-lp": { ser: ["R", "L"], sh: ["C"] },
  "rlc-hp": { ser: ["R", "C"], sh: ["L"] },
};
const uses = (k: FilterKind, p: "R" | "L" | "C") => TOPO[k].ser.includes(p) || TOPO[k].sh.includes(p);

function Schematic({ kind, vals, aria }: { kind: FilterKind; vals: Record<string, string>; aria: string }) {
  const { ser, sh } = TOPO[kind];
  const xs = 70,
    top = 50,
    bot = 230,
    xSh = 330;
  const w = (xSh - xs) / ser.length;
  const shH = (bot - top) / sh.length;
  return (
    <Diagram width={430} height={270} ariaLabel={aria} exportName={`filter-${kind}`}>
      <Terminal at={[30, top]} label="Vin" />
      <Terminal at={[30, bot]} />
      <Wire pts={[[30, top], [xs, top]]} />
      {ser.map((p, i) => (
        <Part key={i} a={[xs + i * w, top]} b={[xs + (i + 1) * w, top]} kind={p} label={p} value={vals[p]} />
      ))}
      {sh.map((p, i) => (
        <Part key={i} a={[xSh, top + i * shH]} b={[xSh, top + (i + 1) * shH]} kind={p} label={p} value={vals[p]} labelSide={-1} />
      ))}
      <Wire pts={[[30, bot], [400, bot]]} />
      <Wire pts={[[xSh, top], [400, top]]} />
      <Dot at={[xSh, top]} />
      <Dot at={[xSh, bot]} />
      <Terminal at={[400, top]} label="Vout" side="end" />
      <Terminal at={[400, bot]} side="end" />
    </Diagram>
  );
}

export default function RcFilter({ t, c }: ToolProps) {
  const [kind, setKind] = useState<FilterKind>("rc-lp");
  const [mode, setMode] = useState<"analyze" | "design">("analyze");
  const [r, setR] = useState("1");
  const [ru, setRu] = useState("k");
  const [l, setL] = useState("10");
  const [lu, setLu] = useState("m");
  const [cap, setCap] = useState("100");
  const [cu, setCu] = useState("n");
  const [ft, setFt] = useState("1");
  const [ftu, setFtu] = useState("k");
  const [q, setQ] = useState("0.707");

  const isRlc = kind.startsWith("rlc");
  const Ft = qv(ft, U.hz, ftu),
    Qt = qv(q, undefined, undefined);
  let R = qv(r, U.ohm, ru),
    L = qv(l, U.henry, lu),
    C = qv(cap, U.farad, cu);
  const designLines: string[] = [];
  if (mode === "design" && Ft > 0) {
    const w0 = 2 * Math.PI * Ft;
    if (kind.startsWith("rc")) {
      R = 1 / (w0 * C);
      designLines.push(`R = 1 / (2π fc C) = ${fmtSI(R, "Ω")}`);
    } else if (kind.startsWith("rl-")) {
      R = w0 * L;
      designLines.push(`R = 2π fc L = ${fmtSI(R, "Ω")}`);
    } else if (Qt > 0) {
      L = 1 / (w0 * w0 * C);
      R = Math.sqrt(L / C) / Qt;
      designLines.push(`L = 1 / ((2π f0)² C) = ${fmtSI(L, "H")}`, `R = √(L/C) / Q = ${fmtSI(R, "Ω")}`);
    }
  }
  const ok = R > 0 && (!uses(kind, "L") || L > 0) && (!uses(kind, "C") || C > 0);
  const ch = ok ? filterChar(kind, R, L, C) : null;
  const H = (f: number) => filterH(kind, R, L, C, f);
  const f0 = ch?.f0 ?? 1;
  const span: [number, number] = [f0 / 1000, f0 * 1000];
  const pts = useMemo(() => {
    if (!ok) return null;
    const mag = sample((f) => 20 * Math.log10(cabs(filterH(kind, R, L, C, f))), span[0], span[1], 500, true);
    const ph = sample((f) => deg(carg(filterH(kind, R, L, C, f))), span[0], span[1], 500, true);
    return { mag, ph };
  }, [ok, kind, R, L, C]);
  const maxMag = 1; // passband gain of these unloaded dividers
  const cross = ok ? crossings((f) => cabs(H(f)), maxMag * Math.SQRT1_2, span[0], span[1]) : [];
  const vals = { R: fmtSI(R, "Ω", 3), L: fmtSI(L, "H", 3), C: fmtSI(C, "F", 3) };

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.type} value={kind} onChange={(v) => setKind(v as FilterKind)} options={KINDS.map((k) => ({ value: k, label: t["k_" + k] }))} containerClassName="w-full sm:w-72" />
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.mode}
          options={[
            { value: "analyze", label: t.analyze },
            { value: "design", label: t.design },
          ]}
        />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {mode === "design" && <Qty label={isRlc ? t.f0 : t.fc} value={ft} onChange={setFt} units={U.hz} unit={ftu} onUnit={setFtu} />}
        {mode === "design" && isRlc && <Qty label="Q" value={q} onChange={setQ} hint={t.qHint} />}
        {mode === "analyze" && uses(kind, "R") && <Qty label="R" value={r} onChange={setR} units={U.ohm} unit={ru} onUnit={setRu} />}
        {uses(kind, "L") && (mode === "analyze" || kind.startsWith("rl-")) && <Qty label="L" value={l} onChange={setL} units={U.henry} unit={lu} onUnit={setLu} />}
        {uses(kind, "C") && <Qty label="C" value={cap} onChange={setCap} units={U.farad} unit={cu} onUnit={setCu} />}
      </Controls>
      {ok && ch && pts ? (
        <>
          <Headline
            label={isRlc ? (kind === "rlc-bp" || kind === "rlc-bs" ? t.center : t.f0) : t.fc}
            value={fmtSI(ch.f0, "Hz")}
            sub={isRlc ? fmt(t.qIs, { q: fmtNum(ch.Q) }) : t.minus3}
            copy={String(ch.f0)}
            c={c}
          />
          <Stats className={statFit}>
            {mode === "design" && <Stat label="R" value={vals.R} />}
            {mode === "design" && isRlc && <Stat label="L" value={vals.L} />}
            {isRlc && <Stat label="Q" value={fmtNum(ch.Q)} hint={ch.Q > 0.5 ? t.under : ch.Q === 0.5 ? t.critical : t.over} />}
            {cross.map((f, i) => (
              <Stat key={i} label={fmt(t.cross, { n: i + 1 })} value={fmtSI(f, "Hz")} />
            ))}
            {cross.length === 2 && <Stat label={kind === "rlc-bs" ? t.stopBw : t.bw} value={fmtSI(cross[1] - cross[0], "Hz")} />}
            {!isRlc && <Stat label="τ" value={fmtSI(kind.startsWith("rc") ? R * C : L / R, "s")} hint={t.tau} />}
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <Schematic kind={kind} vals={vals} aria={t["k_" + kind]} />
            </div>
            <Working
              title={t.working}
              lines={[
                ...designLines,
                kind.startsWith("rc") && `fc = 1 / (2π R C) = 1 / (2π × ${fmtNum(R)} × ${fmtNum(C)}) = ${fmtSI(ch.f0, "Hz")}`,
                kind.startsWith("rl-") && `fc = R / (2π L) = ${fmtNum(R)} / (2π × ${fmtNum(L)}) = ${fmtSI(ch.f0, "Hz")}`,
                isRlc && `f0 = 1 / (2π √(L C)) = ${fmtSI(ch.f0, "Hz")}`,
                isRlc && `Q = (1/R) √(L/C) = ${fmtNum(ch.Q)}`,
                isRlc && (kind === "rlc-bp" || kind === "rlc-bs") && `BW = f0 / Q = R / (2π L) = ${fmtSI(ch.f0 / ch.Q, "Hz")}`,
                `H(jω) = Zout / Ztotal`,
              ]}
            />
          </div>
          <div className="panel space-y-4">
            <Plot
              series={[{ points: pts.mag, label: t.magnitude }]}
              xLog
              xLabel={t.freqHz}
              yLabel={t.gainDb}
              yDomain={[Math.max(-80, Math.min(...pts.mag.map((p) => p[1]).filter(Number.isFinite)) - 3), Math.max(3, Math.max(...pts.mag.map((p) => p[1]).filter(Number.isFinite)) + 3)]}
              hLines={[{ value: 20 * Math.log10(maxMag) - 3.0103, label: "-3 dB" }]}
              vLines={[{ value: ch.f0, label: isRlc ? "f0" : "fc" }]}
              markers={cross.map((f) => ({ x: f, y: 20 * Math.log10(cabs(H(f))) }))}
              height={280}
              exportName={`filter-${kind}-magnitude`}
              ariaLabel={t.magnitude}
            />
            <Plot series={[{ points: pts.ph, label: t.phase, color: "#0ea5e9" }]} xLog xLabel={t.freqHz} yLabel={t.phaseDeg} yDomain={[-190, 190]} vLines={[{ value: ch.f0 }]} height={220} exportName={`filter-${kind}-phase`} ariaLabel={t.phase} />
          </div>
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
