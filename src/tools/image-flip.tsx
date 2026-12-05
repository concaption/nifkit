"use client";
import { useState } from "react";
import { type ToolProps } from "./kit";
import { Chips } from "./_image-2/ui";
import Studio from "./_image-2/Studio";
import { ctx2d, newCanvas } from "./_image-2/canvas";

type Mode = "h" | "v" | "both";

export default function ImageFlip({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("h");
  return (
    <Studio
      t={t}
      c={c}
      suffix="flipped"
      defaultFormat="keep"
      deps={[mode]}
      draw={(s) => {
        const out = newCanvas(s.w, s.h);
        const x = ctx2d(out);
        x.translate(mode !== "v" ? s.w : 0, mode !== "h" ? s.h : 0);
        x.scale(mode !== "v" ? -1 : 1, mode !== "h" ? -1 : 1);
        x.drawImage(s.cv, 0, 0);
        return out;
      }}
      controls={
        <Chips
            label={t.direction}
            value={mode}
            onChange={setMode}
            options={[
              { value: "h", label: t.horizontal },
              { value: "v", label: t.vertical },
              { value: "both", label: t.both },
            ]}
          />
      }
    />
  );
}
