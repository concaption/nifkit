"use client";
// Unit converter by category (mathjs units) and a searchable list of physical constants.
import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Plus } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { CopyButton, Segmented } from "../kit";
import { useCalc } from "./ctx";
import { explain } from "./errors";
import { floatMath, type M } from "./math";
import { loadPart, savePart } from "./store";

/* eslint-disable @typescript-eslint/no-explicit-any */

export const UNIT_CATS: Record<string, string[]> = {
  length: ["m", "km", "cm", "mm", "um", "nm", "mi", "yd", "ft", "in", "angstrom", "au", "lightyear", "parsec", "nmi", "furlong", "chain", "rod"],
  mass: ["kg", "g", "mg", "ug", "tonne", "lb", "oz", "stone", "ton", "grain", "dram", "u"],
  time: ["s", "ms", "us", "ns", "minute", "hour", "day", "week", "month", "year", "decade", "century"],
  temperature: ["degC", "degF", "K", "degR"],
  area: ["m2", "km2", "cm2", "mm2", "hectare", "acre", "sqmi", "sqyd", "sqft", "sqin", "are"],
  volume: ["L", "mL", "m3", "cm3", "gallon", "quart", "pint", "cup", "fluidounce", "tablespoon", "teaspoon", "cuft", "cuin", "cuyd", "oilbarrel"],
  speed: ["m/s", "km/h", "mi/h", "ft/s", "knot", "cm/s"],
  energy: ["J", "kJ", "MJ", "cal", "kcal", "Wh", "kWh", "eV", "BTU", "erg"],
  power: ["W", "kW", "MW", "hp", "mW", "BTU/h"],
  pressure: ["Pa", "kPa", "MPa", "bar", "mbar", "atm", "psi", "mmHg", "torr", "inH2O"],
  data: ["b", "B", "kB", "MB", "GB", "TB", "KiB", "MiB", "GiB", "TiB", "kb", "Mb", "Gb"],
  angle: ["deg", "rad", "grad", "arcmin", "arcsec", "cycle"],
  frequency: ["Hz", "kHz", "MHz", "GHz", "1/minute"],
  force: ["N", "kN", "lbf", "dyn", "kip", "kgf"],
  electric: ["V", "mV", "kV", "A", "mA", "ohm", "kohm", "C", "mAh", "F", "uF"],
};

export const CONSTANTS = [
  "pi",
  "e",
  "phi",
  "tau",
  "speedOfLight",
  "gravitationConstant",
  "planckConstant",
  "reducedPlanckConstant",
  "elementaryCharge",
  "electronMass",
  "protonMass",
  "neutronMass",
  "atomicMass",
  "avogadro",
  "boltzmann",
  "gasConstant",
  "faraday",
  "stefanBoltzmann",
  "magneticConstant",
  "electricConstant",
  "vacuumImpedance",
  "coulomb",
  "fineStructure",
  "rydberg",
  "bohrRadius",
  "bohrMagneton",
  "gravity",
  "molarVolume",
  "wienDisplacement",
  "planckLength",
  "planckMass",
  "planckTime",
  "planckTemperature",
];

type UState = { tab: "convert" | "constants"; cat: string; value: string; from: string; to: string };
const DEFAULT: UState = { tab: "convert", cat: "length", value: "1", from: "mi", to: "km" };

