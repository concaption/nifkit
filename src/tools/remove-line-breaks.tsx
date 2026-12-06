"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, MoreOptions, Presets, Segmented, TextTransform, fmt, usePresets, useUrlState, type ToolProps } from "./kit";
import { removeLineBreaks, type BreakMode } from "./_tk-dev/text";

type Join = "space" | "none" | "custom";

const SAMPLE = `Copying text out of a PDF often leaves a line break at the end of
every line, and long words get split with a hyphen across two lines, like docu-
ment or inter-
national.

This tool joins the lines of each paragraph back together, keeps the blank
line between paragraphs and fixes the split words.

- List items stay on their own lines
- when the list option is on`;

export default function RemoveLineBreaks({ t, c }: ToolProps) {
  const [mode, setMode] = useState<BreakMode>("paragraphs");
  const [hyphens, setHyphens] = useState(true);
  const [spaces, setSpaces] = useState(true);
  const [keepLists, setKeepLists] = useState(true);
  const [joinWith, setJoinWith] = useState<Join>("space");
  const [custom, setCustom] = useState(", ");

  useUrlState({
    mode: { value: mode, set: (v) => {
        if (v === "all") setMode("all");
      }, default: "paragraphs" },
    join: {
      value: joinWith,
      set: (v) => {
        if (v === "none" || v === "custom") setJoinWith(v);
      },
      default: "space",
    },
  });

  const presets = usePresets<{ mode: BreakMode; hyphens: boolean; spaces: boolean; keepLists: boolean; joinWith: Join; custom: string }>(
    [
      { id: "pdf", label: t.presetPdf, hint: t.presetPdfHint, values: { mode: "paragraphs", hyphens: true, spaces: true, keepLists: true, joinWith: "space" } },
      { id: "one-line", label: t.presetOneLine, hint: t.presetOneLineHint, values: { mode: "all", hyphens: true, spaces: true, keepLists: false, joinWith: "space" } },
      { id: "comma-list", label: t.presetComma, hint: t.presetCommaHint, values: { mode: "all", hyphens: false, spaces: true, keepLists: false, joinWith: "custom", custom: ", " } },
    ],
    {
      mode: [mode, setMode],
      hyphens: [hyphens, setHyphens],
      spaces: [spaces, setSpaces],
      keepLists: [keepLists, setKeepLists],
      joinWith: [joinWith, setJoinWith],
      custom: [custom, setCustom],
    },
  );

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <TextTransform
        c={c}
        mono={false}
        example={SAMPLE}
        openLabel={c.openFile}
        accept=".txt,.md,.csv,text/*"
        outName="joined.txt"
        controls={
          <>
            <Segmented
              label={t.mode}
              showLabel
              value={mode}
              onChange={setMode}
              options={[
                { value: "paragraphs", label: t.keepParagraphs },
                { value: "all", label: t.removeAll },
              ]}
            />
            <Check label={t.hyphens} v={hyphens} set={setHyphens} />
            <Check label={t.spaces} v={spaces} set={setSpaces} />
            <MoreOptions c={c} className="basis-full">
              <Check label={t.keepLists} v={keepLists} set={setKeepLists} />
              <Segmented
                label={t.joinWith}
                showLabel
                value={joinWith}
                onChange={setJoinWith}
                options={[
                  { value: "space", label: t.joinSpace },
                  { value: "none", label: t.joinNone },
                  { value: "custom", label: t.joinCustom },
                ]}
              />
              {joinWith === "custom" && <Input label={t.customLabel} value={custom} onChange={(e) => setCustom(e.target.value)} className="w-32 font-mono" dir="ltr" spellCheck={false} />}
            </MoreOptions>
          </>
        }
        transform={(s) => removeLineBreaks(s, { mode, hyphens, spaces, keepLists, joinWith, custom })}
        summary={(a, b) => {
          const n = (a.match(/\n/g)?.length ?? 0) - (b.match(/\n/g)?.length ?? 0);
          return fmt(t.removed, { n: Math.max(0, n).toLocaleString() });
        }}
      />
    </div>
  );
}
