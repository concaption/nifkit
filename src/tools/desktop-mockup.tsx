"use client";
import { useState } from "react";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { MockupShell } from "./_mockups/Shell";
import { Chips, Swatches, useStage } from "./_mockups/ui";
import { geom, present, type Tilt } from "./_mockups/stage";
import { ctx2d, newCanvas, warp, type Img, type Pt } from "./_mockups/canvas";
import { desktop, desktopSize, type DesktopOpts, type Fit } from "./_mockups/devices";

const IMAC = [
  { value: "#b9c6d8", key: "blueColor" },
  { value: "#b7d3c2", key: "green" },
  { value: "#e8b7bf", key: "pink" },
  { value: "#c9c3e6", key: "purple" },
  { value: "#f0d9a8", key: "yellow" },
  { value: "#d9dadc", key: "silver" },
];
const MONITOR = [
  { value: "#18181b", key: "black" },
  { value: "#f4f4f5", key: "white" },
  { value: "#52525b", key: "spaceGray" },
];

type Layout = "single" | "flat" | "angled";

/** Lays one or two rendered displays side by side (flat or angled inwards like a real dual setup). */
function pair(a: HTMLCanvasElement, b: HTMLCanvasElement | null, layout: Layout) {
  if (!b || layout === "single") return a;
  const gap = a.width * 0.04;
  if (layout === "flat") {
    const out = newCanvas(a.width * 2 + gap, a.height);
    const x = ctx2d(out);
    x.drawImage(a, 0, 0);
    x.drawImage(b, a.width + gap, 0);
    return out;
  }
  // Angled: each screen turned ~18 degrees towards the viewer, outer edges recede.
  const w = a.width,
    h = a.height;
  const sq = w * 0.9; // projected width
  const shrink = h * 0.07;
  const out = newCanvas(Math.ceil(sq * 2 + gap * 0.5), h);
  const x = ctx2d(out);
  const left: Pt[] = [
    [0, shrink],
    [sq, 0],
    [sq, h],
    [0, h - shrink],
  ];
  const right: Pt[] = [
    [sq + gap * 0.5, 0],
    [sq * 2 + gap * 0.5, shrink],
    [sq * 2 + gap * 0.5, h - shrink],
    [sq + gap * 0.5, h],
  ];
  warp(x, a, left, 22);
  warp(x, b, right, 22);
  return out;
}

export default function DesktopMockup({ t, c }: ToolProps) {
  const [style, setStyle] = useState<DesktopOpts["style"]>("imac");
  const [color, setColor] = useState("#b9c6d8");
  const [fit, setFit] = useState<Fit>("cover");
  const [shine, setShine] = useState(true);
  const [layout, setLayout] = useState<Layout>("angled");
  const [tilt, setTilt] = useState<Tilt>("none");
  const [st, stage] = useStage(t, { c1: "#eef1f5", c2: "#eef1f5", mode: "solid" });
  const swatches = style === "imac" ? IMAC : MONITOR;
  const o: DesktopOpts = { style, color, fit, screenBg: "#000000", glare: shine };
  const dims = (imgs: (Img | null)[]): [number, number] => {
    const [w, h] = desktopSize(o);
    if (!imgs[1] || layout === "single") return [w, h];
    if (layout === "flat") return [w * 2 + w * 0.04, h];
    return [w * 0.9 * 2 + w * 0.02, h];
  };
  return (
    <MockupShell
      t={t}
      c={c}
      suffix="desktop"
      slots={[
        { label: t.screenshot, sample: "desktop" },
        { label: t.secondScreen, sample: "desktop", optional: true },
      ]}
      deps={[style, color, fit, shine, layout, tilt, st]}
      base={(imgs) => {
        const [w, h] = dims(imgs);
        const g = geom(w, h, st, imgs[1] && layout !== "single" ? "none" : tilt);
        return [g.W, g.H];
      }}
      render={(imgs, s) => {
        const a = desktop(imgs[0]!, o, s);
        const b = imgs[1] ? desktop(imgs[1], o, s) : null;
        return present(pair(a, b, layout), st, b && layout !== "single" ? "none" : tilt);
      }}
      controls={
        <>
          <Chips
            label={t.style}
            value={style}
            onChange={(v) => {
              setStyle(v);
              setColor(v === "imac" ? IMAC[0].value : MONITOR[0].value);
            }}
            options={[
              { value: "imac", label: t.allInOne },
              { value: "monitor", label: t.monitor },
            ]}
          />
          <Swatches label={t.frameColor} value={color} onChange={setColor} colors={swatches.map((x) => ({ value: x.value, label: t[x.key] }))} />
          <Chips label={t.dualLayout} value={layout} onChange={setLayout} options={[{ value: "single", label: t.single }, { value: "flat", label: t.sideBySide }, { value: "angled", label: t.angled }]} />
          <Chips label={t.tilt} value={tilt} onChange={setTilt} options={[{ value: "none", label: t.tiltNone }, { value: "left", label: t.tiltLeft }, { value: "right", label: t.tiltRight }]} />
          {stage}
          <MoreOptions c={c} className="w-full">
            <Chips label={t.fit} value={fit} onChange={setFit} options={[{ value: "cover", label: t.fitCover }, { value: "contain", label: t.fitContain }]} />
            <Check label={t.glare} v={shine} set={setShine} />
          </MoreOptions>
        </>
      }
      below={<p className="text-xs text-text-tertiary">{t.dualHint}</p>}
    />
  );
}
