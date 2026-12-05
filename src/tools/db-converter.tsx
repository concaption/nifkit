"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, fmtSI, parseNum } from "./_eng-electrical/num";
import { Headline, Note, Qty, Table, Working, statFit } from "./_eng-electrical/ui";

type RatioIn = "db" | "pr" | "vr";
type Lvl = "W" | "mW" | "dBm" | "dBW" | "Vrms" | "Vpk" | "Vpp" | "dBV" | "dBu" | "dBmV" | "dBuV";
const LVLS: Lvl[] = ["dBm", "dBW", "W", "mW", "Vrms", "Vpk", "Vpp", "dBV", "dBu", "dBmV", "dBuV"];
const LBL: Record<Lvl, string> = { W: "W", mW: "mW", dBm: "dBm", dBW: "dBW", Vrms: "V rms", Vpk: "V peak", Vpp: "V peak-peak", dBV: "dBV", dBu: "dBu", dBmV: "dBmV", dBuV: "dBµV" };
const DBU_REF = Math.sqrt(0.6); // 0.7746 V: 1 mW in 600 Ω

/** Convert any level to power in watts, given the impedance for voltage units (sine wave). */
export function toWatts(v: number, u: Lvl, R: number): number {
  const vr = (x: number) => (x * x) / R;
  switch (u) {
    case "W":
      return v;
    case "mW":
      return v / 1e3;
    case "dBm":
      return 1e-3 * 10 ** (v / 10);
    case "dBW":
      return 10 ** (v / 10);
    case "Vrms":
      return vr(v);
    case "Vpk":
      return vr(v / Math.SQRT2);
    case "Vpp":
      return vr(v / (2 * Math.SQRT2));
    case "dBV":
      return vr(10 ** (v / 20));
    case "dBu":
      return vr(DBU_REF * 10 ** (v / 20));
    case "dBmV":
      return vr(1e-3 * 10 ** (v / 20));
    case "dBuV":
      return vr(1e-6 * 10 ** (v / 20));
  }
}
export function fromWatts(p: number, R: number): Record<Lvl, number> {
  const vrms = Math.sqrt(p * R);
  return {
    W: p,
    mW: p * 1e3,
    dBm: 10 * Math.log10(p / 1e-3),
    dBW: 10 * Math.log10(p),
    Vrms: vrms,
    Vpk: vrms * Math.SQRT2,
    Vpp: vrms * 2 * Math.SQRT2,
    dBV: 20 * Math.log10(vrms),
    dBu: 20 * Math.log10(vrms / DBU_REF),
    dBmV: 20 * Math.log10(vrms / 1e-3),
    dBuV: 20 * Math.log10(vrms / 1e-6),
  };
}
const isLog = (u: Lvl) => u.startsWith("dB");

export default function DbConverter({ t, c }: ToolProps) {
  const [rin, setRin] = useState<RatioIn>("db");
  const [rv, setRv] = useState("3");
  const [lv, setLv] = useState("0");
  const [lu, setLu] = useState<Lvl>("dBm");
  const [imp, setImp] = useState("50");
  const [custom, setCustom] = useState("8");
  const [sum, setSum] = useState("-10, -10, -7");

  // ratio
  const x = parseNum(rv);
  const db = rin === "db" ? x : rin === "pr" ? 10 * Math.log10(x) : 20 * Math.log10(x);
  const pr = 10 ** (db / 10),
    vr = 10 ** (db / 20);
  const rOk = Number.isFinite(db);

  // level
  const R = imp === "custom" ? parseNum(custom) : Number(imp);
  const W = toWatts(parseNum(lv), lu, R);
  const all = fromWatts(W, R);
  const lOk = Number.isFinite(W) && W > 0 && R > 0;
  const show = (u: Lvl) => (isLog(u) ? `${all[u].toFixed(3)} ${LBL[u]}` : u === "W" ? fmtSI(all.W, "W") : u === "mW" ? `${fmtNum(all.mW, 5)} mW` : fmtSI(all[u], "V") + (u === "Vrms" ? " rms" : u === "Vpk" ? " pk" : " p-p"));

  // sum
  const levels = sum
    .split(/[\s,;]+/)
    .map(parseNum)
    .filter(Number.isFinite);
  const tot = levels.length ? 10 * Math.log10(levels.reduce((s, d) => s + 10 ** (d / 10), 0)) : NaN;

  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <div className="text-sm font-medium text-text-primary">{t.ratioTitle}</div>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Select
            label={t.input}
            value={rin}
            onChange={(v) => setRin(v as RatioIn)}
            options={[
              { value: "db", label: t.db },
              { value: "pr", label: t.pr },
              { value: "vr", label: t.vr },
            ]}
          />
          <Qty label={t.value} value={rv} onChange={setRv} suffix={rin === "db" ? "dB" : "×"} />
        </div>
        {rOk && (
          <Stats className={statFit}>
            <Stat label={t.db} value={`${fmtNum(db, 5)} dB`} />
            <Stat label={t.pr} value={`${fmtNum(pr, 5)} ×`} hint="10^(dB/10)" />
            <Stat label={t.vr} value={`${fmtNum(vr, 5)} ×`} hint="10^(dB/20)" />
            <Stat label={t.percent} value={`${fmtNum(pr * 100, 4)}%`} hint={t.percentHint} />
          </Stats>
        )}
      </div>

      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.level} value={lv} onChange={setLv} />
        <Select label={t.unit} value={lu} onChange={(v) => setLu(v as Lvl)} options={LVLS.map((u) => ({ value: u, label: LBL[u] }))} />
        <Select
          label={t.impedance}
          value={imp}
          onChange={setImp}
          options={[
            { value: "50", label: t.i50 },
            { value: "75", label: t.i75 },
            { value: "600", label: t.i600 },
            { value: "custom", label: t.custom },
          ]}
        />
        {imp === "custom" && <Qty label={t.customR} value={custom} onChange={setCustom} suffix="Ω" />}
      </Controls>
      {lOk ? (
        <>
          <Headline label={t.equals} value={`${show("dBm")} · ${show("Vrms")}`} sub={fmt(t.inR, { r: fmtNum(R) })} copy={String(all.dBm)} c={c} />
          <Table head={[t.unit, t.value]} rows={LVLS.map((u) => [LBL[u], show(u)])} />
          <Working
            title={t.working}
            lines={[`P = ${fmtSI(W, "W")}`, `dBm = 10 log10(P / 1 mW) = ${all.dBm.toFixed(3)}`, `Vrms = √(P × R) = √(${fmtNum(W)} × ${fmtNum(R)}) = ${fmtSI(all.Vrms, "V")}`, `dBµV = 20 log10(Vrms / 1 µV) = ${all.dBuV.toFixed(3)}`]}
          />
        </>
      ) : (
        <Note tone="warn">{t.enterLevel}</Note>
      )}

      <div className="panel space-y-3">
        <Field label={t.sumTitle} hint={t.sumHint}>
          <input className="field" dir="ltr" value={sum} onChange={(e) => setSum(e.target.value)} aria-label={t.sumTitle} />
        </Field>
        {Number.isFinite(tot) && <Stat label={t.total} value={`${tot.toFixed(3)} dB`} hint={fmt(t.sources, { n: levels.length })} />}
      </div>
      <Note>{t.note}</Note>
    </div>
  );
}
