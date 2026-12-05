"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { RangeSlider } from "@/components/ui/Slider";
import { Select } from "@/components/ui/Select";
import { Shuffle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, Output, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { randInt, shuffle } from "./_random/rng";
import { clampInt, joinWith, pick } from "./_random-2/util";
import { POS, WORDS, type Pos } from "./_random-2/words";

type Mode = "single" | "adjNoun" | "verbNoun" | "advVerb";
type Case = "lower" | "title" | "upper";
type Sep = "newline" | "comma" | "space";

const applyCase = (w: string, k: Case) => (k === "upper" ? w.toUpperCase() : k === "title" ? w.replace(/\b\w/g, (m) => m.toUpperCase()) : w);

export default function RandomWordGenerator({ t, c }: ToolProps) {
  const [pos, setPos] = useState<Set<Pos>>(new Set(["noun", "verb", "adjective"]));
  const [mode, setMode] = useState<Mode>("single");
  const [count, setCount] = useState<number | null>(10);
  const [len, setLen] = useState<[number, number]>([3, 12]);
  const [start, setStart] = useState("");
  const [kase, setKase] = useState<Case>("lower");
  const [unique, setUnique] = useState(true);
  const [tags, setTags] = useState(false);
  const [sep, setSep] = useState<Sep>("newline");
  const [list, setList] = useState<{ w: string; p: string }[]>([]);

  const fit = useCallback(
    (p: Pos) => {
      const s = start.trim().toLowerCase();
      return WORDS[p].filter((w) => w.length >= len[0] && w.length <= len[1] && (!s || w.startsWith(s)));
    },
    [len, start],
  );

  const pool = useMemo(() => (mode === "single" ? [...pos].flatMap((p) => fit(p).map((w) => ({ w, p: t[`pos_${p}`] }))) : []), [mode, pos, fit, t]);

  const run = useCallback(() => {
    const n = clampInt(count, 1, 500, 10);
    if (mode === "single") {
      if (!pool.length) return setList([]);
      setList(unique ? shuffle(pool).slice(0, n) : Array.from({ length: n }, () => pool[randInt(pool.length)]));
      return;
    }
    const [a, b]: [Pos, Pos] = mode === "adjNoun" ? ["adjective", "noun"] : mode === "verbNoun" ? ["verb", "noun"] : ["adverb", "verb"];
    const A = fit(a).length ? fit(a) : WORDS[a];
    const B = WORDS[b].filter((w) => w.length >= len[0] && w.length <= len[1]);
    const seen = new Set<string>();
    const out: { w: string; p: string }[] = [];
    for (let i = 0; out.length < n && i < n * 30; i++) {
      const w = mode === "advVerb" ? `${pick(B)} ${pick(A)}` : `${pick(A)} ${pick(B.length ? B : WORDS[b])}`;
      if (unique && seen.has(w)) continue;
      seen.add(w);
      out.push({ w, p: t[`mode_${mode}`] });
    }
    setList(out);
  }, [count, mode, pool, unique, fit, len, t]);

  useEffect(() => {
    run();
  }, [run]);

  const toggle = (p: Pos) =>
    setPos((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });

  const words = list.map((x) => applyCase(x.w, kase));
  const text = joinWith(
    words.map((w, i) => (tags ? `${w} (${list[i].p})` : w)),
    sep,
  );
  const n = clampInt(count, 1, 500, 10);
  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.mode}
          value={mode}
          onChange={(v) => setMode(v as Mode)}
          containerClassName="w-56"
          options={(["single", "adjNoun", "verbNoun", "advVerb"] as Mode[]).map((m) => ({ value: m, label: t[`mode_${m}`] }))}
        />
        {mode === "single" && (
          <div className="min-w-0">
            <span className="label">{t.partsOfSpeech}</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.partsOfSpeech}>
              {POS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={pos.has(p)}
                  onClick={() => toggle(p)}
                  className={cn(
                    "min-h-10 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    pos.has(p) ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
                  )}
                >
                  {t[`pos_${p}`]}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="w-36">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={500} />
        </div>
        <div className="w-60">
          <RangeSlider label={t.length} value={len} onChange={setLen} min={2} max={14} step={1} thumbLabels={[t.minLen, t.maxLen]} formatValue={(v) => fmt(t.letters, { n: v })} />
        </div>
        <div className="w-32">
          <Input label={t.startsWith} value={start} maxLength={3} onChange={(e) => setStart(e.target.value.replace(/[^a-z]/gi, ""))} dir="ltr" placeholder="a" />
        </div>
        <Segmented
          showLabel
          label={t.case}
          value={kase}
          onChange={setKase}
          options={[
            { value: "lower", label: "abc" },
            { value: "title", label: "Abc" },
            { value: "upper", label: "ABC" },
          ]}
        />
        <Check label={t.unique} v={unique} set={setUnique} />
        <Check label={t.showTags} v={tags} set={setTags} />
        <Button variant="primary" className="gap-1.5" onClick={run}>
          <Shuffle size={15} aria-hidden="true" />
          {c.generate}
        </Button>
      </Controls>
      {mode === "single" && !pool.length && <ErrorText msg={t.noMatch} />}
      {mode === "single" && unique && pool.length > 0 && n > pool.length && <p className="text-xs text-text-tertiary">{fmt(t.onlyN, { n: pool.length })}</p>}
      {list.length > 0 && (
        <Panel aria-live="polite">
          <ul className="flex flex-wrap gap-2">
            {words.map((w, i) => (
              <li key={i} className="rounded-xl border border-border bg-surface-section px-3 py-1.5 text-base font-medium text-text-primary" dir="ltr">
                {w}
                {tags && <span className="ms-2 text-xs font-normal text-text-tertiary">{list[i].p}</span>}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Segmented
        label={t.separator}
        value={sep}
        onChange={setSep}
        options={[
          { value: "newline", label: t.sepLine },
          { value: "comma", label: t.sepComma },
          { value: "space", label: t.sepSpace },
        ]}
      />
      <Output value={text} c={c} label={fmt(t.results, { n: list.length })} filename="random-words.txt" rows={6} />
      <p className="text-xs text-text-tertiary">{fmt(t.about, { n: Object.values(WORDS).reduce((a, b) => a + b.length, 0) })}</p>
    </div>
  );
}
