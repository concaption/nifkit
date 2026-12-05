"use client";
// Shared UI for the clang-format based tools (C, C++, C#, Protocol Buffers).
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { CodeFormatter } from "./CodeFormatter";
import { clangFormat, engineError } from "./engines";
import { Check, MoreOptions, type Common } from "../kit";

const PRESETS = ["LLVM", "Google", "Chromium", "Mozilla", "WebKit", "Microsoft", "GNU"] as const;
const BRACES = ["Attach", "Linux", "Mozilla", "Stroustrup", "Allman", "Whitesmiths", "GNU", "WebKit"] as const;

/** Build a clang-format -style value in flow YAML. */
export function clangStyle(o: { preset: string; indent: number | null; column: number | null; tabs: boolean; braces: string; sortIncludes: boolean | null; extra: string }) {
  const parts = [`BasedOnStyle: ${o.preset}`];
  if (o.indent != null) parts.push(`IndentWidth: ${o.indent}`, `TabWidth: ${o.indent}`);
  if (o.column != null) parts.push(`ColumnLimit: ${o.column}`);
  parts.push(`UseTab: ${o.tabs ? "ForIndentation" : "Never"}`);
  if (o.braces) parts.push(`BreakBeforeBraces: ${o.braces}`);
  if (o.sortIncludes != null) parts.push(`SortIncludes: ${o.sortIncludes ? "CaseSensitive" : "Never"}`);
  const extra = o.extra.trim().replace(/^\{|\}$/g, "").trim();
  if (extra) parts.push(extra);
  return `{${parts.join(", ")}}`;
}

export function ClangTool({
  t,
  c,
  filename,
  defaultPreset,
  accept,
  sample,
  outName,
  includes = false,
}: {
  t: Record<string, string>;
  c: Common;
  filename: string;
  defaultPreset: (typeof PRESETS)[number];
  accept: string;
  sample: string;
  outName: string;
  /** Show the "sort #include lines" option (C and C++). */
  includes?: boolean;
}) {
  const [preset, setPreset] = useState<string>(defaultPreset);
  const [indent, setIndent] = useState<number | null>(null);
  const [column, setColumn] = useState<number | null>(null);
  const [tabs, setTabs] = useState(false);
  const [braces, setBraces] = useState("");
  const [sortIncludes, setSortIncludes] = useState(true);
  const [extra, setExtra] = useState("");
  const style = clangStyle({ preset, indent, column, tabs, braces, sortIncludes: includes ? sortIncludes : null, extra });
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept={accept}
      sample={sample}
      outName={outName}
      deps={[style]}
      run={async (src) => {
        try {
          return await clangFormat(src, filename, style);
        } catch (e) {
          throw engineError(e);
        }
      }}
      controls={
        <div className="flex w-full flex-col gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <Select label={t.preset} containerClassName="w-40" value={preset} onChange={setPreset} options={PRESETS.map((p) => ({ value: p, label: p }))} />
            <NumberField label={t.indentWidth} value={indent} onChange={setIndent} min={1} max={16} allowEmpty placeholder={t.presetDefault} className="w-36" />
            <NumberField label={t.columnLimit} value={column} onChange={setColumn} min={0} max={300} allowEmpty placeholder={t.presetDefault} className="w-36" />
            <Check label={t.useTabs} v={tabs} set={setTabs} />
          </div>
          <MoreOptions c={c}>
            <Select
              label={t.braces}
              containerClassName="w-44"
              value={braces}
              onChange={setBraces}
              options={[{ value: "", label: t.presetDefault }, ...BRACES.map((b) => ({ value: b, label: b }))]}
            />
            {includes && <Check label={t.sortIncludes} v={sortIncludes} set={setSortIncludes} />}
            <div className="w-full max-w-xl">
              <Input label={t.extraOptions} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="AllowShortFunctionsOnASingleLine: None, PointerAlignment: Left" dir="ltr" spellCheck={false} />
              <p className="mt-1 text-xs text-text-tertiary">{t.extraHint}</p>
            </div>
            <p className="w-full break-all font-mono text-xs text-text-tertiary" dir="ltr">
              -style=&quot;{style}&quot;
            </p>
          </MoreOptions>
        </div>
      }
      engine={t.engine}
    />
  );
}
