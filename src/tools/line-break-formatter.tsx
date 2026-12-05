"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Segmented, TextTransform, type ToolProps } from "./kit";
import { FILLERS, fillBlankLines, fillerChar, keepIndent, tidyLines } from "./_social/format";

type Mode = "keep" | "single" | "join";

export default function LineBreakFormatter({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("keep");
  const [filler, setFiller] = useState("braille");
  const [collapse, setCollapse] = useState(false);
  const [indent, setIndent] = useState(false);

  const transform = (s: string) => {
    if (mode === "join") return s.replace(/\r\n?/g, "\n").split(/\n+/).map((l) => l.trim()).filter(Boolean).join(" ");
    if (mode === "single") return tidyLines(s, true).replace(/\n{2,}/g, "\n");
    const ch = fillerChar(filler);
    let out = tidyLines(s, collapse);
    if (indent) out = keepIndent(out, ch);
    return fillBlankLines(out, ch);
  };

  return (
    <div className="space-y-3">
      <TextTransform
        c={c}
        transform={transform}
        outName="post.txt"
        initial={t.example}
        placeholder={t.placeholder}
        inputLabel={t.inputLabel}
        outputLabel={t.outputLabel}
        controls={
          <>
            <Segmented
              label={t.mode}
              value={mode}
              onChange={setMode}
              options={[
                { value: "keep", label: t.modeKeep },
                { value: "single", label: t.modeSingle },
                { value: "join", label: t.modeJoin },
              ]}
            />
            {mode === "keep" && (
              <>
                <Select label={t.filler} value={filler} onChange={setFiller} options={FILLERS.map((f) => ({ value: f.value, label: t[f.key] }))} containerClassName="w-full sm:w-64" />
                <Check label={t.collapse} v={collapse} set={setCollapse} />
                <Check label={t.indent} v={indent} set={setIndent} />
              </>
            )}
          </>
        }
      />
      <p className="text-xs text-text-tertiary">{t.howTo}</p>
    </div>
  );
}
