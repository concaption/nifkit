"use client";
import { useState } from "react";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { MockupShell } from "./_mockups/Shell";
import { Chips, Range, Swatches, useStage } from "./_mockups/ui";
import { geom, present } from "./_mockups/stage";
import { SHIRT_H, SHIRT_W, tshirt, type Placement, type ShirtOpts } from "./_mockups/tshirt";

const COLORS = [
  { value: "#fafafa", key: "white" },
  { value: "#1a1a1a", key: "black" },
  { value: "#9ca3af", key: "heather" },
  { value: "#1e2a4a", key: "navy" },
  { value: "#b91c1c", key: "red" },
  { value: "#2f4f3a", key: "green" },
  { value: "#d8c7a8", key: "sand" },
];

export default function TshirtMockup({ t, c }: ToolProps) {
  const [color, setColor] = useState("#fafafa");
  const [placement, setPlacement] = useState<Placement>("center");
  const [size, setSize] = useState(100);
  const [offsetY, setOffsetY] = useState(0);
  const [folds, setFolds] = useState(true);
  const [st, stage] = useStage(t, { mode: "solid", c1: "#eef1f5", c2: "#eef1f5", pad: 8 });
  const o: ShirtOpts = { color, placement, size, offsetY, folds };
  return (
    <MockupShell
      t={t}
      c={c}
      suffix="tshirt"
      slots={[{ label: t.design, sample: "logo" }]}
      deps={[color, placement, size, offsetY, folds, st]}
      base={() => {
        const g = geom(SHIRT_W, SHIRT_H, st, "none");
        return [g.W, g.H];
      }}
      render={(imgs, s) => present(tshirt(imgs[0]!, o, s), st, "none")}
      controls={
        <>
          <Swatches label={t.shirtColor} value={color} onChange={setColor} colors={COLORS.map((x) => ({ value: x.value, label: t[x.key] }))} />
          <Chips
            label={t.placement}
            value={placement}
            onChange={(v) => {
              setPlacement(v);
              setOffsetY(0);
            }}
            options={[
              { value: "center", label: t.placeCenter },
              { value: "chest", label: t.placeChest },
              { value: "full", label: t.placeFull },
            ]}
          />
          <Range label={t.printSize} value={size} onChange={setSize} min={30} max={140} unit="%" />
          <Range label={t.offsetY} value={offsetY} onChange={setOffsetY} min={-80} max={300} />
          {stage}
          <MoreOptions c={c} className="w-full">
            <Check label={t.folds} v={folds} set={setFolds} />
          </MoreOptions>
        </>
      }
      below={<p className="text-xs text-text-tertiary">{t.shirtHint}</p>}
    />
  );
}
