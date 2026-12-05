"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Segmented, type ToolProps } from "./kit";
import { SAMPLE_SRT, formatTime, parseTime, serialize, sortCues, type Cue, type SubFormat } from "./_subtitles/core";
import { SubInput, SubOutput, outName, useSubText } from "./_subtitles/ui";

type Dir = "toJson" | "fromJson";
type TimeFmt = "ms" | "s" | "stamp";

const SAMPLE_JSON = `[
  { "start": 1.0, "end": 3.2, "text": "Welcome back to the channel." },
  { "start": 3.5, "end": 6.0, "text": "Today we build a bookshelf\\nfrom a single sheet of plywood." },
  { "start": 6.4, "end": 9.1, "text": "Let's get started." }
]
`;

const pick = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};

/** Reads arrays of cue objects in common shapes (ours, Whisper "segments", YouTube "events", {cues: []}). */
function fromJson(src: string, numbersAre: "s" | "ms"): Cue[] {
  let data: unknown = JSON.parse(src);
  if (data && !Array.isArray(data) && typeof data === "object") {
    const o = data as Record<string, unknown>;
    data = pick(o, ["cues", "segments", "subtitles", "captions", "events", "items", "results"]);
  }
  if (!Array.isArray(data)) throw new Error("array");
  const toMs = (v: unknown): number => {
    if (typeof v === "number") return Math.round(numbersAre === "s" ? v * 1000 : v);
    if (typeof v === "string") {
      if (/^\d+(\.\d+)?$/.test(v.trim())) return toMs(parseFloat(v));
      return parseTime(v);
    }
    return NaN;
  };
  const out: Cue[] = [];
  data.forEach((raw, i) => {
    if (!raw || typeof raw !== "object") throw new Error(`item ${i + 1}`);
    const o = raw as Record<string, unknown>;
    let start = toMs(pick(o, ["start", "startTime", "start_time", "begin", "from", "in", "tStartMs"]));
    let end = toMs(pick(o, ["end", "endTime", "end_time", "stop", "to", "out"]));
    if (o.tStartMs !== undefined) start = Number(o.tStartMs);
    if (isNaN(end) && o.dDurationMs !== undefined) end = start + Number(o.dDurationMs);
    if (isNaN(end) && typeof o.duration === "number") end = start + toMs(o.duration);
    let text = pick(o, ["text", "content", "caption", "line", "body", "segs"]);
    if (Array.isArray(text)) text = text.map((s) => (typeof s === "string" ? s : (s as { utf8?: string })?.utf8 ?? "")).join("");
    if (isNaN(start) || isNaN(end)) throw new Error(`item ${i + 1}`);
    const tx = String(text ?? "").trim();
    if (tx) out.push({ start, end, text: tx });
  });
  return sortCues(out);
}

export default function SrtJsonConverter({ t, c }: ToolProps) {
  const sub = useSubText();
  const [dir, setDir] = useState<Dir>("toJson");
  const [timeFmt, setTimeFmt] = useState<TimeFmt>("s");
  const [index, setIndex] = useState(true);
  const [pretty, setPretty] = useState(true);
  const [numbersAre, setNumbersAre] = useState<"s" | "ms">("s");
  const [outFmt, setOutFmt] = useState<SubFormat>("srt");

  const res = useMemo(() => {
    if (!sub.text.trim()) return null;
    try {
      if (dir === "toJson") {
        const p = sub.parsed;
        if (!p || !p.cues.length) return { error: t.noCues };
        const tv = (ms: number) => (timeFmt === "ms" ? ms : timeFmt === "s" ? ms / 1000 : formatTime(ms, "srt"));
        const arr = p.cues.map((q, i) => ({ ...(index ? { index: i + 1 } : {}), start: tv(q.start), end: tv(q.end), text: q.text }));
        return { out: JSON.stringify(arr, null, pretty ? 2 : undefined) + "\n", ext: "json" };
      }
      const cues = fromJson(sub.text, numbersAre);
      if (!cues.length) return { error: t.noCues };
      return { out: serialize(cues, outFmt), ext: outFmt };
    } catch (e) {
      return { error: dir === "fromJson" ? `${t.badJson} ${e instanceof Error ? e.message : ""}` : t.noCues };
    }
  }, [sub.text, sub.parsed, dir, timeFmt, index, pretty, numbersAre, outFmt, t]);

  const ok = res && res.out !== undefined ? (res as Required<NonNullable<typeof res>>) : null;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.direction}
          showLabel
          value={dir}
          onChange={setDir}
          options={[
            { value: "toJson", label: t.toJson },
            { value: "fromJson", label: t.fromJson },
          ]}
        />
        {dir === "toJson" ? (
          <>
            <Segmented
              label={t.timeFormat}
              showLabel
              value={timeFmt}
              onChange={setTimeFmt}
              options={[
                { value: "s", label: t.seconds },
                { value: "ms", label: t.millis },
                { value: "stamp", label: "00:00:01,000" },
              ]}
            />
            <Check label={t.includeIndex} v={index} set={setIndex} />
            <Check label={t.pretty} v={pretty} set={setPretty} />
          </>
        ) : (
          <>
            <Segmented
              label={t.numbersAre}
              showLabel
              value={numbersAre}
              onChange={setNumbersAre}
              options={[
                { value: "s", label: t.seconds },
                { value: "ms", label: t.millis },
              ]}
            />
            <Segmented
              label={t.outFormat}
              showLabel
              value={outFmt}
              onChange={setOutFmt}
              options={[
                { value: "srt", label: "SRT" },
                { value: "vtt", label: "WebVTT" },
              ]}
            />
          </>
        )}
      </Controls>
      {dir === "fromJson" && <p className="text-xs text-text-tertiary">{t.jsonHint}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <SubInput sub={sub} t={t} c={c} label={dir === "toJson" ? t.inSubs : t.inJson} sample={dir === "toJson" ? SAMPLE_SRT : SAMPLE_JSON} id="json-in" accept={dir === "toJson" ? undefined : ".json,application/json,.txt"} showInfo={dir === "toJson"} />
        <SubOutput value={ok?.out ?? ""} c={c} filename={outName(sub, "", ok?.ext ?? (dir === "toJson" ? "json" : outFmt))} error={res?.error} />
      </div>
    </div>
  );
}
