"use client";
import { useMemo, useState } from "react";
import { Check as CheckIcon, Shuffle } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { ColorField, MoreOptions, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { contrast, randomColor, type RGB } from "./_design/color";
import { CodeTabs } from "./_design/w2";
import { STEPS, closestFamily, fmtOklch, nearestStep, parseAny, tailwindScale, type Shade, type Step } from "./_tk-dev-design/color";

const WHITE: RGB = { r: 255, g: 255, b: 255, a: 1 };
const BLACK: RGB = { r: 0, g: 0, b: 0, a: 1 };
const hexOf = (c: RGB) => "#" + [c.r, c.g, c.b].map((x) => x.toString(16).padStart(2, "0")).join("");

function slugify(s: string) {
  return (
    s
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "brand"
  );
}

function code(shades: Shade[], name: string) {
  const v4 = `@theme {\n${shades.map((s) => `  --color-${name}-${s.step}: ${fmtOklch(s.oklch)};`).join("\n")}\n}`;
  const v4hex = `@theme {\n${shades.map((s) => `  --color-${name}-${s.step}: ${s.hex};`).join("\n")}\n}`;
  const v3 = `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n        "${name}": {\n${shades.map((s) => `          ${s.step}: "${s.hex}",`).join("\n")}\n        },\n      },\n    },\n  },\n};`;
  const css = `:root {\n${shades.map((s) => `  --${name}-${s.step}: ${s.hex};`).join("\n")}\n}`;
  const json = JSON.stringify({ [name]: Object.fromEntries(shades.map((s) => [s.step, s.hex])) }, null, 2);
  return { v4, v4hex, v3, css, json };
}

export default function TailwindShadeGenerator({ t, c }: ToolProps) {
  const [color, setColor] = useState("#2563eb");
  const [name, setName] = useState("brand");
  const [pin, setPin] = useState<string>("auto");
  const [shift, setShift] = useState(0);
  const [chroma, setChroma] = useState(100);
  const [copied, setCopied] = useState<number | null>(null);

  useUrlState({
    c: { value: color.replace(/^#/, ""), default: "2563eb", set: (v: string) => parseAny("#" + v) && setColor("#" + v.toLowerCase()), maxLen: 8 },
    name: { value: name, default: "brand", set: setName, maxLen: 40 },
    pin: { value: pin, default: "auto", set: (v: string) => (v === "auto" || STEPS.includes(+v as Step)) && setPin(v) },
    shift: { value: shift, default: 0, set: (v: number) => setShift(Math.max(-30, Math.min(30, v))) },
    chroma: { value: chroma, default: 100, set: (v: number) => setChroma(Math.max(40, Math.min(160, v))) },
  });

  const base = parseAny(color);
  const slug = slugify(name);
  const shades = useMemo(() => (base ? tailwindScale(base, { pin: pin === "auto" ? "auto" : (+pin as Step), hueShift: shift, chroma: chroma / 100 }) : []), [base?.r, base?.g, base?.b, pin, shift, chroma]); // eslint-disable-line react-hooks/exhaustive-deps
  const out = useMemo(() => code(shades, slug), [shades, slug]);
  const family = base ? closestFamily(base) : "";
  const at = base ? (pin === "auto" ? nearestStep(base) : +pin) : 500;
  const s = (step: number) => shades.find((x) => x.step === step)?.hex ?? "#000";

  const copy = async (sh: Shade) => {
    await copyText(sh.hex);
    setCopied(sh.step);
    setTimeout(() => setCopied((x) => (x === sh.step ? null : x)), 1200);
  };

  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <div className="flex items-end gap-2">
          <ColorField label={t.color} value={hexOf(base ?? BLACK)} onChange={setColor} acceptCss parse={(x) => (parseAny(x) ? hexOf(parseAny(x)!) : null)} eyedropperLabel={t.eyedropper} className="flex-1" />
          <IconButton label={t.random} variant="secondary" onClick={() => setColor(hexOf(randomColor()))}>
            <Shuffle size={16} aria-hidden="true" />
          </IconButton>
        </div>
        <Input label={t.name} value={name} onChange={(e) => setName(e.target.value)} dir="ltr" spellCheck={false} placeholder="brand" />
        <Select
          label={t.pin}
          value={pin}
          onChange={setPin}
          containerClassName="sm:w-40"
          options={[{ value: "auto", label: fmt(t.pinAuto, { n: base ? nearestStep(base) : 500 }) }, ...STEPS.map((x) => ({ value: String(x), label: String(x) }))]}
        />
        <div className="sm:col-span-3">
          <MoreOptions c={c}>
            <div className="grid gap-4 pt-2 sm:grid-cols-2">
              <Slider label={t.hueShift} value={shift} onChange={setShift} min={-30} max={30} step={1} showValue formatValue={(v) => `${v > 0 ? "+" : ""}${v}°`} thumbLabel={t.hueShift} />
              <Slider label={t.chroma} value={chroma} onChange={setChroma} min={40} max={160} step={5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.chroma} />
            </div>
            <p className="mt-2 text-xs text-text-tertiary">{t.moreHint}</p>
          </MoreOptions>
        </div>
      </div>

      {!base ? (
        <p className="text-sm text-semantic-error">{t.invalid}</p>
      ) : (
        <>
          <p className="text-sm text-text-secondary" aria-live="polite">
            {fmt(t.summary, { step: at, family })}
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-11 sm:gap-1" role="list" aria-label={t.scale}>
            {shades.map((sh) => {
              const cw = contrast(sh.rgb, WHITE);
              const cb = contrast(sh.rgb, BLACK);
              const ink = cw >= cb ? "#ffffff" : "#000000";
              return (
                <div key={sh.step} role="listitem" className="min-w-0">
                  <button
                    type="button"
                    onClick={() => copy(sh)}
                    title={`${slug}-${sh.step} ${sh.hex}`}
                    aria-label={fmt(t.copyStep, { step: sh.step, hex: sh.hex })}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg border border-black/10 px-3 py-2.5 text-start transition-transform focus-visible:shadow-focus focus-visible:outline-none sm:h-28 sm:flex-col sm:items-start sm:justify-end sm:px-2 hover:sm:-translate-y-0.5",
                      sh.pinned && "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-page",
                    )}
                    style={{ background: sh.hex, color: ink }}
                  >
                    <span className="text-sm font-semibold">{sh.step}</span>
                    <span className="font-mono text-[11px] opacity-90" dir="ltr">
                      {copied === sh.step ? <CheckIcon size={14} aria-hidden="true" /> : sh.hex}
                    </span>
                  </button>
                  <div className="mt-1 flex justify-between gap-1 px-0.5 text-[11px] tabular-nums text-text-tertiary" dir="ltr">
                    <span title={t.onWhite} className={cw >= 4.5 ? "text-text-primary" : undefined}>
                      W {cw.toFixed(1)}
                    </span>
                    <span title={t.onBlack} className={cb >= 4.5 ? "text-text-primary" : undefined}>
                      B {cb.toFixed(1)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-text-tertiary">
            {t.contrastHint}
            {shades.some((x) => x.clipped) ? ` ${t.clipped}` : ""}
          </p>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <div className="panel space-y-3" aria-label={t.preview}>
              <span className="label">{t.preview}</span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg px-4 py-2 text-sm font-medium text-white" style={{ background: s(600) }}>
                  {t.sampleButton}
                </span>
                <span className="rounded-lg border px-4 py-2 text-sm font-medium" style={{ borderColor: s(300), color: s(700) }}>
                  {t.sampleSecondary}
                </span>
                <span className="rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ background: s(100), color: s(800) }}>
                  {t.sampleBadge}
                </span>
              </div>
              <div className="rounded-lg border p-3 text-sm" style={{ background: s(50), borderColor: s(200), color: s(900) }}>
                <strong>{t.sampleAlertTitle}</strong> {t.sampleAlert}
              </div>
              <div className="rounded-lg p-3 text-sm" style={{ background: s(950), color: s(100) }}>
                {t.sampleDark} <span style={{ color: s(400) }}>{t.sampleLink}</span>
              </div>
            </div>
            <CodeTabs
              c={c}
              tabs={[
                { id: "v4", label: "v4 @theme", code: out.v4, filename: `${slug}.css` },
                { id: "v4hex", label: "v4 HEX", code: out.v4hex, filename: `${slug}.css` },
                { id: "v3", label: "v3 config", code: out.v3, filename: "tailwind.config.js" },
                { id: "css", label: "CSS", code: out.css, filename: `${slug}.css` },
                { id: "json", label: "JSON", code: out.json, filename: `${slug}.json` },
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}
