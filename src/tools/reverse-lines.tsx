"use client";
import { useState } from "react";
import { Check, Field, Segmented, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { splitLines } from "./_text/text";

type Mode = "lines" | "words" | "chars" | "wordsEach";

export default function ReverseLines({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("lines");
  const [blank, setBlank] = useState(false);
  const [keepFirst, setKeepFirst] = useState(false);
  const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  const chars = (s: string) => (seg ? [...seg.segment(s)].map((x) => x.segment) : [...s]);
  return (
    <Transform
      c={c}
      t={t}
      example={"first line\nsecond line\nthird line\nfourth line"}
      outName="reversed.txt"
      controls={
        <>
          <Field label={t.reverse}>
            <Segmented
              label={t.reverse}
              value={mode}
              onChange={setMode}
              options={[
                { value: "lines", label: t.lineOrder },
                { value: "wordsEach", label: t.wordsInLine },
                { value: "words", label: t.allWords },
                { value: "chars", label: t.characters },
              ]}
            />
          </Field>
          {mode === "lines" && <Check label={t.keepHeader} v={keepFirst} set={setKeepFirst} />}
          <Check label={t.removeBlank} v={blank} set={setBlank} />
        </>
      }
      transform={(s) => {
        let lines = splitLines(s);
        if (blank) lines = lines.filter((l) => l.trim());
        if (mode === "lines") {
          if (keepFirst && lines.length > 1) return [lines[0], ...lines.slice(1).reverse()].join("\n");
          return lines.reverse().join("\n");
        }
        if (mode === "wordsEach") return lines.map((l) => l.split(/(\s+)/).reverse().join("")).join("\n");
        if (mode === "chars") return lines.map((l) => chars(l).reverse().join("")).join("\n");
        return lines.join("\n").split(/(\s+)/).reverse().join("");
      }}
    />
  );
}
