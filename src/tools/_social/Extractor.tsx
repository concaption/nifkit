"use client";
// Shared UI for extract-hashtags and extract-mentions.
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Output, Panel, PaneHeader, Stat, Stats, type ToolProps } from "../kit";

type Sort = "order" | "alpha" | "freq";
type Sep = "newline" | "space" | "comma";

export default function Extractor({ t, c, find, symbol, file, extra }: ToolProps & { find: (s: string) => string[]; symbol: "#" | "@"; file: string; extra?: (x: string, on: boolean) => string }) {
  const [text, setText] = useState(t.example ?? "");
  const [unique, setUnique] = useState(true);
  const [ignoreCase, setIgnoreCase] = useState(true);
  const [prefix, setPrefix] = useState(true);
  const [counts, setCounts] = useState(false);
  const [extraOn, setExtraOn] = useState(false);
  const [sort, setSort] = useState<Sort>("order");
  const [sep, setSep] = useState<Sep>("newline");

  const { out, total, uniq } = useMemo(() => {
    const raw = find(text).map((x) => (extra ? extra(x, extraOn) : x));
    const freq = new Map<string, { label: string; n: number; first: number }>();
    raw.forEach((x, i) => {
      const k = ignoreCase ? x.toLocaleLowerCase() : x;
      const e = freq.get(k);
      if (e) e.n++;
      else freq.set(k, { label: x, n: 1, first: i });
    });
    let items: { label: string; n: number; first: number }[] = unique ? [...freq.values()] : raw.map((x, i) => ({ label: x, n: freq.get(ignoreCase ? x.toLocaleLowerCase() : x)!.n, first: i }));
    if (sort === "alpha") items = [...items].sort((a, b) => a.label.localeCompare(b.label));
    else if (sort === "freq") items = [...items].sort((a, b) => b.n - a.n || a.first - b.first);
    const joiner = sep === "newline" ? "\n" : sep === "comma" ? ", " : " ";
    const s = items.map((x) => (prefix ? symbol : "") + x.label + (counts ? ` (${x.n})` : "")).join(joiner);
    return { out: s, total: raw.length, uniq: freq.size };
  }, [text, unique, ignoreCase, prefix, counts, sort, sep, find, symbol, extra, extraOn]);

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.sort}
          value={sort}
          onChange={(v) => setSort(v as Sort)}
          options={[
            { value: "order", label: t.sortOrder },
            { value: "alpha", label: t.sortAlpha },
            { value: "freq", label: t.sortFreq },
          ]}
          containerClassName="w-full sm:w-48"
        />
        <Select
          label={t.separator}
          value={sep}
          onChange={(v) => setSep(v as Sep)}
          options={[
            { value: "newline", label: t.sepNewline },
            { value: "space", label: t.sepSpace },
            { value: "comma", label: t.sepComma },
          ]}
          containerClassName="w-full sm:w-40"
        />
        <div className="flex flex-wrap gap-x-4">
          <Check label={t.unique} v={unique} set={setUnique} />
          <Check label={t.ignoreCase} v={ignoreCase} set={setIgnoreCase} />
          <Check label={t.prefix} v={prefix} set={setPrefix} />
          <Check label={t.counts} v={counts} set={setCounts} />
          {extra && <Check label={t.extra} v={extraOn} set={setExtraOn} />}
        </div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="min-w-0">
          <PaneHeader label={t.inputLabel} htmlFor="extract-in">
            <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="extract-in" className="field min-h-72 resize-y" value={text} onChange={(e) => setText(e.target.value)} dir="auto" placeholder={t.placeholder} />
        </Panel>
        <Panel className="min-w-0">
          <Output value={out} c={c} label={t.outputLabel} rows={12} filename={file} />
        </Panel>
      </div>
      <Stats>
        <Stat label={t.statTotal} value={total} />
        <Stat label={t.statUnique} value={uniq} />
      </Stats>
    </div>
  );
}
