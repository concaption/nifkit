"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Stat, Stats, fmt, type ToolProps, ChipGroup } from "./kit";
import { SAMPLE_SRT, serialize, shortTime, totalDuration } from "./_subtitles/core";
import { SubInput, SubOutput, outName, useSubText } from "./_subtitles/ui";

const RATES = [
  { value: "23.976", n: 24000 / 1001 },
  { value: "24", n: 24 },
  { value: "25", n: 25 },
  { value: "29.97", n: 30000 / 1001 },
  { value: "30", n: 30 },
  { value: "47.952", n: 48000 / 1001 },
  { value: "48", n: 48 },
  { value: "50", n: 50 },
  { value: "59.94", n: 60000 / 1001 },
  { value: "60", n: 60 },
];
const rate = (v: string) => RATES.find((r) => r.value === v)!.n;

export default function SubtitleFpsConverter({ t, c }: ToolProps) {
  const sub = useSubText();
  const [src, setSrc] = useState("23.976");
  const [dst, setDst] = useState("25");
  const options = RATES.map((r) => ({ value: r.value, label: `${r.value} fps` }));

  const res = useMemo(() => {
    const p = sub.parsed;
    if (!p || !p.cues.length) return null;
    // Same frames played at a different rate: every timestamp scales by source/target.
    const k = rate(src) / rate(dst);
    const cues = p.cues.map((q) => ({ ...q, start: Math.round(q.start * k), end: Math.round(q.end * k) }));
    return { out: serialize(cues, p.format, { ids: true, header: p.header, blocks: p.blocks }), f: p.format, k, before: totalDuration(p.cues), after: totalDuration(cues) };
  }, [sub.parsed, src, dst]);

  const FPS_PRESETS = [
    ["23.976", "25", t.presetPal],
    ["25", "23.976", t.presetFilm],
    ["24", "25", "24 → 25"],
    ["29.97", "23.976", "29.97 → 23.976"],
  ];
  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-40">
          <Select label={t.source} value={src} onChange={setSrc} options={options} />
        </div>
        <div className="w-40">
          <Select label={t.target} value={dst} onChange={setDst} options={options} />
        </div>
        <ChipGroup
          label={`${t.source} → ${t.target}`}
          className="pb-0.5"
          options={FPS_PRESETS.map(([, , l]) => ({ value: l, label: l }))}
          onPick={(l) => {
            const [a, b] = FPS_PRESETS.find((p) => p[2] === l)!;
            setSrc(a);
            setDst(b);
          }}
        />
      </Controls>
      <p className="text-xs text-text-tertiary">{t.hint}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <SubInput sub={sub} t={t} c={c} sample={SAMPLE_SRT} id="fps-in" />
        <SubOutput value={res?.out ?? ""} c={c} filename={outName(sub, `-${dst}fps`, res?.f ?? "srt")} error={sub.parsed && !sub.parsed.cues.length ? t.noCues : null} />
      </div>
      {res && (
        <Stats>
          <Stat label={t.factor} value={<span dir="ltr">× {res.k.toFixed(6)}</span>} />
          <Stat label={t.lengthBefore} value={<span dir="ltr">{shortTime(res.before)}</span>} />
          <Stat label={t.lengthAfter} value={<span dir="ltr">{shortTime(res.after)}</span>} hint={fmt(t.diff, { d: ((res.after - res.before) / 1000).toFixed(1) })} />
        </Stats>
      )}
    </div>
  );
}
