"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, ErrorText, fmt, type ToolProps } from "./kit";
import { GAS, INGREDIENTS, KUNITS, cToF, density, fToC, nearestGas } from "./_converters-2/cooking";
import { nf, parseNum } from "./_converters-2/num";
import { KV, ModeSwitch, Num, ValueGrid } from "./_converters-2/ui";

/** "1 1/2", "3/4", "1½", "2.5" -> number. */
function parseAmount(raw: string): number {
  const vulgar: Record<string, number> = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875 };
  let s = raw.trim();
  let extra = 0;
  const last = s.slice(-1);
  if (vulgar[last] != null) {
    extra = vulgar[last];
    s = s.slice(0, -1).trim();
    if (!s) return extra;
  }
  const m = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (m) {
    const den = Number(m[3]);
    if (!den) return NaN;
    return (m[1] ? Number(m[1]) : 0) + Number(m[2]) / den + extra;
  }
  const n = parseNum(s);
  return n + extra;
}

/** Nearest kitchen fraction (eighths and thirds): 1.5 -> "1 1/2". Empty when not close. */
function kitchenFraction(x: number): string {
  if (!(x > 0) || x > 1000) return "";
  const whole = Math.floor(x);
  const frac = x - whole;
  const cands: [number, string][] = [
    [0, ""],
    [1 / 8, "1/8"],
    [1 / 4, "1/4"],
    [1 / 3, "1/3"],
    [3 / 8, "3/8"],
    [1 / 2, "1/2"],
    [5 / 8, "5/8"],
    [2 / 3, "2/3"],
    [3 / 4, "3/4"],
    [7 / 8, "7/8"],
    [1, ""],
  ];
  let best = cands[0];
  for (const c of cands) if (Math.abs(c[0] - frac) < Math.abs(best[0] - frac)) best = c;
  if (Math.abs(best[0] - frac) > 0.03) return "";
  const w = best[0] === 1 ? whole + 1 : whole;
  if (!best[1]) return w ? String(w) : "";
  return w ? `${w} ${best[1]}` : best[1];
}

function Measure({ t, c }: ToolProps) {
  const [amt, setAmt] = useState("1");
  const [unit, setUnit] = useState("cup");
  const [ing, setIng] = useState("flourAP");
  const n = parseAmount(amt);
  const U = KUNITS.find((u) => u.id === unit)!;
  const dens = density(ing);
  const ml = Number.isFinite(n) ? (U.kind === "vol" ? n * U.f : (n * U.f) / dens) : NaN;
  const g = Number.isFinite(ml) ? ml * dens : NaN;
  const uname = (id: string) => t["u_" + id] ?? id;
  const opts = KUNITS.map((u) => ({ value: u.id, label: `${uname(u.id)} (${u.sym})` }));
  const ingOpts = INGREDIENTS.map((i) => ({ value: i.id, label: t["i_" + i.id] ?? i.id }));
  const tile = (u: (typeof KUNITS)[number]) => {
    const v = u.kind === "vol" ? ml / u.f : g / u.f;
    const fr = ["tsp", "tbsp", "cup", "cupMetric", "cupUK", "floz", "oz", "lb", "pint", "quart"].includes(u.id) ? kitchenFraction(v) : "";
    return {
      label: `${uname(u.id)} (${u.sym})`,
      value: Number.isFinite(v) ? `${nf(v, v < 10 ? 3 : 1)}${fr && fr !== nf(v, 3) ? `  ≈ ${fr}` : ""}` : "-",
      copy: Number.isFinite(v) ? String(Number(v.toFixed(3))) : "",
    };
  };
  return (
    <div className="space-y-4">
      <div className="panel grid items-end gap-4 sm:grid-cols-3">
        <Num label={t.amount} value={amt} onChange={setAmt} hint={t.amountHint} invalid={!!amt.trim() && !Number.isFinite(n)} />
        <Select className="py-2.5 text-sm" label={t.unit} value={unit} onChange={setUnit} options={opts} searchable />
        <Select className="py-2.5 text-sm" label={t.ingredient} value={ing} onChange={setIng} options={ingOpts} searchable />
      </div>
      <ErrorText msg={amt.trim() && !Number.isFinite(n) ? t.invalid : null} />
      {Number.isFinite(g) && (
        <div className="panel border-brand-primary/30 bg-brand-primary-light/30" aria-live="polite">
          <div className="text-[24px] font-semibold tabular-nums text-text-primary" dir="auto">
            {fmt(t.headline, { amt: amt.trim(), unit: U.sym, ing: (t["i_" + ing] ?? ing).toLowerCase(), g: nf(g, g < 10 ? 1 : 0), ml: nf(ml, ml < 10 ? 1 : 0) })}
          </div>
          <div className="mt-1 text-sm text-text-secondary">{fmt(t.densityLine, { g: nf(dens * 236.5882365, 0) })}</div>
        </div>
      )}
      <div>
        <h2 className="mb-2 text-sm font-medium text-text-primary">{t.volume}</h2>
        <ValueGrid c={c} items={KUNITS.filter((u) => u.kind === "vol" && u.id !== unit).map(tile)} />
      </div>
      <div>
        <h2 className="mb-2 text-sm font-medium text-text-primary">{t.weight}</h2>
        <ValueGrid c={c} items={KUNITS.filter((u) => u.kind === "mass" && u.id !== unit).map(tile)} />
      </div>
      <p className="text-xs text-text-tertiary">{t.estimateNote}</p>
    </div>
  );
}

