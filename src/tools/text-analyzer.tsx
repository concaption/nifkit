"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Panel, Stat, Stats, type ToolProps } from "./kit";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";
import { PROSE_SAMPLE } from "./_text/samples";
import { STOPWORDS, duration, easeLabelKey, graphemes, paragraphs, readability, round, sentences, words, countWords } from "./_text/text";

export default function TextAnalyzer({ t, c }: ToolProps) {
  const [s, setS] = useState(PROSE_SAMPLE);
  const [skipStop, setSkipStop] = useState(true);
  const [top, setTop] = useState<number | null>(15);
  const text = useDeferredValue(s);
  const a = useMemo(() => {
    const ws = words(text);
    const ss = sentences(text);
    const ps = paragraphs(text);
    const lower = ws.map((w) => w.toLocaleLowerCase());
    const freq = new Map<string, number>();
    lower.forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1));
    const letters = ws.reduce((n, w) => n + [...w].length, 0);
    const longestWord = ws.reduce((m, w) => ([...w].length > [...m].length ? w : m), "");
    const longestSentence = ss.reduce((m, x) => (countWords(x) > countWords(m) ? x : m), "");
    return {
      ws,
      ss,
      ps,
      freq,
      unique: freq.size,
      chars: graphemes(text),
      noSpace: graphemes(text.replace(/\s/g, "")),
      avgWord: ws.length ? letters / ws.length : 0,
      avgSentence: ss.length ? ws.length / ss.length : 0,
      longestWord,
      longestSentence,
      read: readability(text),
    };
  }, [text]);
  const units = { h: t.h, min: t.min, s: t.s };
  const topWords = [...a.freq.entries()]
    .filter(([w]) => !skipStop || (!STOPWORDS.has(w) && !/^\d+$/.test(w)))
    .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
    .slice(0, top ?? 15);
  const max = topWords[0]?.[1] ?? 1;
  return (
    <div className="space-y-4">
      <MiniStats
        className="grid-cols-2 sm:grid-cols-5"
        items={[
          [t.words, a.ws.length.toLocaleString()],
          [t.uniqueWords, a.unique.toLocaleString()],
          [t.characters, a.chars.toLocaleString()],
          [t.charsNoSpaces, a.noSpace.toLocaleString()],
          [t.sentences, a.ss.length.toLocaleString()],
          [t.paragraphs, a.ps.length.toLocaleString()],
          [t.avgWord, round(a.avgWord), t.lettersUnit],
          [t.avgSentence, round(a.avgSentence), t.wordsUnit],
          [t.lexical, a.ws.length ? `${round((a.unique / a.ws.length) * 100)}%` : "-"],
          [t.readingTime, duration(a.ws.length / 238, units)],
        ]}
      />
      <TextInput value={s} set={setS} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={PROSE_SAMPLE} exampleLabel={t.example} />
      {a.read && (
        <Panel>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-medium text-text-primary">{t.readability}</h2>
            <Badge variant="brand">{t[easeLabelKey(a.read.ease)]}</Badge>
          </div>
          <Stats className="lg:grid-cols-5">
            <Stat label={t.flesch} value={round(a.read.ease)} hint={t.fleschHint} />
            <Stat label={t.grade} value={round(a.read.grade)} />
            <Stat label={t.fog} value={round(a.read.fog)} />
            <Stat label={t.ari} value={round(a.read.ari)} />
            <Stat label={t.cli} value={round(a.read.cli)} />
          </Stats>
          <p className="mt-3 text-xs text-text-tertiary">{t.englishNote}</p>
        </Panel>
      )}
      {a.ws.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-sm font-medium text-text-primary">{t.topWords}</h2>
              <div className="flex items-end gap-3">
                <Check label={t.skipCommon} v={skipStop} set={setSkipStop} />
                <div className="w-24">
                  <NumberField label={t.show} value={top} onChange={setTop} min={5} max={200} />
                </div>
              </div>
            </div>
            <ol className="space-y-1.5">
              {topWords.map(([w, n]) => (
                <li key={w} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate text-text-primary" dir="auto">{w}</span>
                  <span className="h-2 rounded-full bg-surface-section">
                    <span className="block h-2 rounded-full bg-brand-primary" style={{ width: `${(n / max) * 100}%` }} />
                  </span>
                  <span className="tabular-nums text-text-secondary">
                    {n} · {round((n / a.ws.length) * 100)}%
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
          <Panel className="space-y-3">
            <div>
              <h2 className="text-sm font-medium text-text-primary">{t.speakingTime}</h2>
              <p className="mt-1 text-text-secondary">{duration(a.ws.length / 150, units)}</p>
            </div>
            <div>
              <h2 className="text-sm font-medium text-text-primary">{t.longestWord}</h2>
              <p className="mt-1 break-words text-text-secondary" dir="auto">{a.longestWord}</p>
            </div>
            <div>
              <h2 className="text-sm font-medium text-text-primary">{t.longestSentence}</h2>
              <p className="mt-1 break-words text-text-secondary" dir="auto">{a.longestSentence}</p>
              <p className="mt-1 text-xs text-text-tertiary">
                {countWords(a.longestSentence)} {t.wordsUnit}
              </p>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
