"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { hueShift } from "./_image-2/filters";
import { Grow } from "./_image-2/ui";

export default function HueShift({ t, c }: ToolProps) {
  const [hue, setHue] = useState(90);
  const [sat, setSat] = useState(0);
  const [light, setLight] = useState(0);
  const [colorize, setColorize] = useState(false);
  return (
    <Studio
      t={t}
      c={c}
      suffix="hue"
      defaultFormat="keep"
      deps={[hue, sat, light, colorize]}
      draw={(s) => hueShift(s.cv, { hue, sat, light, colorize })}
      controls={
        <>
          <Grow w="min-w-56">
            <Slider label={colorize ? t.tint : t.hue} value={hue} onChange={setHue} min={colorize ? 0 : -180} max={colorize ? 359 : 180} showValue formatValue={(v) => `${v}°`} thumbLabel={t.hue} />
          </Grow>
          <Button variant="ghost" size="sm" onClick={() => (setHue(0), setSat(0), setLight(0), setColorize(false))}>
            {t.reset}
          </Button>
          <MoreOptions c={c} className="w-full">
          <Grow>
            <Slider label={t.saturation} value={sat} onChange={setSat} min={-100} max={100} showValue formatValue={(v) => `${v > 0 ? "+" : ""}${v}%`} thumbLabel={t.saturation} />
          </Grow>
          <Grow>
            <Slider label={t.lightness} value={light} onChange={setLight} min={-100} max={100} showValue formatValue={(v) => `${v > 0 ? "+" : ""}${v}%`} thumbLabel={t.lightness} />
          </Grow>
          <Check label={t.colorize} v={colorize} set={(v) => (setColorize(v), setHue(v ? 200 : 90))} />
          </MoreOptions>
        </>
      }
    />
  );
}
