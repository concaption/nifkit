"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { type ToolProps } from "./kit";
import { MiniStats } from "./_text/MiniStats";
import { TextInput } from "./_text/TextInput";
import { PROSE_SAMPLE } from "./_text/samples";

const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;

export default function WordCounter({ t, c }: ToolProps) {
  const [s, setS] = useState(PROSE_SAMPLE);
  const text = useDeferredValue(s);
  const r = useMemo(() => {
    const words = text.trim() ? (seg ? [...seg.segment(text)].filter((x) => x.isWordLike).length : text.trim().split(/\s+/).length) : 0;
    return {
      words,
      chars: [...text].length,
      noSpace: [...text.replace(/\s/g, "")].length,
      sentences: text.trim() ? text.split(/[.!?。！？]+(?:\s|$)/).filter((x) => x.trim()).length : 0,
      paragraphs: text.trim() ? text.split(/\n\s*\n/).filter((x) => x.trim()).length : 0,
      lines: text ? text.split("\n").length : 0,
      minutes: Math.max(words ? 1 : 0, Math.round(words / 230)),
    };
  }, [text]);
  const n = (v: number) => v.toLocaleString();
  return (
    <div className="space-y-4">
      <MiniStats
        className="lg:grid-cols-7"
        items={[
          [t.words, n(r.words)],
          [t.characters, n(r.chars)],
          [t.noSpaces, n(r.noSpace)],
          [t.sentences, n(r.sentences)],
          [t.paragraphs, n(r.paragraphs)],
          [t.lines, n(r.lines)],
          [t.readingTime, n(r.minutes), t.min],
        ]}
      />
      <TextInput value={s} set={setS} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={PROSE_SAMPLE} exampleLabel={t.example} className="min-h-56" />
    </div>
  );
}
