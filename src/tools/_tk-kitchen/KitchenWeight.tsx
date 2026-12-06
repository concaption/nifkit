"use client";
// Cups to grams, grams to cups and tablespoons to grams for 45+ ingredients (King Arthur Baking and USDA densities),
// with the cup or spoon standard selectable, kitchen fractions, a common-amounts table and the same amount for every
// ingredient. One component, three tools.
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { ChipGroup, CopyButton, DataTable, ErrorText, Field, ResultHero, Stat, Stats, fmt, useUrlState, type ToolProps } from "../kit";
import { Num } from "../_utilities/ui";
import { CUPS, INGREDIENTS, TBSPS, TSP_ML, gPerMl, ingredient } from "./data";
import { kitchenFraction, parseQty } from "./qty";

export type From = "cup" | "g" | "tbsp";
const r0 = (x: number) => (x >= 100 ? Math.round(x) : x >= 10 ? +x.toFixed(1) : +x.toFixed(2));
const COMMON: Record<From, number[]> = {
  cup: [1 / 8, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 1.5, 2, 3],
  tbsp: [0.5, 1, 2, 3, 4, 5, 6, 8, 12, 16],
  g: [10, 25, 50, 100, 125, 150, 200, 250, 500, 1000],
};

export default function KitchenWeight({ t, c, from }: ToolProps & { from: From }) {
  const def = from === "g" ? "250" : from === "tbsp" ? "2" : "1";
  const [amt, setAmt] = useState(def);
  const [ing, setIng] = useState(from === "tbsp" ? "butter" : "flourAP");
  const [std, setStd] = useState("us");
  useUrlState({
    a: { value: amt.trim(), set: setAmt, default: def, maxLen: 20 },
    i: { value: ing, set: (v: string) => INGREDIENTS.some((x) => x.id === v) && setIng(v), default: from === "tbsp" ? "butter" : "flourAP", maxLen: 24 },
    s: { value: std, set: setStd, default: "us", maxLen: 10 },
  });

  const spoon = from === "tbsp";
  const stdMl = (spoon ? TBSPS : CUPS).find((s) => s.id === std)?.ml ?? (spoon ? TBSPS[0].ml : CUPS[0].ml);
  const q = parseQty(amt);
  const ok = q !== null && q >= 0 && q < 1e7;
  const ingOpts = useMemo(() => INGREDIENTS.map((i) => ({ value: i.id, label: t[`i_${i.id}`] ?? i.id })).sort((a, b) => a.label.localeCompare(b.label)), [t]);
  const unitWord = (x: number) => (spoon ? t.tbsp : x > 1 + 1e-9 ? t.cups : t.cup);

  /** Grams for a volume amount, or volume (in the chosen unit) for grams. */
  const toG = (v: number, id = ing) => v * stdMl * gPerMl(id);
  const toVol = (g: number, id = ing) => g / (stdMl * gPerMl(id));

  let value = "",
    sub = "",
    copy = "";
  const stats: { label: string; value: string }[] = [];
  if (ok) {
    if (from === "g") {
      const v = toVol(q);
      const kf = kitchenFraction(v);
      value = `${kf.text} ${unitWord(v)}`;
      sub = fmt(t.exactCups, { n: r0(v) });
      copy = value;
      const ml = v * stdMl;
      stats.push({ label: t.tbspEq, value: String(r0(ml / TBSPS[0].ml)) }, { label: t.ml, value: String(r0(ml)) });
      if (v < 0.25) stats.push({ label: t.tspEq, value: kitchenFraction(ml / TSP_ML).text });
    } else {
      const g = toG(q);
      value = `${r0(g)} g`;
      sub = fmt(t.ounces, { n: r0(g / 28.349523125) });
      copy = value;
      stats.push({ label: t.ml, value: String(r0(q * stdMl)) });
      if (spoon) stats.push({ label: t.tspEq, value: String(r0((q * stdMl) / TSP_ML)) });
      else stats.push({ label: t.tbspEq, value: String(r0((q * stdMl) / TBSPS[0].ml)) });
    }
  }

  const src = ingredient(ing).src;
  const stdOpts = (spoon ? TBSPS : CUPS).map((s) => ({ value: s.id, label: fmt(t[`std_${spoon ? "t" : "c"}_${s.id}`], { ml: +s.ml.toFixed(1) }) }));

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Num className="w-36" label={from === "g" ? t.grams : spoon ? t.tablespoons : t.cupsIn} value={amt} onChange={setAmt} suffix={from === "g" ? "g" : undefined} placeholder={from === "g" ? "250" : "1 1/2"} />
          <Field label={t.ingredient} className="min-w-0 flex-1 basis-56">
            <Select aria-label={t.ingredient} searchable value={ing} onChange={setIng} options={ingOpts} />
          </Field>
        </div>
        <Field label={spoon ? t.spoonStd : t.cupStd}>
          <ChipGroup label={spoon ? t.spoonStd : t.cupStd} size="sm" value={std} onChange={setStd} options={stdOpts} />
        </Field>
      </div>
      {!ok ? (
        <ErrorText msg={amt.trim() ? t.bad : null} />
      ) : (
        <>
          <ResultHero live label={fmt(from === "g" ? t.resultG : t.resultV, { amt: amt.trim(), unit: from === "g" ? "g" : unitWord(q), ing: t[`i_${ing}`] })} value={value} sub={sub} action={<CopyButton text={copy} c={c} />} />
          <Stats>
            {stats.map((s) => (
              <Stat key={s.label} label={s.label} value={s.value} />
            ))}
            <Stat label={t.density} value={fmt(t.perCup, { g: ingredient(ing).g })} />
          </Stats>
        </>
      )}
      <DataTable
        title={fmt(t.common, { ing: t[`i_${ing}`] })}
        dense
        rows={COMMON[from].map((v) => ({ v }))}
        rowKey={(r) => r.v}
        columns={
          from === "g"
            ? [
                { header: t.grams, mono: true, render: (r) => `${r.v} g` },
                { header: t.cups, mono: true, align: "end", render: (r) => `${kitchenFraction(toVol(r.v)).text} (${r0(toVol(r.v))})` },
              ]
            : [
                { header: spoon ? t.tablespoons : t.cups, mono: true, render: (r) => `${kitchenFraction(r.v).text} ${unitWord(r.v)}` },
                { header: t.grams, mono: true, align: "end", render: (r) => `${r0(toG(r.v))} g` },
              ]
        }
      />
      {ok && (
        <DataTable
          title={fmt(t.allIng, { amt: `${amt.trim()} ${from === "g" ? "g" : unitWord(q)}` })}
          dense
          rows={ingOpts}
          rowKey={(r) => r.value}
          rowClassName={(r) => (r.value === ing ? "bg-brand-primary-light/40" : undefined)}
          columns={[
            { header: t.ingredient, render: (r) => r.label },
            from === "g"
              ? { header: t.cups, mono: true, align: "end", render: (r) => kitchenFraction(toVol(q, r.value)).text }
              : { header: t.grams, mono: true, align: "end", render: (r) => `${r0(toG(q, r.value))} g` },
          ]}
        />
      )}
      <p className="text-xs text-text-tertiary">{fmt(t.source, { src: t[`src_${src}`] })}</p>
    </div>
  );
}
