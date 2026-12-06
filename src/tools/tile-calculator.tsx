"use client";
import { useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps, ErrorText } from "./kit";
import { Headline, Num } from "./_utilities/ui";
import { nf } from "./_utilities/num";
import { tiles, M2_PER_FT2, type Sys } from "./_home-life/calc";
import { SysField, pos } from "./_home-life/ui";

type Mode = "dims" | "area";
const WASTE = ["5", "10", "15", "20"];

export default function TileCalculator({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("metric");
  const [mode, setMode] = useState<Mode>("dims");
  const [l, setL] = useState("4");
  const [w, setW] = useState("3");
  const [area, setArea] = useState("12");
  const [tw, setTw] = useState("30");
  const [th, setTh] = useState("60");
  const [gap, setGap] = useState("3");
  const [waste, setWaste] = useState("10");
  const [perBox, setPerBox] = useState("8");
  const [price, setPrice] = useState("");

  const met = sys === "metric";
  // Everything to metres.
  const toM = met ? 1 : 0.3048;
  const areaM2 = mode === "dims" ? pos(l) * toM * pos(w) * toM : pos(area) * (met ? 1 : M2_PER_FT2);
  const twM = pos(tw) * (met ? 0.01 : 0.0254), thM = pos(th) * (met ? 0.01 : 0.0254), gM = (pos(gap) || 0) * (met ? 0.001 : 0.0254);
  const r = tiles(areaM2, twM, thM, gM, pos(waste) || 0, pos(perBox) || 0);
  const ok = Number.isFinite(r.withWaste) && areaM2 > 0 && twM > 0 && thM > 0;
  const cost = pos(price) * r.boxes;
  const showArea = (m2: number) => (met ? `${nf(m2, 2)} m²` : `${nf(m2 / M2_PER_FT2, 2)} ft²`);
  const L = met ? "m" : "ft", S = met ? "cm" : "in", G = met ? "mm" : "in";

  return (
    <div className="space-y-4">
      <Controls>
        <SysField
          t={t}
          sys={sys}
          setSys={(s) => {
            if (s === sys) return;
            setSys(s);
            if (s === "imperial") {
              setL("13"), setW("10"), setArea("130"), setTw("12"), setTh("24"), setGap("0.125");
            } else {
              setL("4"), setW("3"), setArea("12"), setTw("30"), setTh("60"), setGap("3");
            }
          }}
        />
        <Field label={t.areaFrom}>
          <Segmented size="field"
            value={mode}
            onChange={setMode}
            label={t.areaFrom}
            options={[
              { value: "dims", label: t.dims },
              { value: "area", label: t.knownArea },
            ]}
          />
        </Field>
      </Controls>
      <Controls>
        {mode === "dims" ? (
          <>
            <Num label={t.length} value={l} onChange={setL} suffix={L} className="w-[calc(50%-0.5rem)] sm:w-32" />
            <Num label={t.width} value={w} onChange={setW} suffix={L} className="w-[calc(50%-0.5rem)] sm:w-32" />
          </>
        ) : (
          <Num label={t.area} value={area} onChange={setArea} suffix={`${L}²`} className="w-full sm:w-40" />
        )}
        <Num label={t.tileW} value={tw} onChange={setTw} suffix={S} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={t.tileH} value={th} onChange={setTh} suffix={S} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={t.gap} value={gap} onChange={setGap} suffix={G} className="w-[calc(50%-0.5rem)] sm:w-28" />
      </Controls>
      <Controls>
        <Field label={t.waste}>
          <Segmented size="field" value={WASTE.includes(waste) ? waste : ""} onChange={setWaste} label={t.waste} options={WASTE.map((x) => ({ value: x, label: `${x}%` }))} />
        </Field>
        <Num label={t.customWaste} value={waste} onChange={setWaste} suffix="%" hint={t.wasteHint} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <Num label={t.perBox} value={perBox} onChange={setPerBox} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={t.pricePerBox} value={price} onChange={setPrice} className="w-[calc(50%-0.5rem)] sm:w-32" />
      </Controls>
      {!ok ? (
        <ErrorText variant="panel" msg={t.invalid} />
      ) : (
        <>
          <Headline label={t.tilesNeeded} value={nf(r.withWaste, 0)} sub={fmt(t.withWaste, { exact: nf(Math.ceil(r.exact - 1e-9), 0), w: pos(waste) || 0 })} copy={String(r.withWaste)} c={c} />
          <Stats>
            <Stat label={t.area} value={showArea(areaM2)} />
            <Stat label={t.perTile} value={showArea(r.unit)} hint={t.withGrout} />
            {r.boxes > 0 && <Stat label={t.boxes} value={nf(r.boxes, 0)} hint={fmt(t.spare, { n: r.spare })} />}
            {Number.isFinite(cost) && cost > 0 && <Stat label={t.cost} value={nf(cost, 2)} />}
          </Stats>
          <div className="panel space-y-1 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">{t.working}</p>
            <p dir="ltr" className="font-mono text-[13px]">
              ({tw} + gap) x ({th} + gap) = {showArea(r.unit)}
            </p>
            <p dir="ltr" className="font-mono text-[13px]">
              {showArea(areaM2)} / {showArea(r.unit)} = {nf(r.exact, 2)} x {1 + (pos(waste) || 0) / 100} = {nf(r.exact * (1 + (pos(waste) || 0) / 100), 2)} → {r.withWaste}
            </p>
          </div>
        </>
      )}
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
