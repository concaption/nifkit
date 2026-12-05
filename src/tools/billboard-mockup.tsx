"use client";
import { useState } from "react";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { MockupShell } from "./_mockups/Shell";
import { Chips, Range } from "./_mockups/ui";
import { BB_H, BB_W, billboard, type BbFormat, type BbOpts, type BbView, type Sky } from "./_mockups/billboard";

export default function BillboardMockup({ t, c }: ToolProps) {
  const [sky, setSky] = useState<Sky>("day");
  const [format, setFormat] = useState<BbFormat>("bulletin");
  const [view, setView] = useState<BbView>("left");
  const [lights, setLights] = useState(true);
  const [city, setCity] = useState(true);
  const [scale, setScale] = useState(100);
  const o: BbOpts = { sky, format, view, lights, city, scale };
  return (
    <MockupShell
      t={t}
      c={c}
      suffix="billboard"
      slots={[{ label: t.artwork, sample: "banner" }]}
      deps={[sky, format, view, lights, city, scale]}
      base={() => [BB_W, BB_H]}
      render={(imgs, s) => billboard(imgs[0]!, o, s)}
      controls={
        <>
          <Chips
            label={t.format}
            value={format}
            onChange={setFormat}
            options={[
              { value: "bulletin", label: t.fmtBulletin },
              { value: "poster", label: t.fmtPoster },
              { value: "wide", label: t.fmtWide },
              { value: "portrait", label: t.fmtPortrait },
            ]}
          />
          <Chips label={t.sky} value={sky} onChange={setSky} options={[{ value: "day", label: t.skyDay }, { value: "sunset", label: t.skySunset }, { value: "night", label: t.skyNight }]} />
          <Chips label={t.view} value={view} onChange={setView} options={[{ value: "front", label: t.viewFront }, { value: "left", label: t.viewLeft }, { value: "right", label: t.viewRight }]} />
          <MoreOptions c={c} className="w-full">
            <Range label={t.boardSize} value={scale} onChange={setScale} min={70} max={125} unit="%" />
            <Check label={t.lights} v={lights} set={setLights} />
            <Check label={t.skyline} v={city} set={setCity} />
          </MoreOptions>
        </>
      }
      below={<p className="text-xs text-text-tertiary">{t.billboardHint}</p>}
    />
  );
}
