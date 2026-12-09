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

/** English syllable estimate (vowel groups, silent endings), for the Flesch scores. */
function syllables(word: string) {
  let w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  return Math.max(1, (w.match(/[aeiouy]{1,2}/g) ?? []).length);
}

/** Character limits people check most, as [label key, limit]. */
const LIMITS: [string, number][] = [
  ["limX", 280],
  ["limMeta", 160],
  ["limTitle", 60],
  ["limSms", 160],
  ["limYoutube", 100],
  ["limInstagram", 2200],
  ["limLinkedin", 3000],
];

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
  const [gram, setGram] = useState<"1" | "2" | "3">("1");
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
    const parts = text.trim() ? text.split(/[.!?。！？؟]+(?:\s|$)/).filter((x) => x.trim()) : [];
    const sentences = parts.length;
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
      longest: parts.reduce((m, x) => Math.max(m, countWords(x)), 0),
    };
  }, [text]);

  const list = useMemo(() => wordsAt(text).map(({ w }) => w.toLocaleLowerCase()), [text]);
  // Readability (Flesch reading ease and grade) only makes sense for English-like text with a few sentences.
  const read = useMemo(() => {
    if (list.length < 30 || !r.sentences) return null;
    const latin = list.filter((w) => /^[a-z'’-]+$/.test(w)).length / list.length;
    const unique = new Set(list).size;
    const avgLen = list.reduce((a, w) => a + [...w].length, 0) / list.length;
    if (latin < 0.8) return { ease: null, grade: null, unique, avgLen };
    const syl = list.reduce((a, w) => a + syllables(w), 0);
    const wps = list.length / r.sentences;
    const spw = syl / list.length;
    return { ease: Math.round(206.835 - 1.015 * wps - 84.6 * spw), grade: Math.max(0, Math.round((0.39 * wps + 11.8 * spw - 15.59) * 10) / 10), unique, avgLen };
  }, [list, r.sentences]);
  const band = (e: number) => (e >= 90 ? t.rVeryEasy : e >= 70 ? t.rEasy : e >= 60 ? t.rPlain : e >= 50 ? t.rFairlyHard : e >= 30 ? t.rHard : t.rVeryHard);

  const top = useMemo(() => {
    const m = new Map<string, number>();
    const size = +gram;
    const total = Math.max(0, list.length - size + 1);
    for (let i = 0; i + size <= list.length; i++) {
      const ws = list.slice(i, i + size);
      if (ws.some((w) => /^\d+$/.test(w))) continue;
      // Single words: skip common words. Phrases: skip ones that start or end with a common word.
      if (skip && (size === 1 ? STOP.has(ws[0]) : STOP.has(ws[0]) || STOP.has(ws[size - 1]))) continue;
      const k = ws.join(" ");
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()]
      .filter(([, n]) => n > 1)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([w, n]) => [w, n.toLocaleString(), `${((n / Math.max(total, 1)) * 100).toFixed(1)}%`] as [string, string, string]);
  }, [list, skip, gram]);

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
          <div className="border-t border-border pt-3">
            <p className="label mb-2">{t.limits}</p>
            <ul className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
              {LIMITS.map(([k, lim]) => {
                const over = r.chars > lim;
                return (
                  <li key={k} className="flex items-center gap-2 text-[13px]">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${over ? "bg-semantic-error" : "bg-semantic-success"}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-text-secondary">{t[k]}</span>
                    <span className={`tabular-nums ${over ? "font-medium text-semantic-error" : "text-text-tertiary"}`}>
                      {over ? fmt(t.overBy, { n: n(r.chars - lim) }) : `${n(r.chars)} / ${n(lim)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <div className="space-y-4">
          {read && (
            <div className="panel space-y-3 p-4">
              <p className="label">{t.readability}</p>
              {read.ease !== null && (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-3xl font-semibold tabular-nums text-text-primary">{Math.max(0, Math.min(100, read.ease))}</span>
                  <span className="text-sm font-medium text-text-primary">{band(read.ease)}</span>
                  <span className="text-xs text-text-tertiary">{fmt(t.gradeLevel, { n: read.grade ?? 0 })}</span>
                </div>
              )}
              <dl className="grid grid-cols-3 gap-2 text-[13px]">
                {(
                  [
                    [t.uniqueWords, n(read.unique)],
                    [t.avgWordLength, read.avgLen.toFixed(1)],
                    [t.longestSentence, fmt(t.nWords, { n: n(r.longest) })],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-surface-section px-2.5 py-2">
                    <dt className="text-[11px] text-text-tertiary">{k}</dt>
                    <dd className="font-medium tabular-nums text-text-primary">{v}</dd>
                  </div>
                ))}
              </dl>
              {read.ease !== null && <p className="text-xs text-text-tertiary">{t.readabilityNote}</p>}
            </div>
          )}
          <DataTable
            title={t.keywords}
            actions={
              <span className="flex flex-wrap items-center gap-3">
                <Segmented size="sm" label={t.phraseLength} value={gram} onChange={setGram} options={[{ value: "1", label: t.oneWord }, { value: "2", label: t.twoWords }, { value: "3", label: t.threeWords }]} />
                <Check label={t.skipCommon} v={skip} set={setSkip} />
              </span>
            }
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
