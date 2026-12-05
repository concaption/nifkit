"use client";
import { useState } from "react";
import { Check, MoreOptions, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { phoneFrame, withBackdrop } from "./_image-2/mockup";
import { useBackdrop } from "./_image-2/backdrop";
import { Chips, Swatches } from "./_image-2/ui";

const COLORS = [
  { value: "#1c1c1e", key: "black" },
  { value: "#e3e4e5", key: "silver" },
  { value: "#f4e8ce", key: "gold" },
  { value: "#3b4a5e", key: "blueColor" },
];

export default function PhoneMockup({ t, c }: ToolProps) {
  const [color, setColor] = useState("#1c1c1e");
  const [cutout, setCutout] = useState<"island" | "notch" | "none">("island");
  const [buttons, setButtons] = useState(true);
  const [b, backdrop] = useBackdrop(t, { c1: "#fde68a", c2: "#fca5a5", pad: 10 });
  return (
    <Studio
      t={t}
      c={c}
      suffix="phone"
      sample="mobile"
      deps={[color, cutout, buttons, b]}
      draw={(s) => withBackdrop(phoneFrame(s.cv, { color, cutout, buttons }), b)}
      below={<p className="text-xs text-text-tertiary">{t.phoneHint}</p>}
      controls={
        <>
          <Swatches label={t.frameColor} value={color} onChange={setColor} colors={COLORS.map((o) => ({ value: o.value, label: t[o.key] }))} />
          {backdrop}
          <MoreOptions c={c} className="w-full">
          <Chips
            label={t.cutout}
            value={cutout}
            onChange={setCutout}
            options={[
              { value: "island", label: t.island },
              { value: "notch", label: t.notch },
              { value: "none", label: t.noCutout },
            ]}
          />
          <Check label={t.sideButtons} v={buttons} set={setButtons} />
          </MoreOptions>
        </>
      }
    />
  );
}
