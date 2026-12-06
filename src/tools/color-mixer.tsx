"use client";
import { useMemo, useState } from "react";
import { Check as CheckIcon, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { ColorField, CopyButton, Field, Segmented, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { readableOn } from "./_design/color";
import { CopyRows } from "./_design/w2";
import { colorMixCss, fmtOklch, mixMany, parseAny, ramp, rgbToOklch, type MixSpace, type RGB } from "./_tk-dev-design/color";

type Item = { hex: string; w: number };
const hexOf = (c: RGB) => "#" + [c.r, c.g, c.b].map((x) => x.toString(16).padStart(2, "0")).join("");
const SPACES: { value: MixSpace; label: string }[] = [
  { value: "oklab", label: "OKLab" },
  { value: "oklch", label: "OKLCH" },
  { value: "srgb", label: "sRGB" },
  { value: "srgb-linear", label: "Linear" },
];
const DEFAULT: Item[] = [
  { hex: "#2563eb", w: 50 },
  { hex: "#facc15", w: 50 },
];

export default function ColorMixer({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>(DEFAULT);
  const [space, setSpace] = useState<MixSpace>("oklab");
  const [steps, setSteps] = useState<number | null>(7);
  const [copied, setCopied] = useState<number | null>(null);

  useUrlState({
    colors: {
      value: items.map((x) => x.hex.slice(1) + "-" + x.w).join("."),
      default: "2563eb-50.facc15-50",
      maxLen: 120,
      set: (v: string) => {
        const xs = v
          .split(".")
          .map((p) => {
            const [h, w] = p.split("-");
            return /^[0-9a-f]{6}$/i.test(h ?? "") ? { hex: "#" + h.toLowerCase(), w: Math.max(0, Math.min(100, +w || 0)) } : null;
          })
          .filter((x): x is Item => !!x)
          .slice(0, 6);
        if (xs.length >= 2) setItems(xs);
      },
    },
    space: { value: space, default: "oklab", set: (v: string) => SPACES.some((s) => s.value === v) && setSpace(v as MixSpace) },
    steps: { value: steps ?? 7, default: 7, set: (v: number) => setSteps(Math.max(2, Math.min(24, Math.round(v)))) },
  });

  const cols = items.map((x) => parseAny(x.hex) ?? { r: 0, g: 0, b: 0, a: 1 });
  const total = items.reduce((s, x) => s + x.w, 0);
  const result = useMemo(() => mixMany(cols.map((color, i) => ({ color, weight: items[i].w })), space), [items, space]); // eslint-disable-line react-hooks/exhaustive-deps
  const css = colorMixCss(items.map((x) => ({ css: x.hex, weight: x.w })), space);
  const n = Math.max(2, Math.min(24, steps ?? 7));
  const path = useMemo(() => ramp(cols, n, space).map(hexOf), [items, n, space]); // eslint-disable-line react-hooks/exhaustive-deps
  const gradient = `linear-gradient(to right in ${space}, ${items.map((x) => x.hex).join(", ")})`;

  const set = (i: number, p: Partial<Item>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const add = () => setItems((xs) => (xs.length >= 6 ? xs : [...xs, { hex: "#ef4444", w: 50 }]));
  const remove = (i: number) => setItems((xs) => (xs.length <= 2 ? xs : xs.filter((_, j) => j !== i)));
  const copyStep = async (i: number) => {
    await copyText(path[i]);
    setCopied(i);
    setTimeout(() => setCopied((x) => (x === i ? null : x)), 1200);
  };

  const rh = result ? hexOf(result) : null;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="panel space-y-4">
          <Field label={t.space} hint={t.spaceHint}>
            <Segmented value={space} onChange={setSpace} options={SPACES} label={t.space} />
          </Field>
          <ul className="space-y-3">
            {items.map((x, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-end gap-3">
                <ColorField label={fmt(t.colorN, { n: i + 1 })} value={x.hex} onChange={(v) => set(i, { hex: v })} acceptCss parse={(s) => (parseAny(s) ? hexOf(parseAny(s)!) : null)} eyedropperLabel={t.eyedropper} />
                <Slider
                  label={t.amount}
                  value={x.w}
                  onChange={(w) => set(i, { w })}
                  min={0}
                  max={100}
                  step={1}
                  showValue
                  formatValue={(v) => (total ? `${Math.round((v / total) * 100)}%` : "0%")}
                  thumbLabel={fmt(t.amountOf, { n: i + 1 })}
                />
                <IconButton label={fmt(t.removeN, { n: i + 1 })} variant="ghost" disabled={items.length <= 2} onClick={() => remove(i)}>
                  <Trash2 size={16} aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="sm" className="gap-1.5" disabled={items.length >= 6} onClick={add}>
              <Plus size={15} aria-hidden="true" />
              {t.add}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setItems(items.map((x) => ({ ...x, w: 50 })))}>
              {t.equal}
            </Button>
          </div>
        </div>

        <div className="min-w-0 space-y-3" aria-live="polite">
          {result && rh ? (
            <>
              <div className="grid h-36 place-items-center rounded-2xl border border-border text-center" style={{ background: rh, color: readableOn(result) }}>
                <div>
                  <div className="text-xs font-medium opacity-80">{t.result}</div>
                  <div className="font-mono text-2xl font-semibold" dir="ltr">
                    {rh}
                  </div>
                </div>
              </div>
              <CopyRows
                c={c}
                rows={[
                  ["HEX", rh],
                  ["RGB", `rgb(${result.r} ${result.g} ${result.b})`],
                  ["OKLCH", fmtOklch(rgbToOklch(result))],
                  ["CSS", css],
                ]}
              />
              <p className="text-xs text-text-tertiary">{t.cssHint}</p>
            </>
          ) : (
            <p className="panel text-sm text-text-secondary">{t.allZero}</p>
          )}
        </div>
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-text-primary">{t.stepsTitle}</h2>
            <p className="text-xs text-text-tertiary">{t.stepsHint}</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <NumberField label={t.steps} value={steps} onChange={setSteps} min={2} max={24} className="w-28" />
            <CopyButton text={path.join("\n")} c={c} label={t.copyAll} />
            <CopyButton text={gradient} c={c} label={t.copyGradient} />
          </div>
        </div>
        <div className="flex overflow-hidden rounded-xl border border-border" role="list" aria-label={t.stepsTitle}>
          {path.map((h, i) => (
            <button
              key={i}
              type="button"
              role="listitem"
              title={h}
              aria-label={fmt(t.copyHex, { hex: h })}
              onClick={() => copyStep(i)}
              className="grid h-16 min-w-0 flex-1 place-items-center transition-[flex] hover:flex-[1.5] focus-visible:flex-[1.5] focus-visible:outline-none"
              style={{ background: h, color: readableOn(parseAny(h)!) }}
            >
              {copied === i ? <CheckIcon size={16} aria-hidden="true" /> : <span className="hidden font-mono text-[10px] sm:inline" dir="ltr">{h}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
