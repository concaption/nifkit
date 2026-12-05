"use client";
import { useState } from "react";
import { Plot, sample } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, fmtSI } from "./_eng-systems/num";
import { C0, fresnel, fspl, noiseFloor, solveMonotone } from "./_eng-systems/comms";
import { Headline, Note, Qty, Table, U, Working, qv, statFit, type Unit } from "./_eng-systems/ui";

const PWR: Unit[] = [
  { id: "dBm", label: "dBm", f: 1 },
  { id: "dBW", label: "dBW", f: 1 },
  { id: "mW", label: "mW", f: 1 },
  { id: "W", label: "W", f: 1 },
];
const DIST: Unit[] = [
  { id: "m", label: "m", f: 1 },
  { id: "km", label: "km", f: 1e3 },
  { id: "mi", label: "mi", f: 1609.344 },
];
const toDbm = (v: number, u: string) => (u === "dBm" ? v : u === "dBW" ? v + 30 : u === "mW" ? 10 * Math.log10(v) : 10 * Math.log10(v * 1000));
const num = (s: string) => Number(s);

export default function LinkBudget({ t, c }: ToolProps) {
  const [pt, setPt] = useState("20");
  const [ptu, setPtu] = useState("dBm");
  const [gt, setGt] = useState("2");
  const [lt, setLt] = useState("1");
  const [f, setF] = useState("2.4");
  const [fu, setFu] = useState("G");
  const [d, setD] = useState("1");
  const [du, setDu] = useState("km");
  const [gr, setGr] = useState("2");
  const [lr, setLr] = useState("1");
  const [lm, setLm] = useState("0");
  const [sensMode, setSensMode] = useState<"noise" | "direct">("noise");
  const [sens, setSens] = useState("-85");
  const [bw, setBw] = useState("20");
  const [bwu, setBwu] = useState("M");
  const [nf, setNf] = useState("6");
  const [snr, setSnr] = useState("10");

  const Pt = toDbm(num(pt), ptu);
  const F = qv(f, U.hz, fu);
  const D = qv(d, DIST, du);
  const B = qv(bw, U.hz, bwu);
  const vals = [num(gt), num(lt), num(gr), num(lr), num(lm)];
  const ok = Number.isFinite(Pt) && F > 0 && D > 0 && vals.every(Number.isFinite) && (sensMode === "direct" ? Number.isFinite(num(sens)) : B > 0 && Number.isFinite(num(nf)) && Number.isFinite(num(snr)));

  const res = (() => {
    if (!ok) return null;
    const eirp = Pt + num(gt) - num(lt);
    const pr = (dist: number) => eirp - fspl(dist, F) - num(lm) + num(gr) - num(lr);
    const L = fspl(D, F);
    const Pr = pr(D);
    const N = noiseFloor(B, num(nf));
    const S = sensMode === "direct" ? num(sens) : N + num(snr);
    const margin = Pr - S;
    const dMax = solveMonotone((x) => pr(x), S, 1e-3, 1e12);
    const lambda = C0 / F;
    const r1 = fresnel(D / 2, D, F);
    const span: [number, number] = [Math.min(D, dMax) / 100, Math.max(D, dMax) * 10];
    const curve = sample((x) => pr(x), span[0], span[1], 300, true);
    return { eirp, L, Pr, N, S, margin, dMax, lambda, r1, curve, span };
  })();

  const fmtDist = (m: number) => (m >= 1000 ? `${fmtNum(m / 1000)} km` : `${fmtNum(m)} m`);
  const mw = (dbm: number) => fmtSI(10 ** (dbm / 10) / 1000, "W");

  return (
    <div className="space-y-4">
      <div className="text-sm font-medium text-text-primary">{t.tx}</div>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.pt} value={pt} onChange={setPt} units={PWR} unit={ptu} onUnit={setPtu} />
        <Qty label={t.gt} value={gt} onChange={setGt} suffix="dBi" />
        <Qty label={t.lt} value={lt} onChange={setLt} suffix="dB" hint={t.ltHint} />
        <Qty label={t.freq} value={f} onChange={setF} units={U.hz} unit={fu} onUnit={setFu} />
      </Controls>
      <div className="text-sm font-medium text-text-primary">{t.path}</div>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.dist} value={d} onChange={setD} units={DIST} unit={du} onUnit={setDu} />
        <Qty label={t.lm} value={lm} onChange={setLm} suffix="dB" hint={t.lmHint} />
        <Qty label={t.gr} value={gr} onChange={setGr} suffix="dBi" />
        <Qty label={t.lr} value={lr} onChange={setLr} suffix="dB" />
      </Controls>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium text-text-primary">{t.rx}</div>
        <Segmented value={sensMode} onChange={setSensMode} label={t.sensFrom} options={[{ value: "noise", label: t.fromNoise }, { value: "direct", label: t.direct }]} />
      </div>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {sensMode === "direct" ? (
          <Qty label={t.sens} value={sens} onChange={setSens} suffix="dBm" />
        ) : (
          <>
            <Qty label={t.bw} value={bw} onChange={setBw} units={U.hz} unit={bwu} onUnit={setBwu} />
            <Qty label={t.nf} value={nf} onChange={setNf} suffix="dB" />
            <Qty label={t.snr} value={snr} onChange={setSnr} suffix="dB" />
          </>
        )}
      </Controls>
      {res ? (
        <>
          <Headline label={t.margin} value={`${fmtNum(res.margin)} dB`} sub={res.margin >= 0 ? t.closes : t.fails} copy={String(res.margin)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.pr} value={`${fmtNum(res.Pr)} dBm`} hint={mw(res.Pr)} />
            <Stat label="EIRP" value={`${fmtNum(res.eirp)} dBm`} hint={mw(res.eirp)} />
            <Stat label="FSPL" value={`${fmtNum(res.L)} dB`} />
            {sensMode === "noise" && <Stat label={t.noise} value={`${fmtNum(res.N)} dBm`} hint={fmt(t.snrIs, { s: fmtNum(res.Pr - res.N) })} />}
            <Stat label={t.range} value={fmtDist(res.dMax)} hint={t.rangeHint} />
            <Stat label={t.fresnel} value={`${fmtNum(res.r1)} m`} hint={fmt(t.fresnelHint, { r: fmtNum(0.6 * res.r1) })} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel min-w-0">
              <div className="mb-2 text-sm font-medium text-text-primary">{t.budget}</div>
              <Table
                head={[t.item, "dB"]}
                rows={[
                  [t.pt, `${fmtNum(Pt)} dBm`],
                  [t.gt, `+${fmtNum(num(gt))}`],
                  [t.lt, `-${fmtNum(num(lt))}`],
                  ["EIRP", `${fmtNum(res.eirp)} dBm`],
                  ["FSPL", `-${fmtNum(res.L)}`],
                  [t.lm, `-${fmtNum(num(lm))}`],
                  [t.gr, `+${fmtNum(num(gr))}`],
                  [t.lr, `-${fmtNum(num(lr))}`],
                  [t.pr, `${fmtNum(res.Pr)} dBm`],
                  [t.sens, `${fmtNum(res.S)} dBm`],
                  [t.margin, `${fmtNum(res.margin)} dB`],
                ]}
              />
            </div>
            <Working
              title={t.working}
              lines={[
                `λ = c / f = ${fmtNum(res.lambda)} m`,
                `FSPL = 20 log10(4π d / λ) = 20 log10(d) + 20 log10(f) - 147.55 = ${fmtNum(res.L)} dB`,
                `EIRP = Pt + Gt - Lt = ${fmtNum(res.eirp)} dBm`,
                `Pr = EIRP - FSPL - Lmisc + Gr - Lr = ${fmtNum(res.Pr)} dBm`,
                `Friis: Pr / Pt = Gt Gr (λ / 4π d)²`,
                sensMode === "noise" && `N = -174 dBm/Hz + 10 log10(B) + NF = ${fmtNum(res.N)} dBm`,
                sensMode === "noise" && `${t.sens} = N + SNRreq = ${fmtNum(res.S)} dBm`,
                `${t.margin} = Pr - ${t.sens} = ${fmtNum(res.margin)} dB`,
                `r1 = √(λ d1 d2 / d) = ${fmtNum(res.r1)} m (${t.midpoint})`,
              ]}
            />
          </div>
          <div className="panel">
            <Plot
              series={[{ points: res.curve.map(([x, y]) => [x / 1000, y]), label: t.pr }]}
              xLog
              xLabel={t.distKm}
              yLabel={t.prDbm}
              hLines={[{ value: res.S, label: t.sens, color: "#ef4444" }]}
              markers={[{ x: D / 1000, y: res.Pr, label: t.here }, { x: res.dMax / 1000, y: res.S, label: t.maxRange, color: "#ef4444" }]}
              height={280}
              exportName="link-budget-received-power"
              ariaLabel={t.prCurve}
            />
          </div>
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
