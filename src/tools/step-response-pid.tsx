"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Marker, type RefLine, type Series } from "./eng-plot";
import { fmtC, num } from "./_eng-control-signals/complex";
import { padd, pmul, proots } from "./_eng-control-signals/poly";
import { type TF, autoHorizon, dcGain, impulseResponse, margins, normTf, rampResponse, stepInfo, stepResponse, tfFromState, tfState, type TfState } from "./_eng-control-signals/tf";
import { Frac, TfInput, attempt, errMsg, type TfExample } from "./_eng-control-signals/ui";

const PLANTS: TfExample[] = [
  { key: "third", state: { expr: "1/(s+1)^3" } },
  { key: "second", state: { expr: "1/(s^2+2s+1)" } },
  { key: "motor", state: { expr: "1/(s(0.5s+1))" } },
  { key: "fopdt", state: { expr: "2/((5s+1)(0.5s+1))" } },
  { key: "oscill", state: { expr: "4/(s^2+0.4s+4)" } },
];
const SYS_EX: TfExample[] = [
  { key: "second", state: { expr: "1/(s^2+s+1)" } },
  { key: "zeroSys", state: { expr: "(s+0.5)/(s^2+s+1)" } },
  { key: "nonmin", state: { expr: "(1-s)/(s^2+2s+1)" } },
  { key: "third", state: { expr: "1/(s+1)^3" } },
];

type Resp = "step" | "impulse" | "ramp";

function simulate(tf: TF, kind: Resp, tEnd: number) {
  if (kind === "impulse") return impulseResponse(tf, tEnd, 2000);
  if (kind === "ramp") return { ...rampResponse(tf, tEnd, 2000), delta: 0 };
  return { ...stepResponse(tf, tEnd, 2000), delta: 0 };
}
const isStable = (tf: TF) => tf.den.length < 2 || proots(tf.den).every((p) => p.re < -1e-9);

function Gain({ label, value, set, max }: { label: string; value: number; set: (v: number) => void; max: number }) {
  return (
    <div className="grid min-w-0 flex-1 basis-60 grid-cols-[1fr_8rem] items-end gap-3">
      <Slider label={label} min={0} max={max} step={max / 500} value={Math.min(value, max)} onChange={(v) => set(+v.toPrecision(4))} formatValue={(v) => num(v, 3)} thumbLabel={label} />
      <NumberField aria-label={label} value={value} onChange={(v) => set(v ?? 0)} min={0} step={max / 100} />
    </div>
  );
}

