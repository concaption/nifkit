"use client";
import { useState } from "react";
import { Segmented, fmt, type ToolProps } from "./kit";
import { tailwindToCss } from "./_codegen/twdriver";
import { CodeIO, TextOpt } from "./_codegen/ui";

const SAMPLE = `<button class="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-md transition-colors duration-200 hover:bg-blue-700 focus-visible:outline-2 disabled:opacity-50 md:px-6 dark:bg-slate-800">
  Save changes
</button>`;

export default function TailwindToCss({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"combined" | "perClass">("combined");
  const [selector, setSelector] = useState(".element");
  const [colors, setColors] = useState<"oklch" | "hex">("hex");
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SAMPLE}
      accept=".html,.htm,.jsx,.tsx,.vue,.svelte,.txt,text/html,text/plain"
      inputLabel={t.inputLabel}
      outputLabel="CSS"
      outName={(b) => `${b ?? "styles"}.css`}
      placeholder="flex items-center gap-4 p-6 rounded-xl bg-white shadow-md hover:shadow-lg"
      deps={[mode, selector, colors]}
      transform={(s) => {
        const r = tailwindToCss(s, { mode, selector, colors, rem: 16 });
        return { code: r.code, notes: r.unknown.length ? [fmt(t.unknown, { n: r.unknown.length }), r.unknown.join(" ")] : [] };
      }}
      controls={
        <>
          <Segmented label={t.mode} showLabel value={mode} onChange={setMode} options={[{ value: "combined", label: t.combined }, { value: "perClass", label: t.perClass }]} />
          {mode === "combined" && <TextOpt label={t.selector} value={selector} onChange={setSelector} />}
          <Segmented label={t.colors} showLabel value={colors} onChange={setColors} options={[{ value: "hex", label: "HEX" }, { value: "oklch", label: "OKLCH (v4)" }]} />
        </>
      }
    />
  );
}
