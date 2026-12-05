"use client";
import { useState } from "react";
import { MoreOptions, Segmented, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { laptopFrame, withBackdrop } from "./_image-2/mockup";
import { useBackdrop } from "./_image-2/backdrop";
import { ColorField } from "./_image-2/ui";

export default function LaptopMockup({ t, c }: ToolProps) {
  const [color, setColor] = useState<"dark" | "silver">("silver");
  const [fit, setFit] = useState<"cover" | "contain">("cover");
  const [screenBg, setScreenBg] = useState("#000000");
  const [b, backdrop] = useBackdrop(t, { c1: "#e0e7ff", c2: "#f5d0fe", pad: 6 });
  return (
    <Studio
      t={t}
      c={c}
      suffix="laptop"
      sample="screen"
      deps={[color, fit, screenBg, b]}
      draw={(s) => withBackdrop(laptopFrame(s.cv, { color, fit, screenBg }), b)}
      below={<p className="text-xs text-text-tertiary">{t.laptopHint}</p>}
      controls={
        <>
          <div>
            <span className="label">{t.finish}</span>
            <Segmented label={t.finish} value={color} onChange={setColor} options={[{ value: "silver", label: t.silver }, { value: "dark", label: t.spaceGray }]} />
          </div>
          {backdrop}
          <MoreOptions c={c} className="w-full">
          <div>
            <span className="label">{t.fit}</span>
            <Segmented label={t.fit} value={fit} onChange={setFit} options={[{ value: "cover", label: t.fill }, { value: "contain", label: t.fitWhole }]} />
          </div>
          {fit === "contain" && <ColorField label={t.screenColor} value={screenBg} onChange={setScreenBg} />}
          </MoreOptions>
        </>
      }
    />
  );
}
