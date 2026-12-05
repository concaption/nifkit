"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Plot, sample } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { cabs, carg, cmul, cx, deg, type C, type ESeries, fmtNum, fmtSI } from "./_eng-systems/num";
import { type Family, type Response, type Stage, type Topology, besselEdge, butterEdge, designStage, minOrder, prototypePoles, stageH, stageSpecs, toSections } from "./_eng-systems/filters";
import { FirstOrder, Mfb, SallenKey, type Slot } from "./_eng-systems/filter-schematics";
import { Headline, Note, Qty, Table, U, Working, qv, statFit } from "./_eng-systems/ui";

type Series = ESeries | "none";

function stageSchematic(st: Stage, topo: Topology, i: number, t: Record<string, string>) {
  const v = (name: string): Slot => {
    const p = st.parts.find((x) => x.name === name)!;
    return { kind: p.unit === "F" ? "C" : "R", label: p.name, value: fmtSI(p.value, p.unit, 3) };
  };
  const aria = fmt(t.stageN, { n: i + 1 });
  const name = `active-filter-stage-${i + 1}`;
  if (st.kind === "lp1") return <FirstOrder ser={v("R1")} sh={v("C1")} aria={aria} name={name} />;
  if (st.kind === "hp1") return <FirstOrder ser={v("C1")} sh={v("R1")} aria={aria} name={name} />;
  if (st.kind === "bp2") return <Mfb inp={v("R1")} gnd={v("R2")} mid={v("C1")} fb={v("C2")} fb2={v("R3")} aria={aria} name={name} />;
  if (topo === "sk" && st.kind === "lp2") return <SallenKey s1={v("R1")} s2={v("R2")} fb={v("C1")} gnd={v("C2")} aria={aria} name={name} />;
  if (topo === "sk") return <SallenKey s1={v("C1")} s2={v("C2")} fb={v("R1")} gnd={v("R2")} aria={aria} name={name} />;
  if (st.kind === "lp2") return <Mfb inp={v("R1")} gnd={v("C1")} mid={v("R3")} fb={v("R2")} fb2={v("C2")} aria={aria} name={name} />;
  return <Mfb inp={v("C1")} gnd={v("R1")} mid={v("C3")} fb={v("C2")} fb2={v("R2")} aria={aria} name={name} />;
}

