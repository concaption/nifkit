"use client";
// Recipe scaler: paste a recipe, scale it by servings or a factor, and get kitchen-friendly amounts (½ cup, 3 tbsp
// instead of 0.1875 cups), optionally converted to US or metric units (dry ingredients weighed in grams).
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, ChipGroup, CopyButton, DownloadButton, ErrorText, Field, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { scaleRecipe, type Mode } from "./_tk-kitchen/qty";

type By = "servings" | "factor";
const KEY = "nifkit:recipe-scaler:text";
const SAMPLE = `Chocolate chip cookies (makes 24)
2 1/4 cups all-purpose flour
1 tsp baking soda
1/2 tsp salt
1 cup butter, softened
3/4 cup sugar
3/4 cup packed brown sugar
2 large eggs
1 tsp vanilla extract
2 cups chocolate chips
1 cup chopped walnuts`;

export default function RecipeScaler({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [by, setBy] = useState<By>("servings");
  const [from, setFrom] = useState("24");
  const [to, setTo] = useState("36");
  const [factor, setFactor] = useState("2");
  const [mode, setMode] = useState<Mode>("keep");
  const [ascii, setAscii] = useState(false);
  const [weigh, setWeigh] = useState(true);
  useEffect(() => {
    try {
      const s = localStorage.getItem(KEY);
      if (s) setText(s);
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, text);
    } catch {}
  }, [text]);
  useUrlState({
    by: { value: by, set: (v: string) => (v === "servings" || v === "factor") && setBy(v), default: "servings" as By },
    from: { value: from.trim(), set: setFrom, default: "24" },
    to: { value: to.trim(), set: setTo, default: "36" },
    x: { value: factor.trim(), set: setFactor, default: "2" },
    u: { value: mode, set: (v: string) => ["keep", "us", "metric"].includes(v) && setMode(v as Mode), default: "keep" as Mode },
  });

  const k = by === "servings" ? Number(to) / Number(from) : Number(factor.replace(",", "."));
  const ok = Number.isFinite(k) && k > 0 && k <= 1000;
  const lines = useMemo(() => (ok ? scaleRecipe(text, k, { mode, ascii, weigh }) : []), [ok, text, k, mode, ascii, weigh]);
  const out = lines.map((l) => l.output).join("\n");
  const scaledCount = lines.filter((l) => l.scaled).length;

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="rs-text" className="text-sm font-medium text-text-primary">
            {t.recipe}
          </label>
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setText(SAMPLE)}>
              {c.trySample}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setText("")}>
              {c.clear}
            </Button>
          </div>
        </div>
        <textarea id="rs-text" className="field min-h-48 resize-y py-2 [field-sizing:content]" dir="auto" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} />
        <p className="text-xs text-text-tertiary">{t.hint}</p>
      </div>
      <div className="panel space-y-3">
        <Field label={t.scaleBy}>
          <Segmented<By>
            size="field"
            value={by}
            onChange={setBy}
            options={[
              { value: "servings", label: t.servings },
              { value: "factor", label: t.factor },
            ]}
          />
        </Field>
        {by === "servings" ? (
          <div className="flex flex-wrap items-end gap-3">
            <Num className="w-32" label={t.makes} value={from} onChange={setFrom} />
            <Num className="w-32" label={t.want} value={to} onChange={setTo} />
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <Num className="w-32" label={t.multiplyBy} value={factor} onChange={setFactor} prefix="×" />
            <ChipGroup
              label={t.factor}
              size="sm"
              value={factor}
              onChange={setFactor}
              options={["0.25", "0.5", "1.5", "2", "3", "4"].map((x) => ({ value: x, label: `× ${x}` }))}
            />
          </div>
        )}
        <Field label={t.units}>
          <Segmented<Mode>
            size="field"
            value={mode}
            onChange={setMode}
            options={[
              { value: "keep", label: t.u_keep },
              { value: "us", label: t.u_us },
              { value: "metric", label: t.u_metric },
            ]}
          />
        </Field>
        <div className="flex flex-wrap gap-x-6">
          {mode === "metric" && <Check label={t.weigh} v={weigh} set={setWeigh} />}
          <Check label={t.ascii} v={ascii} set={setAscii} />
        </div>
      </div>
      {!ok ? (
        <ErrorText msg={t.bad} />
      ) : (
        text.trim() && (
          <section className="panel space-y-3" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{fmt(t.scaled, { k: +k.toFixed(3), n: scaledCount })}</h2>
              <div className="flex gap-2">
                <CopyButton text={out} c={c} />
                <DownloadButton data={out} filename="recipe-scaled.txt" c={c} />
              </div>
            </div>
            <ul className="space-y-1 text-sm" dir="auto">
              {lines.map((l, i) =>
                l.output.trim() ? (
                  <li key={i} className={l.scaled ? "text-text-primary" : "text-text-tertiary"}>
                    {l.output}
                    {l.scaled && l.output !== l.input && <span className="ms-2 text-xs text-text-tertiary">({l.input.trim()})</span>}
                  </li>
                ) : (
                  <li key={i} aria-hidden="true" className="h-2" />
                ),
              )}
            </ul>
            {mode === "metric" && weigh && <p className="text-xs text-text-tertiary">{t.weighNote}</p>}
          </section>
        )
      )}
    </div>
  );
}
