"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { SAMPLE_SRT, parseTime, serialize, sortCues, totalDuration, type Cue, type SubFormat } from "./_subtitles/core";
import { SubInput, SubOutput, outName, useSubText } from "./_subtitles/ui";

type Mode = "append" | "stack";

const SAMPLE_B = `1
00:00:01,000 --> 00:00:03,200
[MÚSICA]

2
00:00:03,600 --> 00:00:06,000
JOHN: ¿Oíste eso? Vino del sótano.

3
00:00:06,400 --> 00:00:09,000
- No oí nada.
- (susurra) Escucha.
`;

function overlap(a: Cue, b: Cue) {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

export default function SubtitleMerger({ t, c }: ToolProps) {
  const a = useSubText();
  const b = useSubText();
  const [mode, setMode] = useState<Mode>("stack");
  const [autoOffset, setAutoOffset] = useState(true);
  const [gap, setGap] = useState<number | null>(1);
  const [offset, setOffset] = useState("00:45:00,000");
  const [bFirst, setBFirst] = useState(false);
  const [italic, setItalic] = useState(false);
  const [format, setFormat] = useState<SubFormat>("srt");

  const res = useMemo(() => {
    const ca = a.parsed?.cues ?? [],
      cb = b.parsed?.cues ?? [];
    if (!ca.length || !cb.length) return null;
    let cues: Cue[];
    let paired = 0;
    if (mode === "append") {
      const off = autoOffset ? totalDuration(ca) + Math.round((gap ?? 0) * 1000) : parseTime(offset);
      if (isNaN(off)) return { error: t.badOffset };
      const firstB = Math.min(...cb.map((q) => q.start));
      const shift = autoOffset ? off - firstB : off;
      cues = [...ca, ...cb.map((q) => ({ ...q, start: q.start + shift, end: q.end + shift }))];
    } else {
      // Dual language: each A cue takes the B cues it overlaps most; leftover B cues stay on their own.
      const used = new Set<number>();
      const owner = new Map<number, number>();
      cb.forEach((q, j) => {
        let best = -1,
          bestOv = 0;
        ca.forEach((p, i) => {
          const ov = overlap(p, q);
          if (ov > bestOv) ((bestOv = ov), (best = i));
        });
        if (best >= 0 && bestOv >= Math.min(q.end - q.start, ca[best].end - ca[best].start) * 0.3) owner.set(j, best);
      });
      const wrap = (s: string) => (italic ? s.split("\n").map((l) => `<i>${l}</i>`).join("\n") : s);
      cues = ca.map((p, i) => {
        const mine = cb.filter((_, j) => owner.get(j) === i);
        mine.forEach((q) => used.add(cb.indexOf(q)));
        if (!mine.length) return { ...p };
        paired++;
        const second = wrap(mine.map((q) => q.text).join("\n"));
        return { ...p, text: bFirst ? `${second}\n${p.text}` : `${p.text}\n${second}` };
      });
      cb.forEach((q, j) => !used.has(j) && cues.push({ ...q, text: wrap(q.text) }));
    }
    const sorted = sortCues(cues);
    return { out: serialize(sorted, format, { ids: false }), count: sorted.length, paired };
  }, [a.parsed, b.parsed, mode, autoOffset, gap, offset, bFirst, italic, format, t]);

  const ok = res && res.out !== undefined ? (res as Required<NonNullable<typeof res>>) : null;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "stack", label: t.modeStack },
            { value: "append", label: t.modeAppend },
          ]}
        />
        {mode === "append" ? (
          <>
            <Check label={t.autoOffset} v={autoOffset} set={setAutoOffset} />
            {autoOffset ? (
              <div className="w-36">
                <NumberField label={t.gap} value={gap} onChange={setGap} min={0} max={600} step={0.5} suffix="s" />
              </div>
            ) : (
              <div className="w-44">
                <Input label={t.offset} value={offset} onChange={(e) => setOffset(e.target.value)} dir="ltr" />
              </div>
            )}
          </>
        ) : (
          <>
            <Check label={t.bFirst} v={bFirst} set={setBFirst} />
            <Check label={t.italic} v={italic} set={setItalic} />
          </>
        )}
        <div className="w-32">
          <Select label={t.outFormat} value={format} onChange={(v) => setFormat(v as SubFormat)} options={[{ value: "srt", label: "SRT" }, { value: "vtt", label: "WebVTT" }]} />
        </div>
      </Controls>
      <p className="text-xs text-text-tertiary">{mode === "stack" ? t.stackHint : t.appendHint}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <SubInput sub={a} t={t} c={c} label={t.fileA} sample={SAMPLE_SRT} id="merge-a" />
        <SubInput sub={b} t={t} c={c} label={t.fileB} sample={SAMPLE_B} id="merge-b" />
      </div>
      {ok && (
        <Stats>
          <Stat label={t.cues} value={ok.count} />
          {mode === "stack" && <Stat label={t.paired} value={ok.paired} />}
        </Stats>
      )}
      <SubOutput value={ok?.out ?? ""} c={c} filename={outName(a, "-merged", format)} error={res?.error} />
      {(!a.parsed || !b.parsed) && <p className="text-sm text-text-tertiary">{t.needBoth}</p>}
    </div>
  );
}
