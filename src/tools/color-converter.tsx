"use client";
import { useEffect, useState } from "react";
import { ScanSearch, Shuffle } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { ErrorText, Panel, type ToolProps } from "./kit";
import { hex, randomColor, rgbToCmyk, rgbToHsl, rgbToHsv, setLightness, toOklch, type RGB } from "./_design/color";
import { fmtHwb, fmtLab, fmtLch, fmtOklab, parseAny as parseColor } from "./_tk-dev-design/color";
import { BigSwatch, CopyRows, QUICK_COLORS, SwatchRow } from "./_design/w2";

function formats(col: RGB): [string, string][] {
  const h = rgbToHsl(col);
  const v = rgbToHsv(col);
  const k = rgbToCmyk(col);
  const o = toOklch(col);
  const a = col.a < 1 ? ` / ${+col.a.toFixed(2)}` : "";
  return [
    ["HEX", hex(col)],
    ["RGB", `rgb(${col.r} ${col.g} ${col.b}${a})`],
    ["HSL", `hsl(${h.h} ${h.s}% ${h.l}%${a})`],
    ["OKLCH", `oklch(${(o.l * 100).toFixed(1)}% ${o.c.toFixed(3)} ${o.h.toFixed(1)}${a})`],
    ["HWB", fmtHwb(col)],
    ["LAB", fmtLab(col)],
    ["LCH", fmtLch(col)],
    ["OKLAB", fmtOklab(col)],
    ["HSV", `hsv(${v.h} ${v.s}% ${v.v}%)`],
    ["CMYK", `cmyk(${k.c}% ${k.m}% ${k.y}% ${k.k}%)`],
    ["CSS var", `--color: ${hex(col)};`],
  ];
}

export default function ColorConverter({ t, c }: ToolProps) {
  const [s, setS] = useState("#2563eb");
  const col = parseColor(s);
  const setAlpha = (a: number) => col && setS(hex({ ...col, a: a / 100 }));
  const pick = (v: string) => {
    const p = parseColor(v);
    setS(p && col && col.a < 1 ? hex({ ...p, a: col.a }) : v);
  };
  // Screen colour picker (Chromium only): EyeDropper is not in TypeScript's DOM types yet.
  const [canDrop, setCanDrop] = useState(false);
  useEffect(() => setCanDrop(typeof window !== "undefined" && "EyeDropper" in window), []);
  const drop = async () => {
    try {
      const Ed = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
      const r = await new Ed().open();
      pick(r.sRGBHex);
    } catch {
      /* cancelled */
    }
  };
  const steps = col ? [94, 82, 68, 54, 40, 26, 14].map((x) => hex({ ...setLightness(col, x), a: 1 })) : [];
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <Panel className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <BigSwatch value={s} onChange={pick} label={t.pick} className="aspect-[2/1] w-full lg:aspect-[4/3]">
          <span className="text-sm font-medium opacity-80">{t.tapToPick}</span>
        </BigSwatch>
        <div className="flex gap-2">
          <input className="field min-w-0 flex-1 font-mono" value={s} onChange={(e) => setS(e.target.value)} aria-label={t.paste} placeholder={t.paste} dir="ltr" spellCheck={false} />
          {canDrop && (
            <IconButton label={t.eyedropper} variant="secondary" onClick={drop}>
              <ScanSearch size={16} aria-hidden="true" />
            </IconButton>
          )}
          <IconButton label={t.random} variant="secondary" onClick={() => setS(hex(randomColor()))}>
            <Shuffle size={16} aria-hidden="true" />
          </IconButton>
        </div>
        <ErrorText msg={col ? "" : t.invalid} />
        <SwatchRow colors={QUICK_COLORS} value={col ? hex({ ...col, a: 1 }) : undefined} onPick={pick} label={t.quick} />
        {col && <Slider label={t.alpha} value={Math.round(col.a * 100)} onChange={setAlpha} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.alpha} />}
      </Panel>
      <div className="min-w-0 space-y-4">
        {col && <CopyRows rows={formats(col)} c={c} />}
        {col && (
          <div>
            <span className="label">{t.shades}</span>
            <div className="flex overflow-hidden rounded-xl border border-border">
              {steps.map((x) => (
                <button key={x} type="button" title={x} aria-label={x} onClick={() => pick(x)} className="h-10 flex-1 transition-[flex] hover:flex-[1.6] focus-visible:flex-[1.6] focus-visible:outline-none" style={{ background: x }} />
              ))}
            </div>
          </div>
        )}
        <p className="text-xs text-text-tertiary">{t.hint}</p>
      </div>
    </div>
  );
}
