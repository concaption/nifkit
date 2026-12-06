"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, DataTable, PresetCards, Presets, ProgressBar, Segmented, fmt, usePresets, type ToolProps } from "./kit";
import { MiniStats } from "./_text/MiniStats";
import { TextInput } from "./_text/TextInput";
import { PROSE_SAMPLE } from "./_text/samples";
import { countWords, wordsAt } from "./_text/text";

const KEY = "nifkit:word-counter";
// Common English function words, skipped in the keyword list when "Skip common words" is on.
const STOP = new Set(
  "a an and are as at be been but by can could did do does for from had has have he her his i if in into is it its just me more most my no not of on or our she so than that the their them then there these they this those to too up us was we were what when which who will with would you your".split(" "),
);

function load(): { text?: string; goal?: number | null; unit?: "words" | "chars"; skip?: boolean } {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

export default function WordCounter({ t, c }: ToolProps) {
  const [s, setS] = useState(PROSE_SAMPLE);
  const [goal, setGoal] = useState<number | null>(null);
  // The goal counts words (essays, talks) or characters (posts, meta descriptions).
  const [unit, setUnit] = useState<"words" | "chars">("words");
  const [skip, setSkip] = useState(true);
  const [sel, setSel] = useState("");
  const ready = useRef(false);
  const area = useRef<HTMLTextAreaElement>(null);

  // Restore the last draft (and goal) so a reload or closed tab does not lose the text.
  useEffect(() => {
    const d = load();
    if (typeof d.text === "string") setS(d.text);
    if (typeof d.goal === "number") setGoal(d.goal);
    if (d.unit === "chars" || d.unit === "words") setUnit(d.unit);
    if (typeof d.skip === "boolean") setSkip(d.skip);
    ready.current = true;
  }, []);
  useEffect(() => {
    if (!ready.current) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify({ text: s, goal, unit, skip }));
      } catch {}
    }, 400);
    return () => clearTimeout(id);
  }, [s, goal, unit, skip]);

  // Count the selected part of the text, like a word processor's status bar.
  useEffect(() => {
    const on = () => {
      const el = area.current;
      setSel(el && document.activeElement === el && el.selectionEnd > el.selectionStart ? el.value.slice(el.selectionStart, el.selectionEnd) : "");
    };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);

  const presets = usePresets(
    [
      { id: "x-post", label: t.pX, hint: t.pXHint, values: { goal: 280, unit: "chars" } },
      { id: "meta-description", label: t.pMeta, hint: t.pMetaHint, values: { goal: 160, unit: "chars" } },
      { id: "essay-500", label: t.pEssay, hint: t.pEssayHint, values: { goal: 500, unit: "words" } },
      { id: "talk-5-min", label: t.pTalk, hint: t.pTalkHint, values: { goal: 650, unit: "words" } },
    ],
    { goal: [goal, setGoal], unit: [unit, setUnit] },
  );

  const text = useDeferredValue(s);
  const r = useMemo(() => {
    const words = countWords(text);
    const sentences = text.trim() ? text.split(/[.!?。！？؟]+(?:\s|$)/).filter((x) => x.trim()).length : 0;
    return {
      words,
      chars: [...text].length,
      noSpace: [...text.replace(/\s/g, "")].length,
      sentences,
      paragraphs: text.trim() ? text.split(/\n\s*\n/).filter((x) => x.trim()).length : 0,
      lines: text ? text.split("\n").length : 0,
      minutes: Math.max(words ? 1 : 0, Math.round(words / 230)),
      speak: Math.max(words ? 1 : 0, Math.round(words / 130)),
      perSentence: sentences ? Math.round((words / sentences) * 10) / 10 : 0,
    };
  }, [text]);

  const top = useMemo(() => {
    const m = new Map<string, number>();
    let total = 0;
    for (const { w } of wordsAt(text)) {
      const k = w.toLocaleLowerCase();
      total++;
      if (/^\d+$/.test(k) || (skip && STOP.has(k))) continue;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()]
      .filter(([, n]) => n > 1)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([w, n]) => [w, n.toLocaleString(), `${((n / Math.max(total, 1)) * 100).toFixed(1)}%`] as [string, string, string]);
  }, [text, skip]);

  const n = (v: number) => v.toLocaleString();
  const selWords = sel ? countWords(sel) : 0;
  return (
    <div className="space-y-4">
      <MiniStats
        className="grid-cols-4 lg:grid-cols-8"
        items={[
          [t.words, n(r.words)],
          [t.characters, n(r.chars)],
          [t.noSpaces, n(r.noSpace)],
          [t.sentences, n(r.sentences)],
          [t.paragraphs, n(r.paragraphs)],
          [t.lines, n(r.lines)],
          [t.readingTime, n(r.minutes), t.min],
          [t.speakingTime, n(r.speak), t.min],
        ]}
      />
      <div>
        <Presets ctl={presets} c={c} className="mb-3" />
        <TextInput
          value={s}
          set={setS}
          c={c}
          openLabel={t.openFile}
          placeholder={t.placeholder}
          example={PROSE_SAMPLE}
          exampleLabel={t.example}
          className="min-h-56"
          spellCheck
          textareaRef={area}
        />
        <p className="mt-1.5 min-h-5 text-[13px] text-text-secondary" aria-live="polite">
          {sel ? fmt(t.selection, { words: n(selWords), chars: n([...sel].length) }) : r.sentences ? fmt(t.perSentence, { n: r.perSentence }) : t.savedNote}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel space-y-3 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <NumberField label={t.goal} hint={t.goalHint} value={goal} onChange={setGoal} min={1} max={1000000} step={1} allowEmpty placeholder="500" />
            <Segmented
              value={unit}
              onChange={setUnit}
              label={t.goalUnit ?? "Count"}
              options={[
                { value: "words", label: t.words },
                { value: "chars", label: t.characters },
              ]}
            />
          </div>
          {goal ? (
            unit === "chars" ? (
              <ProgressBar value={r.chars} max={goal} limit label={fmt(t.charsLeft, { n: n(Math.max(goal - r.chars, 0)) })} showValue="count" />
            ) : (
              <ProgressBar value={r.words} max={goal} limit label={fmt(t.goalLeft, { n: n(Math.max(goal - r.words, 0)) })} showValue="count" tone={r.words >= goal ? "success" : "brand"} />
            )
          ) : null}
        </div>
        <div className="space-y-2">
          <DataTable
            title={t.keywords}
            actions={<Check label={t.skipCommon} v={skip} set={setSkip} />}
            columns={[{ header: t.word }, { header: t.count, numeric: true }, { header: t.density, numeric: true }]}
            rows={top}
            dense
            maxHeight="20rem"
            empty={t.noKeywords}
          />
        </div>
      </div>
      <PresetCards ctl={presets} c={c} className="pt-4" />
    </div>
  );
}
