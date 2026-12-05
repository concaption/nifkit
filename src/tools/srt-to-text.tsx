"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { SAMPLE_SRT, formatTime, shortTime, stripVttMarkup, type Cue } from "./_subtitles/core";
import { SubInput, SubOutput, outName, useSubText } from "./_subtitles/ui";

type Stamp = "none" | "start" | "range";

function cueText(q: Cue) {
  return stripVttMarkup(q.text, true)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join(" ");
}

const stamp = (ms: number, full: boolean) => (full ? formatTime(ms, "vtt").replace(/\.\d+$/, "") : shortTime(ms).replace(/\.\d$/, ""));

export default function SrtToText({ t, c }: ToolProps) {
  const sub = useSubText();
  const [stamps, setStamps] = useState<Stamp>("none");
  const [paragraphs, setParagraphs] = useState(true);
  const [gap, setGap] = useState<number | null>(2);
  const [dedupe, setDedupe] = useState(true);
  const [fullStamp, setFullStamp] = useState(false);

  const res = useMemo(() => {
    const p = sub.parsed;
    if (!p || !p.cues.length) return null;
    // Auto-captions repeat the previous line at the top of the next cue: drop repeated lines.
    const items: { start: number; end: number; text: string }[] = [];
    let prevLines: string[] = [];
    for (const q of p.cues) {
      let lines = stripVttMarkup(q.text, true)
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (dedupe) {
        while (lines.length && prevLines.includes(lines[0])) lines = lines.slice(1);
        prevLines = stripVttMarkup(q.text, true).split("\n").map((l) => l.trim());
      }
      const text = dedupe ? lines.join(" ") : cueText(q);
      if (text) items.push({ start: q.start, end: q.end, text });
    }
    const groups: (typeof items)[] = [];
    const gapMs = (gap ?? 2) * 1000;
    for (const it of items) {
      const last = groups[groups.length - 1];
      const prev = last?.[last.length - 1];
      // A new paragraph after a pause, or when paragraphs are off, one line per cue.
      if (!paragraphs || !last || it.start - prev!.end >= gapMs) groups.push([it]);
      else last.push(it);
    }
    const out = groups
      .map((g) => {
        const body = g.map((x) => x.text).join(" ").replace(/\s+/g, " ");
        const s = g[0].start,
          e = g[g.length - 1].end;
        const head = stamps === "start" ? `[${stamp(s, fullStamp)}] ` : stamps === "range" ? `[${stamp(s, fullStamp)} - ${stamp(e, fullStamp)}] ` : "";
        return head + body;
      })
      .join(paragraphs ? "\n\n" : "\n");
    const words = out.replace(/\[[^\]]*\]/g, "").split(/\s+/).filter(Boolean).length;
    return { out: out + "\n", words, paras: groups.length };
  }, [sub.parsed, stamps, paragraphs, gap, dedupe, fullStamp]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.timestamps}
          showLabel
          value={stamps}
          onChange={setStamps}
          options={[
            { value: "none", label: t.stampNone },
            { value: "start", label: t.stampStart },
            { value: "range", label: t.stampRange },
          ]}
        />
        {stamps !== "none" && <Check label={t.fullStamp} v={fullStamp} set={setFullStamp} />}
        <Check label={t.paragraphs} v={paragraphs} set={setParagraphs} />
        {paragraphs && (
          <div className="w-40">
            <NumberField label={t.gap} value={gap} onChange={setGap} min={0} max={60} step={0.5} suffix="s" />
          </div>
        )}
        <Check label={t.dedupe} v={dedupe} set={setDedupe} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <SubInput sub={sub} t={t} c={c} sample={SAMPLE_SRT} id="srt-text-in" />
        <SubOutput value={res?.out ?? ""} c={c} label={t.outLabel} filename={outName(sub, "-transcript", "txt")} error={sub.parsed && !sub.parsed.cues.length ? t.noCues : null} />
      </div>
      {res && (
        <Stats>
          <Stat label={t.words} value={res.words.toLocaleString()} />
          <Stat label={paragraphs ? t.paraCount : t.lineCount} value={res.paras.toLocaleString()} />
        </Stats>
      )}
    </div>
  );
}
