"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { SAMPLE_SRT, parseTime, serialize, shortTime, type Cue, type SubFormat } from "./_subtitles/core";
import { SubInput, SubOutput, outName, useSubText } from "./_subtitles/ui";

type Mode = "offset" | "sync";

/** "+2.5", "-1:02.3", "-00:00:01,200" -> ms. Plain numbers are seconds. */
function parseOffset(s: string): number {
  const v = s.trim();
  if (!v) return 0;
  const sign = v.startsWith("-") ? -1 : 1;
  const body = v.replace(/^[+-]\s*/, "");
  if (/^\d+(?:[.,]\d+)?$/.test(body)) return sign * Math.round(parseFloat(body.replace(",", ".")) * 1000);
  const ms = parseTime(body);
  return isNaN(ms) ? NaN : sign * ms;
}

function clip(text: string) {
  const one = text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  return one.length > 48 ? one.slice(0, 47) + "…" : one;
}

export default function SubtitleShifter({ t, c }: ToolProps) {
  const sub = useSubText();
  const [mode, setMode] = useState<Mode>("offset");
  const [offset, setOffset] = useState("1.5");
  const [fromCue, setFromCue] = useState<number | null>(1);
  const [aIdx, setAIdx] = useState("0");
  const [bIdx, setBIdx] = useState("");
  const [aTime, setATime] = useState("");
  const [bTime, setBTime] = useState("");
  const [format, setFormat] = useState<"same" | SubFormat>("same");

  const cues = sub.parsed?.cues ?? [];
  const cueOptions = cues.map((q, i) => ({ value: String(i), label: `#${i + 1} ${shortTime(q.start)} ${clip(q.text)}` }));
  const bIndex = bIdx === "" ? cues.length - 1 : +bIdx;

  const res = useMemo(() => {
    const p = sub.parsed;
    if (!p || !p.cues.length) return null;
    let map: (ms: number) => number;
    let desc = "";
    if (mode === "offset") {
      const d = parseOffset(offset);
      if (isNaN(d)) return { error: t.badOffset };
      const from = Math.max(1, fromCue ?? 1) - 1;
      const pivot = p.cues[Math.min(from, p.cues.length - 1)].start;
      map = (ms) => (ms >= pivot ? ms + d : ms);
      desc = fmt(t.descOffset, { d: (d >= 0 ? "+" : "") + (d / 1000).toFixed(3) });
    } else {
      const a = p.cues[+aIdx],
        b = p.cues[bIndex];
      const ta = parseTime(aTime),
        tb = parseTime(bTime);
      if (!a || !b || isNaN(ta) || isNaN(tb)) return { error: t.syncNeed };
      if (a.start === b.start) return { error: t.syncSame };
      const k = (tb - ta) / (b.start - a.start);
      if (k <= 0) return { error: t.syncOrder };
      map = (ms) => ta + (ms - a.start) * k;
      desc = fmt(t.descSync, { k: k.toFixed(5), d: ((ta - a.start * k) / 1000).toFixed(3) });
    }
    let clipped = 0;
    const out: Cue[] = [];
    for (const q of p.cues) {
      const s = Math.round(map(q.start)),
        e = Math.round(map(q.end));
      if (e <= 0) {
        clipped++;
        continue;
      }
      out.push({ ...q, start: Math.max(0, s), end: e });
    }
    const f = format === "same" ? p.format : format;
    return { out: serialize(out, f, { ids: true, header: p.header, blocks: p.blocks }), f, clipped, desc, first: out[0]?.start ?? 0 };
  }, [sub.parsed, mode, offset, fromCue, aIdx, bIndex, aTime, bTime, format, t]);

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
            { value: "offset", label: t.modeOffset },
            { value: "sync", label: t.modeSync },
          ]}
        />
        {mode === "offset" ? (
          <>
            <div className="w-44">
              <Input label={t.offset} value={offset} onChange={(e) => setOffset(e.target.value)} dir="ltr" inputMode="decimal" placeholder="-2.5" />
            </div>
            <div className="w-36">
              <NumberField label={t.fromCue} value={fromCue} onChange={setFromCue} min={1} max={Math.max(1, cues.length)} step={1} />
            </div>
          </>
        ) : null}
        <div className="w-36">
          <Select
            label={t.outFormat}
            value={format}
            onChange={(v) => setFormat(v as "same" | SubFormat)}
            options={[
              { value: "same", label: t.sameFormat },
              { value: "srt", label: "SRT" },
              { value: "vtt", label: "WebVTT" },
            ]}
          />
        </div>
      </Controls>
      {mode === "offset" && <p className="text-xs text-text-tertiary">{t.offsetHint}</p>}
      {mode === "sync" && (
        <div className="panel space-y-3">
          <p className="text-sm text-text-secondary">{t.syncHint}</p>
          {cues.length < 2 ? (
            <p className="text-sm text-text-tertiary">{t.syncNeedCues}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Select label={t.pointA} value={aIdx} onChange={setAIdx} options={cueOptions} searchable />
                <Field label={fmt(t.shouldStart, { now: shortTime(cues[+aIdx]?.start ?? 0) })} htmlFor="sync-a">
                  <input id="sync-a" className="field" dir="ltr" value={aTime} onChange={(e) => setATime(e.target.value)} placeholder="00:00:05,200" />
                </Field>
              </div>
              <div className="space-y-2">
                <Select label={t.pointB} value={String(bIndex)} onChange={setBIdx} options={cueOptions} searchable />
                <Field label={fmt(t.shouldStart, { now: shortTime(cues[bIndex]?.start ?? 0) })} htmlFor="sync-b">
                  <input id="sync-b" className="field" dir="ltr" value={bTime} onChange={(e) => setBTime(e.target.value)} placeholder="01:32:10,000" />
                </Field>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <SubInput sub={sub} t={t} c={c} sample={SAMPLE_SRT} id="shift-in" />
        <SubOutput value={ok?.out ?? ""} c={c} filename={outName(sub, "-shifted", ok?.f ?? "srt")} error={res?.error ?? (sub.parsed && !cues.length ? t.noCues : null)} />
      </div>
      {ok && (
        <Stats>
          <Stat label={t.statChange} value={<span dir="ltr">{ok.desc}</span>} />
          <Stat label={t.statFirst} value={<span dir="ltr">{shortTime(ok.first)}</span>} />
          <Stat label={t.statDropped} value={ok.clipped} hint={ok.clipped ? t.droppedHint : undefined} />
        </Stats>
      )}
    </div>
  );
}