export default function ActiveFilter({ t, c }: ToolProps) {
  const [resp, setResp] = useState<Response>("lp");
  const [fam, setFam] = useState<Family>("butter");
  const [mode, setMode] = useState<"order" | "spec">("spec");
  const [order, setOrder] = useState("4");
  const [fc, setFc] = useState("1");
  const [fcu, setFcu] = useState("k");
  const [bw, setBw] = useState("200");
  const [bwu, setBwu] = useState("1");
  const [ripple, setRipple] = useState("1");
  const [fp, setFp] = useState("1");
  const [fpu, setFpu] = useState("k");
  const [fs, setFs] = useState("3");
  const [fsu, setFsu] = useState("k");
  const [ap, setAp] = useState("1");
  const [as, setAs] = useState("40");
  const [topo, setTopo] = useState<Topology>("sk");
  const [cap, setCap] = useState("10");
  const [capu, setCapu] = useState("n");
  const [ser, setSer] = useState<Series>("E24");

  const specMode = mode === "spec" && resp !== "bp";
  const rip = fam === "cheby" ? (specMode ? Number(ap) || NaN : Number(ripple) || NaN) : 0;
  const FP = qv(fp, U.hz, fpu),
    FS = qv(fs, U.hz, fsu),
    AP = Number(ap),
    AS = Number(as);
  const ratio = resp === "hp" ? FP / FS : FS / FP;
  let N = specMode ? minOrder(fam, AP, AS, ratio) : Math.round(Number(order));
  if (!(N >= 1 && N <= 10)) N = NaN;
  const C0 = qv(cap, U.farad, capu);
  const F0 = qv(fc, U.hz, fcu),
    BW = qv(bw, U.hz, bwu);
  const effTopo: Topology = resp === "bp" ? "mfb" : topo;

  const res = (() => {
    if (!(N >= 1) || !(C0 > 0) || (fam === "cheby" && !(rip > 0))) return null;
    const poles = prototypePoles(fam, N, rip || 1);
    let fScale: number;
    let edge = 1; // normalized passband edge used in spec mode
    if (specMode) {
      if (!(FP > 0 && FS > 0 && ratio > 1)) return null;
      edge = fam === "butter" ? butterEdge(N, AP) : fam === "bessel" ? besselEdge(poles, AP) : 1;
      fScale = resp === "lp" ? FP / edge : FP * edge;
    } else {
      if (!(F0 > 0)) return null;
      if (resp === "bp" && !(BW > 0 && BW < 2 * F0)) return null;
      fScale = F0;
    }
    const secs = toSections(poles);
    const specs = stageSpecs(resp, secs, fScale, BW);
    const stages = specs.map((s) => designStage(s.kind, effTopo, s.f0, s.q, C0, ser));
    const Hideal = (f: number): C => specs.reduce<C>((h, s) => cmul(h, stageH(s.kind, s.f0, s.q, 1, f)), cx(1));
    const Hreal = (f: number): C => stages.reduce<C>((h, s) => cmul(h, stageH(s.kind, s.actualF0, s.actualQ || s.q, s.inverting ? -s.actualGain : s.actualGain, f)), cx(1));
    const fCenter = resp === "bp" ? F0 : fScale;
    const span: [number, number] = resp === "bp" ? [fCenter / 10, fCenter * 10] : [fCenter / 100, fCenter * 100];
    const magI = sample((f) => 20 * Math.log10(cabs(Hideal(f))), span[0], span[1], 600, true);
    const magR = sample((f) => 20 * Math.log10(cabs(Hreal(f))), span[0], span[1], 600, true);
    // unwrapped phase of the realised circuit
    let prev = 0,
      off = 0;
    const ph = sample((f) => {
      const a = deg(carg(Hreal(f)));
      if (a - prev > 180) off -= 360;
      else if (a - prev < -180) off += 360;
      prev = a;
      return a + off;
    }, span[0], span[1], 600, true);
    const attAt = (f: number) => -20 * Math.log10(cabs(Hideal(f)));
    // -3 dB points of the ideal response relative to its peak in the plotted band
    const peak = Math.max(...magI.map((p) => p[1]).filter(Number.isFinite));
    const cross: number[] = [];
    for (let i = 1; i < magI.length; i++) {
      const [f1, a1] = magI[i - 1],
        [f2, a2] = magI[i];
      const lv = peak - 3.0103;
      if ((a1 - lv) * (a2 - lv) < 0) cross.push(f1 * (f2 / f1) ** ((lv - a1) / (a2 - a1)));
    }
    const gainPass = resp === "lp" ? cabs(Hreal(span[0])) : resp === "hp" ? cabs(Hreal(span[1])) : cabs(Hreal(F0));
    return { poles, secs, specs, stages, fScale, edge, magI, magR, ph, attAt, cross, gainPass, span, peak };
  })();

  const famOpts = [
    { value: "butter", label: t.butter },
    { value: "cheby", label: t.cheby },
    { value: "bessel", label: t.bessel },
  ];

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={resp} onChange={setResp} label={t.response} options={[{ value: "lp", label: t.lp }, { value: "hp", label: t.hp }, { value: "bp", label: t.bp }]} />
        <Select label={t.family} value={fam} onChange={(v) => setFam(v as Family)} options={famOpts} containerClassName="w-full sm:w-56" />
        {resp !== "bp" && <Segmented value={mode} onChange={setMode} label={t.designBy} options={[{ value: "spec", label: t.bySpec }, { value: "order", label: t.byOrder }]} />}
      </Controls>
      {specMode ? (
        <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Qty label={t.fp} value={fp} onChange={setFp} units={U.hz} unit={fpu} onUnit={setFpu} />
          <Qty label={t.fs} value={fs} onChange={setFs} units={U.hz} unit={fsu} onUnit={setFsu} hint={resp === "hp" ? t.fsBelow : t.fsAbove} />
          <Qty label={fam === "cheby" ? t.apCheby : t.ap} value={ap} onChange={setAp} suffix="dB" />
          <Qty label={t.as} value={as} onChange={setAs} suffix="dB" />
        </Controls>
      ) : (
        <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Qty label={t.order} value={order} onChange={setOrder} hint={resp === "bp" ? fmt(t.bpOrder, { n: 2 * (Number(order) || 0) }) : t.orderHint} invalid={!(Number(order) >= 1 && Number(order) <= 10)} />
          <Qty label={resp === "bp" ? t.f0 : fam === "cheby" ? t.fRipple : t.fc} value={fc} onChange={setFc} units={U.hz} unit={fcu} onUnit={setFcu} />
          {resp === "bp" && <Qty label={fam === "cheby" ? t.bwRipple : t.bw} value={bw} onChange={setBw} units={U.hz} unit={bwu} onUnit={setBwu} />}
          {fam === "cheby" && <Qty label={t.ripple} value={ripple} onChange={setRipple} suffix="dB" />}
        </Controls>
      )}
      <Controls className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {resp !== "bp" ? (
          <Segmented value={topo} onChange={setTopo} label={t.topology} options={[{ value: "sk", label: "Sallen-Key" }, { value: "mfb", label: "MFB" }]} />
        ) : (
          <div className="text-sm text-text-secondary">{t.bpTopo}</div>
        )}
        <Qty label={t.cap} value={cap} onChange={setCap} units={U.farad} unit={capu} onUnit={setCapu} />
        <Select
          label={t.series}
          value={ser}
          onChange={(v) => setSer(v as Series)}
          options={[
            { value: "E12", label: "E12 (10%)" },
            { value: "E24", label: "E24 (5%)" },
            { value: "E48", label: "E48 (2%)" },
            { value: "E96", label: "E96 (1%)" },
            { value: "none", label: t.exact },
          ]}
        />
      </Controls>
      {res ? (
        <>
          <Headline
            label={t.orderIs}
            value={resp === "bp" ? fmt(t.orderBp, { n: N, m: 2 * N }) : String(N)}
            sub={fmt(t.stages, { s: res.stages.length, f: famOpts.find((o) => o.value === fam)!.label })}
            copy={String(N)}
            c={c}
          />
          <Stats className={statFit}>
            {specMode && <Stat label={t.attFs} value={`${fmtNum(res.attAt(FS))} dB`} hint={fmt(t.need, { a: fmtNum(AS) })} />}
            {specMode && <Stat label={t.attFp} value={`${fmtNum(res.attAt(FP))} dB`} />}
            {res.cross.map((f, i) => (
              <Stat key={i} label={fmt(t.cross, { n: i + 1 })} value={fmtSI(f, "Hz")} />
            ))}
            <Stat label={t.passGain} value={`${fmtNum(20 * Math.log10(res.gainPass))} dB`} hint={t.realised} />
          </Stats>
          <div className="panel min-w-0">
            <div className="mb-2 text-sm font-medium text-text-primary">{t.stagesTitle}</div>
            <Table
              head={[t.stage, t.kind, "f0", "Q", t.parts, t.actual]}
              rows={res.stages.map((s, i) => [
                String(i + 1),
                t["k_" + s.kind],
                fmtSI(s.f0, "Hz"),
                s.q ? fmtNum(s.q) : "-",
                s.parts.map((p) => `${p.name} ${fmtSI(p.value, p.unit, 3)}`).join(", "),
                `${fmtSI(s.actualF0, "Hz")}${s.q ? `, Q ${fmtNum(s.actualQ)}` : ""} (${fmtNum(((s.actualF0 - s.f0) / s.f0) * 100, 2)} %)`,
              ])}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {res.stages.map((s, i) => (
              <div key={i} className="panel min-w-0">
                <div className="mb-1 text-sm font-medium text-text-primary">
                  {fmt(t.stageN, { n: i + 1 })} · {t["k_" + s.kind]}
                </div>
                {stageSchematic(s, effTopo, i, t)}
              </div>
            ))}
          </div>
          <div className="panel space-y-4">
            <Plot
              series={[
                { points: res.magI, label: t.ideal },
                { points: res.magR, label: fmt(t.withParts, { s: ser === "none" ? t.exact : ser }), color: "#0ea5e9", dashed: true },
              ]}
              xLog
              xLabel={t.freqHz}
              yLabel={t.gainDb}
              yDomain={[Math.max(-100, Math.min(...res.magI.map((p) => p[1]).filter(Number.isFinite)) - 3), res.peak + Math.max(3, rip + 1)]}
              hLines={specMode ? [{ value: -AP, label: `-${fmtNum(AP)} dB` }, { value: -AS, label: `-${fmtNum(AS)} dB` }] : [{ value: res.peak - 3.0103, label: "-3 dB" }]}
              vLines={specMode ? [{ value: FP, label: "fp" }, { value: FS, label: "fs" }] : []}
              height={300}
              exportName={`active-filter-${resp}-${fam}-magnitude`}
              ariaLabel={t.magnitude}
            />
            <Plot series={[{ points: res.ph, label: t.phase, color: "#a855f7" }]} xLog xLabel={t.freqHz} yLabel={t.phaseDeg} height={220} exportName={`active-filter-${resp}-${fam}-phase`} ariaLabel={t.phase} />
          </div>
          <Working
            title={t.working}
            lines={[
              specMode && fam === "butter" && `n ≥ log10[(10^(As/10) - 1) / (10^(Ap/10) - 1)] / (2 log10(${resp === "hp" ? "fp/fs" : "fs/fp"})) → n = ${N}`,
              specMode && fam === "cheby" && `n ≥ acosh(√[(10^(As/10) - 1) / (10^(Ap/10) - 1)]) / acosh(${resp === "hp" ? "fp/fs" : "fs/fp"}) → n = ${N}`,
              specMode && fam === "bessel" && `${t.besselSearch} → n = ${N}`,
              specMode && fam !== "cheby" && `fc (-3 dB) = ${resp === "hp" ? "fp × " : "fp / "}${fmtNum(res.edge)} = ${fmtSI(res.fScale, "Hz")}`,
              ...res.secs.map((s, i) => (s.q ? `${t.protoSec} ${i + 1}: ω0 = ${fmtNum(s.w0)}, Q = ${fmtNum(s.q)}` : `${t.protoPole} ${i + 1}: ω = ${fmtNum(s.w0)}`)),
              resp === "bp" && `${t.lpbp}: s → (s² + ω0²) / (B s), B = ${fmtSI(BW, "Hz")}`,
              effTopo === "sk" && resp === "lp" && `Sallen-Key LP: C1 ≥ 4Q² C2, R1,R2 = [1/(Qω0C2) ± √(1/(Qω0C2)² - 4/(ω0²C1C2))] / 2`,
              effTopo === "sk" && resp === "hp" && `Sallen-Key HP: R1 = 1/(2Qω0C), R2 = 2Q/(ω0C)`,
              effTopo === "mfb" && resp === "lp" && `MFB LP (gain -1): C1 ≥ 8Q² C2, 2 G2² - (ω0 C1 / Q) G2 + ω0² C1 C2 = 0, R1 = R2, R3 = G2 / (ω0²C1C2)`,
              effTopo === "mfb" && resp === "hp" && `MFB HP (gain -1): C1 = C2 = C3 = C, R1 = 1/(3Qω0C), R2 = 3Q/(ω0C)`,
              resp === "bp" && `MFB BP: R3 = 2Q/(ω0C), R1 = Q/(ω0 C K), R2 = Q/(ω0 C (2Q² - K)), K = 1`,
              `${t.firstOrder}: R = 1/(2π f C)`,
            ]}
          />
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{Number.isNaN(N) && specMode ? t.tooHigh : t.enter}</Note>
      )}
    </div>
  );
}

