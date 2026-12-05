"use client";
// Input text -> list of matches, with unique/sort/separator options. Shared by the extract-* tools.
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, MoreOptions, Output, fmt, type Common } from "../kit";
import { MiniStats } from "./MiniStats";
import { TextInput } from "./TextInput";
import { collator, uniq } from "./text";

const SEPS: Record<string, string> = { newline: "\n", comma: ", ", semicolon: "; ", space: " ", tab: "\t" };

export function ExtractTool({
  t,
  c,
  extract,
  controls,
  more,
  initial = "",
  outName,
  stats,
  after,
  compare = collator.compare,
  uniqueKey,
}: {
  t: Record<string, string>;
  c: Common;
  extract: (s: string) => string[];
  /** The one or two options most people change; always visible. */
  controls?: ReactNode;
  /** Rarer options, shown under "More options" next to unique/sort/separator. */
  more?: ReactNode;
  /** The example text; the tool starts on it so a result shows at once. */
  initial?: string;
  outName: string;
  stats?: (items: string[]) => [ReactNode, ReactNode][];
  after?: (items: string[]) => ReactNode;
  compare?: (a: string, b: string) => number;
  uniqueKey?: (s: string) => string;
}) {
  const [input, setInput] = useState(initial);
  const [unique, setUnique] = useState(true);
  const [sort, setSort] = useState(false);
  const [sep, setSep] = useState("newline");
  const text = useDeferredValue(input);
  const all = useMemo(() => (text ? extract(text) : []), [text, extract]);
  let items = unique ? uniq(all, uniqueKey) : all;
  if (sort) items = items.slice().sort(compare);
  const out = items.join(SEPS[sep]);
  const statItems: [ReactNode, ReactNode][] = [
    [t.total, all.length.toLocaleString()],
    [t.uniqueCount, uniq(all, uniqueKey).length.toLocaleString()],
    ...(items.length ? (stats?.(items) ?? []) : []),
  ];
  return (
    <div className="space-y-4">
      <Controls>
        {controls}
        <MoreOptions c={c} className="basis-full">
          {more}
          <Check label={t.unique} v={unique} set={setUnique} />
          <Check label={t.sort} v={sort} set={setSort} />
          <Select
            label={t.separator}
            size="md"
            value={sep}
            onChange={setSep}
            containerClassName="w-40"
            options={Object.keys(SEPS).map((k) => ({ value: k, label: t["sep_" + k] }))}
          />
        </MoreOptions>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput
          id="extract-in"
          value={input}
          set={setInput}
          c={c}
          label={t.inputLabel ?? c.input}
          openLabel={t.openFile}
          placeholder={t.placeholder}
          example={initial || undefined}
          exampleLabel={c.trySample}
          accept=".txt,.csv,.md,.html,.htm,.json,.xml,.log,.vcf,text/*"
          mono
        />
        <div className="min-w-0 space-y-3">
          <Output value={out} c={c} label={<span aria-live="polite">{fmt(t.found, { n: items.length.toLocaleString() })}</span>} filename={outName} rows={8} />
        </div>
      </div>
      <MiniStats items={statItems} className={statItems.length > 4 ? "lg:grid-cols-6" : undefined} />
      {after?.(items)}
    </div>
  );
}
