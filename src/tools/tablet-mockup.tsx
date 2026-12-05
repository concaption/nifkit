"use client";
import { useState } from "react";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { MockupShell } from "./_mockups/Shell";
import { Chips, Swatches, useStage } from "./_mockups/ui";
import { geom, present, type Tilt } from "./_mockups/stage";
import { tablet, tabletSize, type Fit, type TabletOpts } from "./_mockups/devices";

const COLORS = [
  { value: "#2b2b2e", key: "spaceGray" },
  { value: "#d9dadc", key: "silver" },
  { value: "#e9d9c4", key: "starlight" },
  { value: "#8fa7c4", key: "blueColor" },
  { value: "#c9b4d9", key: "purple" },
];

export default function TabletMockup({ t, c }: ToolProps) {
  const [model, setModel] = useState<TabletOpts["model"]>("ipad");
  const [landscape, setLandscape] = useState(false);
  const [color, setColor] = useState("#2b2b2e");
  const [fit, setFit] = useState<Fit>("cover");
  const [shine, setShine] = useState(true);
  const [tilt, setTilt] = useState<Tilt>("none");
  const [st, stage] = useStage(t, { c1: "#a5b4fc", c2: "#5eead4" });
  const o: TabletOpts = { model, landscape, color, fit, screenBg: "#000000", glare: shine };
  return (
    <MockupShell
      t={t}
      c={c}
      suffix="tablet"
      slots={[{ label: t.screenshot, sample: "tablet" }]}
      deps={[model, landscape, color, fit, shine, tilt, st]}
      base={() => {
        const [w, h] = tabletSize(o);
        const g = geom(w, h, st, tilt);
        return [g.W, g.H];
      }}
      render={(imgs, s) => present(tablet(imgs[0]!, o, s), st, tilt)}
      controls={
        <>
          <Chips label={t.model} value={model} onChange={setModel} options={[{ value: "ipad", label: t.ipad }, { value: "android", label: t.android }]} />
          <Chips label={t.orientation} value={landscape ? "l" : "p"} onChange={(v) => setLandscape(v === "l")} options={[{ value: "p", label: t.portrait }, { value: "l", label: t.landscape }]} />
          <Swatches label={t.frameColor} value={color} onChange={setColor} colors={COLORS.map((x) => ({ value: x.value, label: t[x.key] }))} />
          <Chips label={t.tilt} value={tilt} onChange={setTilt} options={[{ value: "none", label: t.tiltNone }, { value: "left", label: t.tiltLeft }, { value: "right", label: t.tiltRight }]} />
          {stage}
          <MoreOptions c={c} className="w-full">
            <Chips label={t.fit} value={fit} onChange={setFit} options={[{ value: "cover", label: t.fitCover }, { value: "contain", label: t.fitContain }]} />
            <Check label={t.glare} v={shine} set={setShine} />
          </MoreOptions>
        </>
      }
    />
  );
}
