"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nfx, num } from "./_utilities-2/num";
import { Readout } from "./_utilities-2/ui";

type Dist = "km" | "mi";
type Eco = "l100" | "kml" | "mpgus" | "mpguk";
type Vol = "l" | "galus" | "galuk";
const L_PER = { l: 1, galus: 3.785411784, galuk: 4.54609 };
const KM_PER_MI = 1.609344;

/** Litres per km for each economy unit. */
function litresPerKm(v: number, e: Eco) {
  if (e === "l100") return v / 100;
  if (e === "kml") return 1 / v;
  if (e === "mpgus") return L_PER.galus / (v * KM_PER_MI);
  return L_PER.galuk / (v * KM_PER_MI);
}

export default function FuelCostCalculator({ t }: ToolProps) {
  const [dist, setDist] = useState("250");
  const [du, setDu] = useState<Dist>("km");
  const [eco, setEco] = useState("7.5");
  const [eu, setEu] = useState<Eco>("l100");
  const [price, setPrice] = useState("1.80");
  const [pu, setPu] = useState<Vol>("l");
  const [round, setRound] = useState(false);
  const [people, setPeople] = useState<number | null>(1);
  const [fuel, setFuel] = useState("2.31");

  const km = num(dist) * (du === "mi" ? KM_PER_MI : 1) * (round ? 2 : 1);
  const lpk = litresPerKm(num(eco), eu);
  const litres = km * lpk;
  const pricePerL = num(price) / L_PER[pu];
  const cost = litres * pricePerL;
  const ok = [km, lpk, cost].every((x) => isFinite(x) && x >= 0) && num(eco) > 0;
  const n = Math.max(1, people ?? 1);
  const shownVol = litres / L_PER[pu];
  const volUnit = pu === "l" ? "L" : "gal";
  const perDist = du === "km" ? cost / km : (cost / km) * KM_PER_MI;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-[calc(50%-0.5rem)] sm:w-36">
          <Input label={t.distance} value={dist} onChange={(e) => setDist(e.target.value)} inputMode="decimal" dir="ltr" />
        </div>
        <Select label={t.unit} value={du} onChange={(v) => setDu(v as Dist)} containerClassName="w-[calc(50%-0.5rem)] sm:w-36" options={[{ value: "km", label: t.km }, { value: "mi", label: t.mi }]} />
        <Check label={t.round} v={round} set={setRound} />
      </Controls>
      <Controls>
        <div className="w-[calc(50%-0.5rem)] sm:w-36">
          <Input label={t.economy} value={eco} onChange={(e) => setEco(e.target.value)} inputMode="decimal" dir="ltr" />
        </div>
        <Select
          label={t.unit}
          value={eu}
          onChange={(v) => setEu(v as Eco)}
          containerClassName="w-[calc(50%-0.5rem)] sm:w-44"
          options={[
            { value: "l100", label: "L/100 km" },
            { value: "kml", label: "km/L" },
            { value: "mpgus", label: "MPG (US)" },
            { value: "mpguk", label: "MPG (UK)" },
          ]}
        />
        <div className="w-[calc(50%-0.5rem)] sm:w-36">
          <Input label={t.price} value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" dir="ltr" />
        </div>
        <Select
          label={t.per}
          value={pu}
          onChange={(v) => setPu(v as Vol)}
          containerClassName="w-[calc(50%-0.5rem)] sm:w-44"
          options={[
            { value: "l", label: t.litre },
            { value: "galus", label: t.galUs },
            { value: "galuk", label: t.galUk },
          ]}
        />
        <div className="w-[calc(50%-0.5rem)] sm:w-32">
          <NumberField label={t.people} value={people} onChange={setPeople} min={1} max={100} />
        </div>
        <Select
          label={t.fuel}
          value={fuel}
          onChange={setFuel}
          containerClassName="w-[calc(50%-0.5rem)] sm:w-48"
          options={[
            { value: "2.31", label: t.petrol },
            { value: "2.68", label: t.diesel },
            { value: "1.51", label: "LPG" },
          ]}
        />
      </Controls>
      {ok ? (
        <>
          <Readout label={round ? t.costRound : t.cost} value={nfx(cost)} sub={n > 1 ? fmt(t.each, { x: nfx(cost / n) }) : undefined} />
          <Stats>
            <Stat label={t.fuelNeeded} value={`${nfx(shownVol, 1)} ${volUnit}`} />
            <Stat label={du === "km" ? t.perKm : t.perMi} value={nfx(perDist, 3)} />
            <Stat label={t.totalDistance} value={`${nfx(du === "km" ? km : km / KM_PER_MI, 0)} ${du}`} />
            <Stat label={t.co2} value={`${nfx(litres * Number(fuel), 1)} kg`} hint={t.co2Hint} />
          </Stats>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.fill}</p>
      )}
    </div>
  );
}
