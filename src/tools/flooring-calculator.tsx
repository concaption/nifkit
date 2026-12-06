"use client";
import { useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, Headline, Num } from "./_utilities/ui";
import { nf, toCsv } from "./_utilities/num";
import { M2_PER_FT2, type Sys } from "./_home-life/calc";
import { RoomList, SysField, newRoom, pos, roomsArea, type Room } from "./_home-life/ui";

const WASTE = ["5", "10", "15"];

export default function FlooringCalculator({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("metric");
  const [rooms, setRooms] = useState<Room[]>(() => [newRoom(t.ex1, "5", "4"), newRoom(t.ex2, "3.5", "3")]);
  const [waste, setWaste] = useState("10");
  const [perBox, setPerBox] = useState("2.2");
  const [boxPrice, setBoxPrice] = useState("39.90");
  const [underlay, setUnderlay] = useState("15");
  const met = sys === "metric";
  const unit = met ? "m" : "ft";
  const au = `${unit}²`;
  const area = roomsArea(rooms);
  const w = pos(waste) || 0;
  const withWaste = area * (1 + w / 100);
  const pb = pos(perBox);
  const boxes = pb > 0 ? Math.ceil(withWaste / pb - 1e-9) : NaN;
  const bought = boxes * pb;
  const cost = boxes * pos(boxPrice);
  const ul = pos(underlay);
  const rolls = ul > 0 ? Math.ceil(area / ul - 1e-9) : NaN;
  const other = (x: number) => (met ? `${nf(x / M2_PER_FT2, 1)} ft²` : `${nf(x * M2_PER_FT2, 2)} m²`);
  const rows = rooms.map((r, i) => [r.name || `${t.room} ${i + 1}`, nf(pos(r.l) * pos(r.w), 2), nf(pos(r.l) * pos(r.w) * (1 + w / 100), 2)]);

  return (
    <div className="space-y-4">
      <Controls>
        <SysField
          t={t}
          sys={sys}
          setSys={(s) => {
            if (s === sys) return;
            const f = s === "imperial" ? 1 / 0.3048 : 0.3048;
            const cv = (x: string) => (Number.isFinite(pos(x)) ? String(+(pos(x) * f).toFixed(2)) : x);
            setRooms(rooms.map((r) => ({ ...r, l: cv(r.l), w: cv(r.w) })));
            setPerBox(s === "imperial" ? "23.7" : "2.2");
            setUnderlay(s === "imperial" ? "100" : "15");
            setSys(s);
          }}
        />
        <Field label={t.waste}>
          <Segmented size="field" value={WASTE.includes(waste) ? waste : ""} onChange={setWaste} label={t.waste} options={WASTE.map((x) => ({ value: x, label: `${x}%` }))} />
        </Field>
        <Num label={t.customWaste} value={waste} onChange={setWaste} suffix="%" hint={t.wasteHint} className="w-[calc(50%-0.5rem)] sm:w-32" />
      </Controls>
      <RoomList t={t} rooms={rooms} setRooms={setRooms} unit={unit} />
      <Controls>
        <Num label={t.perBox} value={perBox} onChange={setPerBox} suffix={au} hint={t.perBoxHint} className="w-[calc(50%-0.5rem)] sm:w-36" />
        <Num label={t.boxPrice} value={boxPrice} onChange={setBoxPrice} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <Num label={t.underlay} value={underlay} onChange={setUnderlay} suffix={au} hint={t.underlayHint} className="w-[calc(50%-0.5rem)] sm:w-36" />
      </Controls>
      {area > 0 && (
        <>
          <Headline label={t.order} value={Number.isFinite(boxes) ? fmt(t.nBoxes, { n: boxes }) : `${nf(withWaste, 2)} ${au}`} sub={fmt(t.covers, { a: `${nf(Number.isFinite(bought) ? bought : withWaste, 2)} ${au}` })} copy={Number.isFinite(boxes) ? String(boxes) : nf(withWaste, 2)} c={c} />
          <Stats>
            <Stat label={t.floorArea} value={`${nf(area, 2)} ${au}`} hint={other(area)} />
            <Stat label={fmt(t.withWastePct, { w })} value={`${nf(withWaste, 2)} ${au}`} hint={other(withWaste)} />
            {Number.isFinite(cost) && cost > 0 && <Stat label={t.cost} value={nf(cost, 2)} hint={fmt(t.perArea, { p: nf(cost / area, 2), u: au })} />}
            {Number.isFinite(rolls) && <Stat label={t.rolls} value={rolls} />}
          </Stats>
          <DataTable c={c} title={t.breakdown} head={[t.room, au, fmt(t.withWastePct, { w })]} rows={rows} csv={toCsv([[t.room, au, fmt(t.withWastePct, { w })], ...rows])} filename="flooring.csv" />
        </>
      )}
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
