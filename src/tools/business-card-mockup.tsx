"use client";
import { useState } from "react";
import { MoreOptions, type ToolProps } from "./kit";
import { MockupShell } from "./_mockups/Shell";
import { Chips, Range, Swatches } from "./_mockups/ui";
import { ctx2d, newCanvas, roundRect, surface, type Img, type Surface } from "./_mockups/canvas";
import { placeFlat, placeQuad, sheet, tableQuad } from "./_mockups/scene";

type Scene = "flat" | "stacked" | "perspective";
type Size = "us" | "eu" | "jp" | "square";
const RATIO: Record<Size, number> = { us: 3.5 / 2, eu: 85 / 55, jp: 91 / 55, square: 1 };
const W = 1600,
  H = 1100;

const SURFACES: { kind: Surface; color: string; key: string }[] = [
  { kind: "wood", color: "#a0714a", key: "wood" },
  { kind: "marble", color: "#ececec", key: "marble" },
  { kind: "concrete", color: "#9ca3af", key: "concrete" },
  { kind: "linen", color: "#e7dccb", key: "linen" },
  { kind: "solid", color: "#1f2937", key: "solidColor" },
];

/** A card with a hint of stock thickness on its lower edge. */
function card(img: Img, w: number, h: number, r: number, thick: number) {
  const face = sheet(img, w, h, r);
  const c = newCanvas(face.width, face.height + Math.ceil(thick));
  const x = ctx2d(c);
  roundRect(x, 0, thick, face.width, face.height, r);
  x.fillStyle = "#d4d4d8";
  x.fill();
  x.drawImage(face, 0, 0);
  return c;
}

export default function BusinessCardMockup({ t, c }: ToolProps) {
  const [scene, setScene] = useState<Scene>("flat");
  const [size, setSize] = useState<Size>("us");
  const [rounded, setRounded] = useState(false);
  const [surf, setSurf] = useState(0);
  const [tint, setTint] = useState(SURFACES[0].color);
  const [angle, setAngle] = useState(8);
  const [cardScale, setCardScale] = useState(100);
  const sf = SURFACES[surf];

  const render = (imgs: (Img | null)[], s: number) => {
    const out = newCanvas(W * s, H * s);
    const x = ctx2d(out);
    surface(x, out.width, out.height, sf.kind, tint, s);
    const ratio = RATIO[size];
    const cw = (size === "square" ? 520 : 640) * (cardScale / 100) * s;
    const ch = cw / ratio;
    const r = rounded ? cw * 0.05 : cw * 0.006;
    const thick = 2.5 * s;
    const front = card(imgs[0]!, cw, ch, r, thick);
    const back = imgs[1] ? card(imgs[1], cw, ch, r, thick) : null;
    const sh = { blur: 26 * s, dy: 14 * s, alpha: 0.32 };
    const cx = out.width / 2,
      cy = out.height / 2;
    if (scene === "flat") {
      if (back) {
        placeFlat(x, back, cx - cw * 0.36, cy - ch * 0.12, -angle, sh);
        placeFlat(x, front, cx + cw * 0.36, cy + ch * 0.18, angle * 0.6, sh);
      } else placeFlat(x, front, cx, cy, angle * 0.5, sh);
    } else if (scene === "stacked") {
      const under = back ?? front;
      for (let i = 3; i >= 1; i--) placeFlat(x, under, cx - cw * 0.08 + i * 3 * s, cy + ch * 0.1 + i * 2.5 * s, -angle - i * 2.2, { ...sh, blur: 12 * s, dy: 5 * s, alpha: 0.18 });
      if (back) placeFlat(x, back, cx - cw * 0.12, cy + ch * 0.06, -angle, sh);
      placeFlat(x, front, cx + cw * 0.12, cy - ch * 0.12, angle * 0.4, sh);
    } else {
      const pitch = 0.92,
        dist = 2600 * s;
      if (back) placeQuad(x, back, tableQuad(cw, ch, cx - cw * 0.5, cy + ch * 0.05, -angle - 6, pitch, dist), { blur: 30 * s, dy: 18 * s, alpha: 0.3 });
      placeQuad(x, front, tableQuad(cw, ch, back ? cx + cw * 0.42 : cx, cy + (back ? ch * 0.18 : 0), angle, pitch, dist), { blur: 30 * s, dy: 18 * s, alpha: 0.3 });
    }
    return out;
  };

  return (
    <MockupShell
      t={t}
      c={c}
      suffix="business-card"
      slots={[
        { label: t.cardFront, sample: "card" },
        { label: t.cardBack, sample: "cardBack", optional: true },
      ]}
      deps={[scene, size, rounded, surf, tint, angle, cardScale]}
      base={() => [W, H]}
      render={render}
      controls={
        <>
          <Chips label={t.scene} value={scene} onChange={setScene} options={[{ value: "flat", label: t.flatLay }, { value: "stacked", label: t.stacked }, { value: "perspective", label: t.perspective }]} />
          <Swatches
            label={t.surface}
            value={String(surf)}
            custom={false}
            onChange={(v) => {
              setSurf(+v);
              setTint(SURFACES[+v].color);
            }}
            colors={SURFACES.map((x, i) => ({ value: String(i), label: t[x.key], css: x.color }))}
          />
          <Swatches label={t.surfaceTint} value={tint} onChange={setTint} colors={[{ value: sf.color, label: t[sf.key] }]} />
          <Chips label={t.cardSize} value={size} onChange={setSize} options={[{ value: "us", label: t.sizeUs }, { value: "eu", label: t.sizeEu }, { value: "jp", label: t.sizeJp }, { value: "square", label: t.sizeSquare }]} />
          <Chips label={t.corners} value={rounded ? "r" : "s"} onChange={(v) => setRounded(v === "r")} options={[{ value: "s", label: t.square }, { value: "r", label: t.rounded }]} />
          <MoreOptions c={c} className="w-full">
            <Range label={t.rotation} value={angle} onChange={setAngle} min={0} max={25} unit="°" />
            <Range label={t.cardScale} value={cardScale} onChange={setCardScale} min={60} max={130} unit="%" />
          </MoreOptions>
        </>
      }
      below={<p className="text-xs text-text-tertiary">{t.cardHint}</p>}
    />
  );
}
