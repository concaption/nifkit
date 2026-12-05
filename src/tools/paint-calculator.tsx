"use client";
import { useState } from "react";
import { Controls, Check, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Headline, Num } from "./_utilities/ui";
import { nf } from "./_utilities/num";
import { cans, paint, L_PER_GAL, M2_PER_FT2, type Sys } from "./_home-life/calc";
import { SysField, pos } from "./_home-life/ui";

// Defaults per system: standard door and window sizes, and typical coverage of one coat.
const DEF = {
  metric: { l: "5", w: "4", h: "2.5", door: "1.9", win: "1.5", cov: "10", sizes: [10, 5, 2.5, 1], unit: "m", vol: "L" },
  imperial: { l: "16", w: "12", h: "8", door: "21", win: "15", cov: "350", sizes: [5, 1, 0.25], unit: "ft", vol: "gal" },
} as const;

export default function PaintCalculator({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("metric");
  const [l, setL] = useState<string>(DEF.metric.l);
  const [w, setW] = useState<string>(DEF.metric.w);
  const [h, setH] = useState<string>(DEF.metric.h);
  const [doors, setDoors] = useState("1");
  const [windows, setWindows] = useState("2");
  const [doorA, setDoorA] = useState<string>(DEF.metric.door);
  const [winA, setWinA] = useState<string>(DEF.metric.win);
  const [coats, setCoats] = useState("2");
  const [cov, setCov] = useState<string>(DEF.metric.cov);
  const [waste, setWaste] = useState("10");
  const [ceiling, setCeiling] = useState(false);

  const switchSys = (s: Sys) => {
    if (s === sys) return;
    // Convert the typed room size; reset the presets to the new system's standards.
    const f = s === "imperial" ? 1 / 0.3048 : 0.3048;
    const cv = (x: string) => (Number.isFinite(pos(x)) ? String(+(pos(x) * f).toFixed(2)) : x);
    setL(cv(l));
    setW(cv(w));
    setH(cv(h));
    setDoorA(DEF[s].door);
    setWinA(DEF[s].win);
    setCov(DEF[s].cov);
    setSys(s);
  };

  const d = DEF[sys];
  const L = pos(l), W = pos(w), H = pos(h);
  const wallArea = 2 * (L + W) * H;
  const res = paint({ wallArea, ceilingArea: ceiling ? L * W : 0, doors: pos(doors) || 0, windows: pos(windows) || 0, doorArea: pos(doorA) || 0, windowArea: pos(winA) || 0, coats: pos(coats) || 1, coverage: pos(cov), waste: pos(waste) || 0 });
  const ok = Number.isFinite(res.amount) && res.amount > 0;
  const mix = ok ? cans(res.amount, [...d.sizes]) : null;
  const au = `${d.unit}²`;
  const other = sys === "metric" ? `${nf(res.amount / L_PER_GAL, 2)} gal (US)` : `${nf(res.amount * L_PER_GAL, 1)} L`;
  const mixText = mix
    ? mix.sizes
        .map((s, i) => (mix.counts[i] ? `${mix.counts[i]} x ${sys === "imperial" && s === 0.25 ? "1 qt" : sys === "imperial" ? `${s} gal` : `${s} L`}` : ""))
        .filter(Boolean)
        .join(" + ")
    : "";

  return (
    <div className="space-y-4">
      <Controls>
        <SysField t={t} sys={sys} setSys={switchSys} />
        <Check label={t.ceiling} v={ceiling} set={setCeiling} />
      </Controls>
      <Controls>
        <Num label={t.length} value={l} onChange={setL} suffix={d.unit} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <Num label={t.width} value={w} onChange={setW} suffix={d.unit} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <Num label={t.height} value={h} onChange={setH} suffix={d.unit} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <Num label={t.coats} value={coats} onChange={setCoats} className="w-[calc(50%-0.5rem)] sm:w-24" />
      </Controls>
      <Controls>
        <Num label={t.doors} value={doors} onChange={setDoors} className="w-[calc(50%-0.5rem)] sm:w-24" />
        <Num label={t.doorArea} value={doorA} onChange={setDoorA} suffix={au} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <Num label={t.windows} value={windows} onChange={setWindows} className="w-[calc(50%-0.5rem)] sm:w-24" />
        <Num label={t.windowArea} value={winA} onChange={setWinA} suffix={au} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <Num label={t.coverage} value={cov} onChange={setCov} suffix={`${au}/${d.vol}`} hint={t.coverageHint} className="w-[calc(50%-0.5rem)] sm:w-40" />
        <Num label={t.waste} value={waste} onChange={setWaste} suffix="%" hint={t.wasteHint} className="w-[calc(50%-0.5rem)] sm:w-32" />
      </Controls>
      {!ok ? (
        <p className="text-sm text-semantic-error">{t.invalid}</p>
      ) : (
        <>
          <Headline label={t.paintNeeded} value={`${nf(res.amount, 2)} ${d.vol}`} sub={other} copy={`${nf(res.amount, 2)} ${d.vol}`} c={c} />
          <Stats>
            <Stat label={t.wallArea} value={`${nf(wallArea, 1)} ${au}`} />
            <Stat label={t.openings} value={`${nf(res.openings, 1)} ${au}`} />
            <Stat label={t.paintable} value={`${nf(res.area, 1)} ${au}`} hint={sys === "metric" ? `${nf(res.area / M2_PER_FT2, 0)} ft²` : `${nf(res.area * M2_PER_FT2, 1)} m²`} />
            <Stat label={t.buy} value={<span className="text-xl">{mixText}</span>} hint={mix ? fmt(t.leftover, { x: `${nf(mix.total - res.amount, 2)} ${d.vol}` }) : undefined} />
          </Stats>
          <div className="panel space-y-1 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">{t.working}</p>
            <p dir="ltr" className="font-mono text-[12.5px]">
              walls = 2 x ({nf(L, 2)} + {nf(W, 2)}) x {nf(H, 2)} = {nf(wallArea, 2)} {au}
            </p>
            <p dir="ltr" className="font-mono text-[12.5px]">
              ({nf(wallArea, 2)} - {nf(res.openings, 2)}{ceiling ? ` + ${nf(L * W, 2)}` : ""}) x {pos(coats) || 1} / {pos(cov)} x {1 + (pos(waste) || 0) / 100} = {nf(res.amount, 2)} {d.vol}
            </p>
          </div>
        </>
      )}
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
