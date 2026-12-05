"use client";
import { useState } from "react";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { MockupShell } from "./_mockups/Shell";
import { Chips, Range, Swatches } from "./_mockups/ui";
import { ROOM_H, ROOM_W, room, type Floor, type FrameStyle, type Light, type RoomOpts } from "./_mockups/room";

const WALLS = [
  { value: "#f3f1ec", key: "warmWhite" },
  { value: "#d9dcd6", key: "sage" },
  { value: "#e9d8c4", key: "beige" },
  { value: "#c9d3de", key: "dustyBlue" },
  { value: "#3a3f47", key: "charcoal" },
];

export default function PosterMockup({ t, c }: ToolProps) {
  const [wall, setWall] = useState("#f3f1ec");
  const [floor, setFloor] = useState<Floor>("wood");
  const [frame, setFrame] = useState<FrameStyle>("black");
  const [mat, setMat] = useState(true);
  const [size, setSize] = useState(52);
  const [furniture, setFurniture] = useState(true);
  const [light, setLight] = useState<Light>("soft");
  const o: RoomOpts = { wall, floor, frame, mat, size, furniture, light };
  return (
    <MockupShell
      t={t}
      c={c}
      suffix="poster"
      slots={[{ label: t.artwork, sample: "artwork" }]}
      deps={[wall, floor, frame, mat, size, furniture, light]}
      base={() => [ROOM_W, ROOM_H]}
      render={(imgs, s) => room(imgs[0]!, o, s)}
      controls={
        <>
          <Chips
            label={t.frame}
            value={frame}
            onChange={setFrame}
            options={[
              { value: "black", label: t.black },
              { value: "white", label: t.white },
              { value: "oak", label: t.oak },
              { value: "gold", label: t.gold },
              { value: "none", label: t.noFrame },
            ]}
          />
          <Check label={t.mat} v={mat} set={setMat} disabled={frame === "none"} />
          <Range label={t.posterSize} value={size} onChange={setSize} min={25} max={75} unit="%" />
          <Swatches label={t.wallColor} value={wall} onChange={setWall} colors={WALLS.map((x) => ({ value: x.value, label: t[x.key] }))} />
          <MoreOptions c={c} className="w-full">
            <Chips label={t.floor} value={floor} onChange={setFloor} options={[{ value: "wood", label: t.wood }, { value: "concrete", label: t.concrete }, { value: "none", label: t.wallOnly }]} />
            <Check label={t.furniture} v={furniture} set={setFurniture} disabled={floor === "none"} />
            <Chips label={t.lighting} value={light} onChange={setLight} options={[{ value: "soft", label: t.lightSoft }, { value: "warm", label: t.lightWarm }, { value: "spot", label: t.lightSpot }]} />
          </MoreOptions>
        </>
      }
      below={<p className="text-xs text-text-tertiary">{t.posterHint}</p>}
    />
  );
}