export default function StepResponsePid({ t, c }: ToolProps) {
  const [tab, setTab] = useState<"sys" | "pid">("sys");
  // System response
  const [order, setOrder] = useState<"first" | "second" | "custom">("second");
  const [K, setK] = useState<number | null>(1);
  const [tau, setTau] = useState<number | null>(1);
  const [wn, setWn] = useState<number | null>(1);
  const [zeta, setZeta] = useState(0.5);
  const [custom, setCustom] = useState<TfState>(tfState("(s+0.5)/(s^2+s+1)"));
  const [kind, setKind] = useState<Resp>("step");
  const [autoT, setAutoT] = useState(true);
  const [tSpan, setTSpan] = useState<number | null>(20);
  const [band, setBand] = useState("2");
  // PID
  const [plant, setPlant] = useState<TfState>(tfState("1/(s+1)^3", "1", "1 3 3 1", "", "-1, -1, -1", "1"));
  const [kp, setKp] = useState(2);
  const [ki, setKi] = useState(1);
  const [kd, setKd] = useState(0.5);
  const [nf, setNf] = useState<number | null>(100);
  const [range, setRange] = useState("10");
  const [showOpen, setShowOpen] = useState(true);
  const [znMsg, setZnMsg] = useState<string | null>(null);

  const bandV = Number(band) / 100;

  const sysTf = useMemo((): [TF | null, string | null] => {
    if (order === "first") {
      if (!tau || tau <= 0) return [null, t.badTau];
      return [normTf({ num: [K ?? 1], den: [tau, 1] }), null];
    }
    if (order === "second") {
      if (!wn || wn <= 0) return [null, t.badWn];
      return [normTf({ num: [(K ?? 1) * wn * wn], den: [1, 2 * zeta * wn, wn * wn] }), null];
    }
    return attempt(() => tfFromState(custom), t);
  }, [order, K, tau, wn, zeta, custom, t]);

  const sys = useMemo(() => {
    const [tf] = sysTf;
    if (!tf) return null;
    try {
      const tEnd = !autoT && tSpan && tSpan > 0 ? tSpan : autoHorizon(tf);
      const r = simulate(tf, kind, tEnd);
      const fin = isStable(tf) ? dcGain(tf) : NaN;
      const info = kind === "step" ? stepInfo(r.t, r.y, fin, bandV) : null;
      return { tf, ...r, tEnd, info, fin, err: null as string | null };
    } catch (e) {
      return { tf, t: [], y: [], delta: 0, tEnd: 0, info: null, fin: NaN, err: errMsg(e, t) };
    }
  }, [sysTf, autoT, tSpan, kind, bandV, t]);

  const [plantTf, plantErr] = useMemo(() => attempt(() => tfFromState(plant), t), [plant, t]);
  const loop = useMemo(() => {
    if (!plantTf) return null;
    try {
      // C(s) = Kp + Ki/s + Kd s/(s/N + 1)
      const N = nf && nf > 0 ? nf : 100;
      let C: TF;
      if (kd > 0) C = { num: padd(padd(pmul([kp], [1 / N, 1, 0]), pmul([ki], [1 / N, 1])), [kd, 0, 0]), den: [1 / N, 1, 0] };
      else C = { num: [kp, ki], den: [1, 0] };
      C = normTf(C);
      const L: TF = normTf({ num: pmul(C.num, plantTf.num), den: pmul(C.den, plantTf.den) });
      const T: TF = normTf({ num: L.num, den: padd(L.den, L.num) });
      const U: TF = normTf({ num: pmul(C.num, plantTf.den), den: padd(L.den, L.num) });
      const stable = isStable(T);
      const tEnd = !autoT && tSpan && tSpan > 0 ? tSpan : Math.min(autoHorizon(T), stable ? 1e6 : 50);
      const y = stepResponse(T, tEnd, 2000);
      const u = stepResponse(U, tEnd, 2000);
      const open = isStable(plantTf) ? stepResponse(plantTf, tEnd, 2000) : null;
      const fin = stable ? dcGain(T) : NaN;
      const info = stepInfo(y.t, y.y, fin, bandV);
      return { C, T, y, u, open, fin, info, stable, poles: proots(T.den), err: null as string | null };
    } catch (e) {
      return { err: errMsg(e, t) } as { err: string };
    }
  }, [plantTf, kp, ki, kd, nf, autoT, tSpan, bandV, t]);

  const zn = (mode: "p" | "pi" | "pid") => {
    if (!plantTf) return;
    const m = margins(plantTf);
    if (!Number.isFinite(m.gm) || !Number.isFinite(m.wpc) || m.gm <= 0) {
      setZnMsg(t.znFail);
      return;
    }
    const Ku = 10 ** (m.gm / 20), Tu = (2 * Math.PI) / m.wpc;
    const r = (v: number) => +v.toPrecision(4);
    if (mode === "p") {
      setKp(r(0.5 * Ku));
      setKi(0);
      setKd(0);
    } else if (mode === "pi") {
      setKp(r(0.45 * Ku));
      setKi(r((0.45 * Ku) / (Tu / 1.2)));
      setKd(0);
    } else {
      setKp(r(0.6 * Ku));
      setKi(r((1.2 * Ku) / Tu));
      setKd(r(0.075 * Ku * Tu));
    }
    const mx = Math.max(0.6 * Ku, (1.2 * Ku) / Tu, 0.075 * Ku * Tu);
    setRange(String([1, 10, 100, 1000, 10000].find((v) => v >= mx) ?? 10000));
    setZnMsg(fmt(t.znDone, { ku: num(Ku), tu: num(Tu) }));
  };

  const timeControls = (
    <>
      <div className="flex items-end gap-3">
        <div className="pb-0.5">
          <Check label={t.autoTime} v={autoT} set={setAutoT} />
        </div>
        {!autoT && (
          <div className="w-36">
            <NumberField label={t.tEnd} value={tSpan} onChange={setTSpan} min={0.001} step={1} suffix="s" />
          </div>
        )}
      </div>
      <Select label={t.band} size="md" containerClassName="w-32" value={band} onChange={setBand} options={[{ value: "2", label: "2%" }, { value: "5", label: "5%" }, { value: "1", label: "1%" }]} />
    </>
  );

  const infoStats = (info: ReturnType<typeof stepInfo> | null, fin: number) =>
    info && (
      <Stats>
        <Stat label={t.rise} value={<span dir="ltr">{Number.isFinite(info.rise) ? `${num(info.rise)} s` : "-"}</span>} hint={t.riseHint} />
        <Stat label={t.overshoot} value={<span dir="ltr">{Number.isFinite(info.overshoot) ? `${num(info.overshoot)}%` : "-"}</span>} hint={Number.isFinite(info.peakTime) ? <span dir="ltr">{fmt(t.peakAt, { y: num(info.peak), t: num(info.peakTime) })}</span> : undefined} />
        <Stat label={fmt(t.settling, { b: band })} value={<span dir="ltr">{Number.isFinite(info.settling) ? `${num(info.settling)} s` : "-"}</span>} hint={!Number.isFinite(info.settling) && Number.isFinite(fin) ? t.notSettled : undefined} />
        <Stat label={t.final} value={<span dir="ltr">{Number.isFinite(fin) ? num(fin) : t.unbounded}</span>} hint={info.undershoot > 0 ? <span dir="ltr">{fmt(t.undershoot, { u: num(info.undershoot) })}</span> : undefined} />
      </Stats>
    );

  const markersFor = (info: ReturnType<typeof stepInfo> | null): Marker[] => (info && Number.isFinite(info.peakTime) && info.overshoot > 0.01 ? [{ x: info.peakTime, y: info.peak, label: `${num(info.overshoot, 3)}%`, color: "#ef4444" }] : []);
  const bandLines = (fin: number): RefLine[] => (Number.isFinite(fin) && fin !== 0 ? [{ value: fin * (1 + bandV), color: "#22c55e" }, { value: fin * (1 - bandV), color: "#22c55e" }] : []);

  return (
    <div className="space-y-4">
      <Segmented
        label={t.mode}
        value={tab}
        onChange={setTab}
        options={[
          { value: "sys", label: t.tabSys },
          { value: "pid", label: t.tabPid },
        ]}
      />

      {tab === "sys" && (
        <>
          <Controls>
            <Segmented label={t.system} showLabel value={order} onChange={setOrder} options={[{ value: "first", label: t.first }, { value: "second", label: t.second }, { value: "custom", label: t.custom }]} />
            <Segmented label={t.input} showLabel value={kind} onChange={setKind} options={[{ value: "step", label: t.step }, { value: "impulse", label: t.impulse }, { value: "ramp", label: t.ramp }]} />
            {timeControls}
          </Controls>
          {order !== "custom" ? (
            <Controls>
              <div className="w-32">
                <NumberField label={t.gainK} value={K} onChange={setK} step={0.1} />
              </div>
              {order === "first" ? (
                <div className="w-36">
                  <NumberField label={t.tau} value={tau} onChange={setTau} min={0.0001} step={0.1} suffix="s" />
                </div>
              ) : (
                <>
                  <div className="w-36">
                    <NumberField label={t.wn} value={wn} onChange={setWn} min={0.0001} step={0.1} suffix="rad/s" />
                  </div>
                  <div className="min-w-56 flex-1">
                    <Slider label={t.zeta} min={0} max={2} step={0.01} value={zeta} onChange={setZeta} formatValue={(v) => v.toFixed(2)} thumbLabel={t.zeta} />
                  </div>
                </>
              )}
            </Controls>
          ) : (
            <TfInput t={t} value={custom} onChange={setCustom} examples={SYS_EX} error={sysTf[1]} />
          )}
          {order !== "custom" && <ErrorText msg={sysTf[1]} />}

          {sys && (
            <>
              <Panel className="space-y-3">
                <Frac num={sys.tf.num} den={sys.tf.den} lhs="G(s)" />
                <ErrorText msg={sys.err} />
                {!sys.err && (
                  <Plot
                    height={340}
                    xLabel={t.time}
                    yLabel={t.output}
                    series={[
                      { points: sys.t.map((x, i) => [x, sys.y[i]] as [number, number]), label: t.output },
                      ...(kind === "step" ? [{ points: [[0, 1], [sys.tEnd, 1]] as [number, number][], label: t.inputSignal, color: "#64748b", dashed: true, width: 1 }] : []),
                      ...(kind === "ramp" ? [{ points: [[0, 0], [sys.tEnd, sys.tEnd]] as [number, number][], label: t.inputSignal, color: "#64748b", dashed: true, width: 1 }] : []),
                    ]}
                    hLines={kind === "step" ? bandLines(sys.fin) : []}
                    vLines={sys.info && Number.isFinite(sys.info.settling) ? [{ value: sys.info.settling, label: "ts" }] : []}
                    markers={markersFor(sys.info)}
                    exportName={`${kind}-response`}
                  />
                )}
                {kind === "impulse" && sys.delta !== 0 && <p className="text-xs text-text-tertiary" dir="ltr">+ {num(sys.delta)}·δ(t)</p>}
                {!sys.err && (
                  <div className="flex flex-wrap gap-2">
                    <DownloadButton data={["t,y", ...sys.t.map((x, i) => `${x},${sys.y[i]}`)].join("\n")} filename={`${kind}-response.csv`} type="text/csv" c={c} />
                    {sys.info && (
                      <CopyButton
                        text={`${t.rise}: ${num(sys.info.rise)} s\n${t.overshoot}: ${num(sys.info.overshoot)}%\n${t.peakTime}: ${num(sys.info.peakTime)} s\n${fmt(t.settling, { b: band })}: ${num(sys.info.settling)} s\n${t.final}: ${num(sys.fin)}`}
                        c={c}
                      />
                    )}
                  </div>
                )}
              </Panel>
              {kind === "step" && infoStats(sys.info, sys.fin)}
              {kind === "ramp" && Number.isFinite(sys.fin) && (
                <p className="text-sm text-text-secondary" dir="ltr">
                  {t.rampError}: {sys.y.length ? num(sys.t[sys.t.length - 1] - sys.y[sys.y.length - 1]) : "-"}
                </p>
              )}
              {order === "second" && wn && (
                <Panel className="space-y-2">
                  <h2 className="text-sm font-medium text-text-primary">{t.formulas}</h2>
                  {zeta > 0 && zeta < 1 ? (
                    <div dir="ltr" className="space-y-1 font-mono text-sm text-text-primary">
                      <div>ωd = ωn√(1-ζ²) = {num(wn * Math.sqrt(1 - zeta * zeta))} rad/s</div>
                      <div>Mp = e^(-πζ/√(1-ζ²)) = {num(100 * Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta)))}%</div>
                      <div>tp = π/ωd = {num(Math.PI / (wn * Math.sqrt(1 - zeta * zeta)))} s</div>
                      <div>ts ≈ 4/(ζωn) = {num(4 / (zeta * wn))} s (2%)</div>
                      <div>{t.poles}: {fmtC({ re: -zeta * wn, im: wn * Math.sqrt(1 - zeta * zeta) })}, {fmtC({ re: -zeta * wn, im: -wn * Math.sqrt(1 - zeta * zeta) })}</div>
                    </div>
                  ) : (
                    <p className="text-sm text-text-secondary">{zeta === 0 ? t.undamped : zeta === 1 ? t.critical : zeta > 1 ? t.overdamped : ""}</p>
                  )}
                </Panel>
              )}
            </>
          )}
        </>
      )}

      {tab === "pid" && (
        <>
          <TfInput t={t} value={plant} onChange={setPlant} examples={PLANTS} error={plantErr} fn="P" />
          <Panel className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <Select label={t.sliderRange} size="md" containerClassName="w-36" value={range} onChange={setRange} options={["1", "10", "100", "1000", "10000"].map((v) => ({ value: v, label: `0 - ${v}` }))} />
              <div className="w-36">
                <NumberField label={t.filterN} value={nf} onChange={setNf} min={1} step={10} />
              </div>
              {timeControls}
              <Check label={t.showOpen} v={showOpen} set={setShowOpen} />
            </div>
            <div className="flex flex-wrap gap-4">
              <Gain label="Kp" value={kp} set={setKp} max={Number(range)} />
              <Gain label="Ki" value={ki} set={setKi} max={Number(range)} />
              <Gain label="Kd" value={kd} set={setKd} max={Number(range)} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-text-secondary">{t.zn}</span>
              <Button size="sm" variant="secondary" onClick={() => zn("p")}>P</Button>
              <Button size="sm" variant="secondary" onClick={() => zn("pi")}>PI</Button>
              <Button size="sm" variant="secondary" onClick={() => zn("pid")}>PID</Button>
            </div>
            {znMsg && <p className="text-xs text-text-tertiary" dir="auto">{znMsg}</p>}
          </Panel>

          {loop && loop.err && <ErrorText msg={loop.err} />}
          {loop && !loop.err && "T" in loop && (
            <>
              <p className={loop.stable ? "text-sm text-semantic-success" : "text-sm text-semantic-error"} aria-live="polite">
                {loop.stable ? t.loopStable : t.loopUnstable}
              </p>
              {infoStats(loop.info, loop.fin)}
              <Panel className="space-y-2">
                <h2 className="text-sm font-medium text-text-primary">{t.closedOutput}</h2>
                <Plot
                  height={320}
                  xLabel={t.time}
                  yLabel={t.output}
                  series={[
                    { points: loop.y.t.map((x, i) => [x, loop.y.y[i]] as [number, number]), label: t.closedLoop },
                    { points: [[0, 1], [loop.y.t[loop.y.t.length - 1], 1]], label: t.setpoint, color: "#64748b", dashed: true, width: 1 },
                    ...(showOpen && loop.open ? [{ points: loop.open.t.map((x, i) => [x, loop.open!.y[i]] as [number, number]), label: t.openLoop, color: "#0ea5e9", dashed: true } as Series] : []),
                  ]}
                  hLines={bandLines(loop.fin)}
                  markers={markersFor(loop.info)}
                  exportName="pid-step"
                />
              </Panel>
              <Panel className="space-y-2">
                <h2 className="text-sm font-medium text-text-primary">{t.effort}</h2>
                <Plot height={220} xLabel={t.time} yLabel="u(t)" series={[{ points: loop.u.t.map((x, i) => [x, loop.u.y[i]] as [number, number]), color: "#a855f7" }]} exportName="pid-effort" />
                <p className="text-xs text-text-tertiary" dir="ltr">
                  {t.peakEffort}: {num(Math.max(...loop.u.y.map(Math.abs)))}
                </p>
              </Panel>
              <Panel className="space-y-3">
                <Frac num={loop.C.num} den={loop.C.den} lhs="C(s)" />
                <Frac num={loop.T.num} den={loop.T.den} lhs="T(s)" />
                <p className="font-mono text-xs text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                  {t.clPoles}: {loop.poles.map((p) => fmtC(p)).join(", ")}
                </p>
                <p className="text-xs text-text-tertiary">{t.pidNote}</p>
                <CopyButton text={`Kp = ${kp}, Ki = ${ki}, Kd = ${kd}, N = ${nf ?? 100}\n${t.rise}: ${num(loop.info.rise)} s\n${t.overshoot}: ${num(loop.info.overshoot)}%\n${fmt(t.settling, { b: band })}: ${num(loop.info.settling)} s\n${t.final}: ${num(loop.fin)}\n${t.ssError}: ${Number.isFinite(loop.fin) ? num(1 - loop.fin) : "-"}`} c={c} />
              </Panel>
            </>
          )}
        </>
      )}
    </div>
  );
}
