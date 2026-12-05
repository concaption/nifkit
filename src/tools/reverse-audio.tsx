"use client";
import { useState } from "react";
import { Segmented, type ToolProps } from "./kit";
import { AudioTool, useAudioFile } from "./_media/ui";
import { clone, concat, reverse, seconds, slice } from "./_media/audio";

type Mode = "all" | "selection" | "palindrome";

export default function ReverseAudio({ t, c }: ToolProps) {
  const a = useAudioFile(({ pcm }) => setSel([0, seconds(pcm)]));
  const [mode, setMode] = useState<Mode>("all");
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  return (
    <AudioTool
      t={t}
      c={c}
      a={a}
      live
      suffix="-reversed"
      deps={[mode, sel]}
      selection={mode === "selection" ? sel : null}
      onSelect={mode === "selection" ? setSel : undefined}
      process={(p) => {
        if (mode === "palindrome") return concat([p, reverse(p)]);
        if (mode === "all") return reverse(p);
        const [x, y] = sel;
        if (y - x < 0.01) return clone(p);
        return concat([slice(p, 0, x), reverse(slice(p, x, y)), slice(p, y, seconds(p))]);
      }}
      controls={
        <div className="space-y-2">
          <span className="label">{t.mode}</span>
          <Segmented
            label={t.mode}
            value={mode}
            onChange={setMode}
            options={[
              { value: "all", label: t.modeAll },
              { value: "selection", label: t.modeSelection },
              { value: "palindrome", label: t.modePalindrome },
            ]}
          />
          {mode === "selection" && <p className="text-xs text-text-tertiary">{t.selectHint}</p>}
        </div>
      }
    />
  );
}
