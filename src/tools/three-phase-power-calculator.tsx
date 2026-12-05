"use client";
import { useState } from "react";
import { Diagram } from "./eng-plot";
import { Check, Controls, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { cabs, carg, cpolar, csub, cx, deg, fmtC, fmtNum, fmtSI, rad } from "./_eng-electrical/num";
import { deltaToStar, starToDelta } from "./_eng-electrical/circuits";
import { type Phasor, PhasorPlot } from "./_eng-electrical/phasor";
import { INK, Part, Txt, Wire, Dot } from "./_eng-electrical/draw";
import { Headline, Note, Qty, Table, U, Working, qv, statFit } from "./_eng-electrical/ui";

const S3 = Math.sqrt(3);

function YDDiagram({ aria, star, delta }: { aria: string; star: string[]; delta: string[] }) {
  // star on the left, delta on the right
  const A: [number, number] = [90, 40],
    B: [number, number] = [20, 200],
    Cn: [number, number] = [160, 200],
    N: [number, number] = [90, 140];
  const a2: [number, number] = [340, 40],
    b2: [number, number] = [270, 200],
    c2: [number, number] = [410, 200];
  return (
    <Diagram width={440} height={240} ariaLabel={aria} exportName="star-delta">
      <Part a={A} b={N} kind="R" label="Za" value={star[0]} />
      <Part a={B} b={N} kind="R" label="" />
      <Part a={Cn} b={N} kind="R" label="" />
      <Txt at={[20, 222]} size={12}>{`Zb ${star[1]}`}</Txt>
      <Txt at={[160, 222]} size={12}>{`Zc ${star[2]}`}</Txt>
      <Dot at={N} />
      {[A, B, Cn].map((p, i) => (
        <Txt key={i} at={[p[0] + (i === 0 ? 0 : i === 1 ? -12 : 12), p[1] - 12]} weight={700}>
          {"abc"[i]}
        </Txt>
      ))}
      <Part a={a2} b={b2} kind="R" label="Zab" value={delta[0]} labelSide={1} />
      <Part a={c2} b={a2} kind="R" label="Zca" value={delta[2]} labelSide={1} />
      <Part a={b2} b={c2} kind="R" label="Zbc" value={delta[1]} labelSide={-1} />
      {[a2, b2, c2].map((p, i) => (
        <g key={i}>
          <Dot at={p} />
          <Txt at={[p[0] + (i === 0 ? 0 : i === 1 ? -12 : 12), p[1] - 12]} weight={700}>
            {"abc"[i]}
          </Txt>
        </g>
      ))}
      <Wire pts={[[205, 120], [235, 120]]} color={INK} />
      <path d="M235,114 L245,120 L235,126 Z" fill={INK} />
      <path d="M205,114 L195,120 L205,126 Z" fill={INK} />
    </Diagram>
  );
}

export default function ThreePhase({ t, c }: ToolProps) {
  const [tab, setTab] = useState<"power" | "transform">("power");
  const [conn, setConn] = useState<"star" | "delta">("star");
  const [mode, setMode] = useState<"current" | "power">("current");
  const [vl, setVl] = useState("400");
  const [il, setIl] = useState("25");
  const [p, setP] = useState("15");
  const [pu, setPu] = useState("kW");
  const [pf, setPf] = useState("0.85");
  const [lead, setLead] = useState(false);
  const [f, setF] = useState("50");
  const [dir, setDir] = useState<"d2y" | "y2d">("d2y");
  const [z, setZ] = useState<string[][]>([
    ["30", "0"],
    ["30", "0"],
    ["30", "0"],
  ]);

  const VL = qv(vl, U.volt, "1");
  const PF = Number(pf);
  const pfOk = PF > 0 && PF <= 1;
  let IL = qv(il, U.amp, "1");
  const Pin = qv(p, U.kw, pu) * 1e3;
  if (mode === "power") IL = Pin / (S3 * VL * PF);
  const ok = VL > 0 && IL > 0 && pfOk;
  const S = S3 * VL * IL;
  const P = S * PF;
  const Q = S * Math.sin(Math.acos(PF)) * (lead ? -1 : 1);
  const Vph = conn === "star" ? VL / S3 : VL;
  const Iph = conn === "star" ? IL : IL / S3;
  const Zph = Vph / Iph;
  const phi = Math.acos(PF) * (lead ? -1 : 1);
  const F = qv(f, U.hz, "1");

  // phasors (phase a at 0°)
  const va = cpolar(VL / S3, 0),
    vb = cpolar(VL / S3, rad(-120)),
    vc = cpolar(VL / S3, rad(120));
  const vab = csub(va, vb);
  const ia = cpolar((VL / S3) * 0.55, -phi);
  const phasors: Phasor[] = [
    { z: va, label: "Va", color: "#e11d1d" },
    { z: vb, label: "Vb", color: "#f59e0b" },
    { z: vc, label: "Vc", color: "#2563eb" },
    { z: vab, label: "Vab", color: "var(--color-text-secondary)" },
    { z: ia, label: "Ia", color: "#22c55e" },
  ];

  const zin = z.map(([re, im]) => cx(Number(re), Number(im)));
  const zOk = zin.every((q) => Number.isFinite(q.re) && Number.isFinite(q.im) && cabs(q) > 0);
  const res = zOk ? (dir === "d2y" ? Object.values(deltaToStar(zin[0], zin[1], zin[2])) : Object.values(starToDelta(zin[0], zin[1], zin[2]))) : [];
  const inNames = dir === "d2y" ? ["Zab", "Zbc", "Zca"] : ["Za", "Zb", "Zc"];
  const outNames = dir === "d2y" ? ["Za", "Zb", "Zc"] : ["Zab", "Zbc", "Zca"];
  const starTxt = (dir === "d2y" ? res : zin).map((q) => (q ? fmtC(q, "Ω", 3) : "-"));
  const deltaTxt = (dir === "d2y" ? zin : res).map((q) => (q ? fmtC(q, "Ω", 3) : "-"));

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={tab}
          onChange={setTab}
          label={t.tool}
          options={[
            { value: "power", label: t.power },
            { value: "transform", label: t.transform },
          ]}
        />
        {tab === "power" ? (
          <>
            <Segmented
              value={conn}
              onChange={setConn}
              label={t.connection}
              options={[
                { value: "star", label: t.star },
                { value: "delta", label: t.delta },
              ]}
            />
            <Segmented
              value={mode}
              onChange={setMode}
              label={t.known}
              options={[
                { value: "current", label: t.fromCurrent },
                { value: "power", label: t.fromPower },
              ]}
            />
          </>
        ) : (
          <Segmented
            value={dir}
            onChange={setDir}
            label={t.direction}
            options={[
              { value: "d2y", label: t.d2y },
              { value: "y2d", label: t.y2d },
            ]}
          />
        )}
      </Controls>
      {tab === "power" ? (
        <>
          <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Qty label={t.vl} value={vl} onChange={setVl} suffix="V" hint={t.vlHint} />
            {mode === "current" ? <Qty label={t.il} value={il} onChange={setIl} suffix="A" /> : <Qty label={t.p} value={p} onChange={setP} units={U.kw} unit={pu} onUnit={setPu} />}
            <Qty label={t.pf} value={pf} onChange={setPf} invalid={!pfOk} hint={t.pfHint} />
            <Qty label={t.freq} value={f} onChange={setF} suffix="Hz" />
            <Check label={t.leading} v={lead} set={setLead} />
          </Controls>
          {ok ? (
            <>
              <Headline label={mode === "power" ? t.lineCurrent : t.realPower} value={mode === "power" ? fmtSI(IL, "A") : fmtSI(P, "W")} copy={String(mode === "power" ? IL : P)} c={c} />
              <Stats className={statFit}>
                <Stat label={t.realPower} value={fmtSI(P, "W")} />
                <Stat label={t.reactive} value={fmtSI(Q, "var")} />
                <Stat label={t.apparent} value={fmtSI(S, "VA")} />
                <Stat label={t.lineCurrent} value={fmtSI(IL, "A")} />
                <Stat label={t.vph} value={fmtSI(Vph, "V")} />
                <Stat label={t.iph} value={fmtSI(Iph, "A")} />
                <Stat label={t.zph} value={fmtSI(Zph, "Ω")} hint={`${fmtSI(Zph * PF, "Ω")} ${lead ? "-" : "+"} j${fmtSI(Zph * Math.sin(Math.acos(PF)), "Ω")}`} />
                {F > 0 && <Stat label={t.perPhaseC} value={lead ? fmtSI(1 / (2 * Math.PI * F * Zph * Math.sin(Math.acos(PF))), "F") : fmtSI((Zph * Math.sin(Math.acos(PF))) / (2 * Math.PI * F), "H")} hint={lead ? t.asC : t.asL} />}
              </Stats>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="panel">
                  <div className="mb-2 text-sm font-medium text-text-primary">{t.phasors}</div>
                  <PhasorPlot phasors={phasors} aria={t.phasors} exportName="three-phase-phasors" />
                  <p className="mt-1 text-xs text-text-tertiary">{t.phasorHint}</p>
                </div>
                <Working
                  title={t.working}
                  lines={[
                    mode === "power" && `IL = P / (√3 VL PF) = ${fmtNum(Pin)} / (1.732 × ${fmtNum(VL)} × ${PF}) = ${fmtSI(IL, "A")}`,
                    `S = √3 × VL × IL = 1.732 × ${fmtNum(VL)} × ${fmtNum(IL)} = ${fmtSI(S, "VA")}`,
                    `P = S × PF = ${fmtSI(P, "W")}`,
                    `Q = S × sin(acos PF) = ${fmtSI(Q, "var")}`,
                    conn === "star" ? `${t.star}: Vph = VL / √3 = ${fmtSI(Vph, "V")}, Iph = IL` : `${t.delta}: Vph = VL, Iph = IL / √3 = ${fmtSI(Iph, "A")}`,
                    `Zph = Vph / Iph = ${fmtSI(Zph, "Ω")}`,
                  ]}
                />
              </div>
              <Note>{t.balanced}</Note>
            </>
          ) : (
            <Note tone="warn">{t.enter}</Note>
          )}
        </>
      ) : (
        <>
          <div className="panel space-y-3">
            {inNames.map((n, i) => (
              <div key={n} className="grid grid-cols-2 gap-3">
                <Qty label={`${n} R`} value={z[i][0]} onChange={(s) => setZ((o) => o.map((r, j) => (j === i ? [s, r[1]] : r)))} suffix="Ω" />
                <Qty label={`${n} X`} value={z[i][1]} onChange={(s) => setZ((o) => o.map((r, j) => (j === i ? [r[0], s] : r)))} suffix="Ω" hint={i === 0 ? t.xHint : undefined} />
              </div>
            ))}
          </div>
          {zOk ? (
            <>
              <Table
                head={[t.result, t.rect, t.polar]}
                rows={res.map((q, i) => [outNames[i], fmtC(q, "Ω"), `${fmtSI(cabs(q), "Ω")} ∠ ${deg(carg(q)).toFixed(2)}°`])}
              />
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="panel">
                  <YDDiagram aria={t.transform} star={starTxt} delta={deltaTxt} />
                </div>
                <Working
                  title={t.working}
                  lines={
                    dir === "d2y"
                      ? ["Za = Zab Zca / (Zab + Zbc + Zca)", "Zb = Zab Zbc / (Zab + Zbc + Zca)", "Zc = Zbc Zca / (Zab + Zbc + Zca)", t.balancedD2Y]
                      : ["N = Za Zb + Zb Zc + Zc Za", "Zab = N / Zc,  Zbc = N / Za,  Zca = N / Zb", t.balancedY2D]
                  }
                />
              </div>
            </>
          ) : (
            <Note tone="warn">{t.enterZ}</Note>
          )}
        </>
      )}
    </div>
  );
}
