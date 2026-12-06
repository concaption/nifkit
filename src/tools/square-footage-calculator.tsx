"use client";
import { useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, Headline, Num } from "./_utilities/ui";
import { nf, toCsv } from "./_utilities/num";
import { M2_PER_FT2, type Sys } from "./_home-life/calc";
import { RoomList, SysField, newRoom, pos, roomsArea, type Room } from "./_home-life/ui";

type PriceUnit = "area" | "total";

export default function SquareFootageCalculator({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("imperial");
  const [rooms, setRooms] = useState<Room[]>(() => [newRoom(t.ex1, "14", "12"), newRoom(t.ex2, "12", "10"), newRoom(t.ex3, "10", "8")]);
  const [price, setPrice] = useState("4.50");
  const [priceUnit, setPriceUnit] = useState<PriceUnit>("area");
  const unit = sys === "metric" ? "m" : "ft";
  const raw = roomsArea(rooms);
  const ft2 = sys === "imperial" ? raw : raw / M2_PER_FT2;
  const m2 = ft2 * M2_PER_FT2;
  const p = pos(price);
  const cost = priceUnit === "area" ? p * raw : p;
  const perArea = priceUnit === "area" ? p : raw > 0 ? p / raw : NaN;
  const areaLabel = `${unit}²`;

  const rows = rooms.map((r, i) => {
    const a = pos(r.l) * pos(r.w);
    const af = sys === "imperial" ? a : a / M2_PER_FT2;
    return [r.name || `${t.room} ${i + 1}`, `${r.l} x ${r.w} ${unit}`, Number.isFinite(af) ? nf(af, 2) : "-", Number.isFinite(af) ? nf(af * M2_PER_FT2, 2) : "-"];
  });
  const csv = toCsv([[t.room, t.size, "ft²", "m²"], ...rows, [t.total, "", nf(ft2, 2), nf(m2, 2)]]);

  return (
    <div className="space-y-4">
      <Controls>
        <SysField t={t} sys={sys} setSys={setSys} />
      </Controls>
      <RoomList t={t} rooms={rooms} setRooms={setRooms} unit={unit} />
      <Headline label={t.totalArea} value={sys === "imperial" ? `${nf(ft2, 2)} ft²` : `${nf(m2, 2)} m²`} sub={sys === "imperial" ? `${nf(m2, 2)} m²` : `${nf(ft2, 2)} ft²`} copy={sys === "imperial" ? `${nf(ft2, 2)} ft²` : `${nf(m2, 2)} m²`} c={c} />
      <Stats>
        <Stat label={t.sqYards} value={nf(ft2 / 9, 2)} hint="yd²" />
        <Stat label={t.acres} value={nf(m2 / 4046.8564224, 4)} hint="ac" />
        <Stat label={t.sqInches} value={nf(ft2 * 144, 0)} hint="in²" />
        <Stat label={t.rooms} value={rooms.length} />
      </Stats>
      <Controls>
        <Field label={t.priceIs}>
          <Segmented size="field"
            value={priceUnit}
            onChange={setPriceUnit}
            label={t.priceIs}
            options={[
              { value: "area", label: fmt(t.perArea, { u: areaLabel }) },
              { value: "total", label: t.totalPrice },
            ]}
          />
        </Field>
        <Num label={priceUnit === "area" ? fmt(t.pricePer, { u: areaLabel }) : t.totalPrice} value={price} onChange={setPrice} className="w-full sm:w-44" />
      </Controls>
      {Number.isFinite(p) && p > 0 && raw > 0 && (
        <Stats>
          <Stat label={t.totalCost} value={nf(cost, 2)} live />
          <Stat label={fmt(t.pricePer, { u: areaLabel })} value={nf(perArea, 2)} />
          <Stat label={fmt(t.pricePer, { u: sys === "imperial" ? "m²" : "ft²" })} value={nf(sys === "imperial" ? perArea / M2_PER_FT2 : perArea * M2_PER_FT2, 2)} />
        </Stats>
      )}
      <DataTable c={c} title={t.breakdown} head={[t.room, t.size, "ft²", "m²"]} rows={[...rows, [t.total, "", nf(ft2, 2), nf(m2, 2)]]} csv={csv} filename="square-footage.csv" />
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