function Oven({ t }: ToolProps) {
  const [val, setVal] = useState("180");
  const [unit, setUnit] = useState<"c" | "f" | "gas">("c");
  const [fan, setFan] = useState(false);
  let cConv = NaN;
  const n = parseNum(val);
  if (unit === "gas") {
    const g = GAS.find((x) => x.mark === val.trim().replace("½", "1/2").replace("¼", "1/4"));
    cConv = g ? g.c : NaN;
  } else if (Number.isFinite(n)) {
    const c = unit === "c" ? n : fToC(n);
    cConv = fan ? c + 20 : c; // a fan oven runs about 20 °C hotter than its dial
  }
  const gas = Number.isFinite(cConv) ? nearestGas(cConv) : null;
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        {unit === "gas" ? (
          <Select
            className="py-2.5 text-sm"
            containerClassName="w-40"
            label={t.gasMark}
            value={GAS.some((g) => g.mark === val) ? val : "4"}
            onChange={setVal}
            options={GAS.map((g) => ({ value: g.mark, label: `${t.gasMark} ${g.mark}` }))}
          />
        ) : (
          <Num className="w-40" label={t.temperature} value={val} onChange={setVal} suffix={unit === "c" ? "°C" : "°F"} />
        )}
        <ModeSwitch
          value={unit}
          onChange={(u) => {
            if (u === "gas") setVal(gas?.mark ?? "4");
            else if (unit === "gas" && Number.isFinite(cConv)) setVal(String(Math.round(u === "c" ? cConv : cToF(cConv))));
            setUnit(u);
          }}
          label={t.unit}
          options={[
            { value: "c", label: "°C" },
            { value: "f", label: "°F" },
            { value: "gas", label: t.gasMark },
          ]}
        />
        {unit !== "gas" && <Check label={t.isFan} v={fan} set={setFan} />}
      </div>
      {Number.isFinite(cConv) && (
        <KV
          rows={[
            [t.conventionalC, `${nf(cConv, 0)} °C`],
            [t.conventionalF, `${nf(cToF(cConv), 0)} °F`],
            [t.fanC, `${nf(cConv - 20, 0)} °C`],
            [t.gasMark, gas ? `${gas.mark}` : "-"],
            [t.heat, gas ? t["w_" + gas.word] : "-"],
          ]}
        />
      )}
      <div className="panel p-0">
        <div className="border-b border-border px-4 py-3 text-sm font-medium text-text-primary">{t.chart}</div>
        <div className="overflow-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="bg-surface-section text-text-secondary">
              <tr>
                <th className="px-4 py-2 text-start font-medium">{t.gasMark}</th>
                <th className="px-4 py-2 text-end font-medium">°C</th>
                <th className="px-4 py-2 text-end font-medium">{t.fanShort}</th>
                <th className="px-4 py-2 text-end font-medium">°F</th>
                <th className="px-4 py-2 text-start font-medium">{t.heat}</th>
              </tr>
            </thead>
            <tbody>
              {GAS.map((g) => (
                <tr key={g.mark} className={cn("border-t border-border", gas?.mark === g.mark && "bg-brand-primary-light/40")}>
                  <td className="px-4 py-1.5 text-text-primary" dir="ltr">{g.mark}</td>
                  <td className="px-4 py-1.5 text-end text-text-primary" dir="ltr">{g.c}</td>
                  <td className="px-4 py-1.5 text-end text-text-primary" dir="ltr">{g.c - 20}</td>
                  <td className="px-4 py-1.5 text-end text-text-primary" dir="ltr">{g.f}</td>
                  <td className="px-4 py-1.5 text-text-secondary">{t["w_" + g.word]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function CookingConverter(props: ToolProps) {
  const { t } = props;
  const [tab, setTab] = useState<"measure" | "oven">("measure");
  return (
    <div className="space-y-4">
      <ModeSwitch
        value={tab}
        onChange={setTab}
        label={t.mode}
        options={[
          { value: "measure", label: t.measures },
          { value: "oven", label: t.oven },
        ]}
      />
      {tab === "measure" ? <Measure {...props} /> : <Oven {...props} />}
    </div>
  );
}