export function UnitsPanel() {
  const { t, c, sendToSheet, pushHistory } = useCalc();
  const [m, setM] = useState<M | null>(null);
  const [st, setSt] = useState<UState>(DEFAULT);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    floatMath("rad").then(setM);
    setSt(loadPart("units", DEFAULT));
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) savePart("units", st);
  }, [st, loaded]);

  // Keep only names this mathjs build knows.
  const cats = useMemo(() => {
    if (!m) return UNIT_CATS;
    const out: Record<string, string[]> = {};
    for (const [k, list] of Object.entries(UNIT_CATS))
      out[k] = list.filter((u) => {
        try {
          (m as any).unit(1, u);
          return true;
        } catch {
          return false;
        }
      });
    return out;
  }, [m]);
  const units = cats[st.cat] ?? [];
  const set = (p: Partial<UState>) => setSt((s) => ({ ...s, ...p }));

  const conv = useMemo(() => {
    if (!m) return null;
    const mm = m as any;
    try {
      const v = mm.evaluate(st.value.trim() || "0");
      const n = typeof v === "number" ? v : Number(mm.number(v));
      const u = mm.unit(n, st.from);
      const all = units.map((name) => {
        try {
          return { name, value: u.toNumber(name) as number };
        } catch {
          return { name, value: NaN };
        }
      });
      return { n, result: u.toNumber(st.to) as number, all };
    } catch (e) {
      return { error: explain(e, t) };
    }
  }, [m, st.value, st.from, st.to, units, t]);

  const num = (x: number) => (m ? (m as any).format(x, { precision: 12, lowerExp: -9, upperExp: 15 }) : String(x));
  const unitOpts = units.map((u) => ({ value: u, label: u }));

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">
      <Segmented
        value={st.tab}
        onChange={(tab) => set({ tab })}
        label={t.unitsTab}
        options={[
          { value: "convert", label: t.unitConverter },
          { value: "constants", label: t.constants },
        ]}
      />
      {st.tab === "convert" ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            <Select
              label={t.category}
              value={st.cat}
              onChange={(cat) => {
                const list = cats[cat] ?? [];
                set({ cat, from: list[0] ?? "", to: list[1] ?? list[0] ?? "" });
              }}
              options={Object.keys(UNIT_CATS).map((k) => ({ value: k, label: t["ucat_" + k] }))}
            />
            <label className="flex min-w-0 flex-col gap-1">
              <span className="label">{t.value}</span>
              <input value={st.value} onChange={(e) => set({ value: e.target.value })} className="field h-10 font-mono" dir="ltr" inputMode="decimal" />
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Select label={t.fromUnit} value={st.from} onChange={(from) => set({ from })} options={unitOpts} searchable containerClassName="min-w-0 flex-1" />
            <IconButton label={t.swap} variant="secondary" onClick={() => set({ from: st.to, to: st.from })} className="mb-0.5">
              <ArrowLeftRight size={16} aria-hidden="true" />
            </IconButton>
            <Select label={t.toUnit} value={st.to} onChange={(to) => set({ to })} options={unitOpts} searchable containerClassName="min-w-0 flex-1" />
          </div>
          {conv && "error" in conv ? (
            <p className="text-[13px] text-semantic-error">{conv.error}</p>
          ) : conv ? (
            <>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-card p-3" dir="ltr">
                <span className="font-mono text-[18px] font-semibold text-text-primary">
                  {num(conv.n)} {st.from} = {num(conv.result)} {st.to}
                </span>
                <div className="ms-auto flex gap-1.5">
                  <CopyButton text={num(conv.result)} c={c} />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const expr = `${st.value} ${st.from} to ${st.to}`;
                      pushHistory(expr, `${num(conv.result)} ${st.to}`, "units");
                      sendToSheet(expr);
                    }}
                  >
                    {t.sendToSheet}
                  </Button>
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border border-border">
                <table className="w-full text-[13px]" dir="ltr">
                  <tbody>
                    {conv.all.map((r) => (
                      <tr key={r.name} className="border-b border-border/60 last:border-0 hover:bg-surface-section">
                        <td className="px-3 py-1.5 text-end font-mono text-text-primary">{num(r.value)}</td>
                        <td className="w-32 px-3 py-1.5 font-mono text-text-secondary">{r.name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          <p className="text-[11.5px] text-text-tertiary">{t.unitsHint}</p>
        </div>
      ) : (
        <Constants m={m} q={q} setQ={setQ} />
      )}
    </div>
  );
}

function Constants({ m, q, setQ }: { m: M | null; q: string; setQ: (s: string) => void }) {
  const { t, c, sendToSheet } = useCalc();
  const rows = useMemo(() => {
    if (!m) return [];
    const mm = m as any;
    return CONSTANTS.filter((k) => k in mm)
      .map((k) => {
        const v = mm[k];
        let text = "";
        try {
          text = mm.format(v, { precision: 10 });
        } catch {
          text = String(v);
        }
        return { k, name: t["c_" + k] ?? k, text };
      })
      .filter((r) => !q || (r.name + " " + r.k).toLowerCase().includes(q.toLowerCase()));
  }, [m, q, t]);
  return (
    <div className="space-y-3">
      <SearchInput value={q} onChange={setQ} placeholder={t.searchConstants} />
      <ul className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border">
        {rows.map((r) => (
          <li key={r.k} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] text-text-primary">{r.name}</p>
              <p className="font-mono text-[12px] text-text-tertiary" dir="ltr">
                {r.k}
              </p>
            </div>
            <span className="font-mono text-[13px] text-text-primary" dir="ltr">
              {r.text}
            </span>
            <div className="flex gap-1">
              <CopyButton text={r.text} c={c} variant="ghost" />
              <IconButton label={t.insertConstant} size="sm" onClick={() => sendToSheet(r.k)}>
                <Plus size={15} aria-hidden="true" />
              </IconButton>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
