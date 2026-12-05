"use client";
import { useState } from "react";
import { Check, Segmented, TextTransform, type ToolProps } from "./kit";
import { reverseText, type ReverseMode } from "./_text-3/logic";

const SAMPLE = "Hello world, this is Nifkit.\nEmoji stay whole: 👍🏽 🇵🇰 café";

export default function ReverseText({ t, c }: ToolProps) {
  const [mode, setMode] = useState<ReverseMode>("chars");
  const [perLine, setPerLine] = useState(true);
  return (
    <TextTransform
      c={c}
      initial={SAMPLE}
      outName="reversed.txt"
      placeholder={t.placeholder}
      transform={(s) => reverseText(s, mode, perLine)}
      controls={
        <>
          <Segmented
            label={t.mode}
            showLabel
            value={mode}
            onChange={setMode}
            options={[
              { value: "chars", label: t.chars },
              { value: "words", label: t.words },
              { value: "eachWord", label: t.eachWord },
            ]}
          />
          <Check label={t.perLine} v={perLine} set={setPerLine} />
        </>
      }
    />
  );
}
