"use client";
import { useDeferredValue, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { NumberField } from "@/components/ui/NumberField";
import { MoreOptions, Panel, Segmented, type ToolProps } from "./kit";
import { PROSE_SAMPLE } from "./_text/samples";
import { TextInput } from "./_text/TextInput";
import { countWords, duration } from "./_text/text";

export default function ReadingTime({ t, c }: ToolProps) {
  const [src, setSrc] = useState<"text" | "count">("text");
  const [s, setS] = useState(PROSE_SAMPLE);
  const [count, setCount] = useState<number | null>(1500);
  const [read, setRead] = useState(238);
  const [speak, setSpeak] = useState(150);
  const [images, setImages] = useState<number | null>(0);
  const text = useDeferredValue(s);
  const n = src === "text" ? countWords(text) : (count ?? 0);
  const imgCount = src === "text" ? (text.match(/!\[[^\]]*\]\([^)]*\)|<img\b/gi) ?? []).length + (images ?? 0) : (images ?? 0);
  // Medium-style: 12 s for the first image, 1 s less for each next one, down to 3 s.
  let imgSec = 0;
  for (let i = 0; i < imgCount; i++) imgSec += Math.max(3, 12 - i);
  const units = { h: t.h, min: t.min, s: t.s };
  const reading = duration(n / read + imgSec / 60, units);
  return (
    <div className="space-y-4">
      {/* One big answer, the rest as quiet secondary numbers. */}
      <Panel className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3" aria-live="polite">
        <div className="min-w-0">
          <div className="text-sm text-text-secondary">{t.readingTime}</div>
          <div className="text-4xl font-semibold tabular-nums tracking-tight text-text-primary sm:text-5xl" dir="ltr">
            {reading}
          </div>
          {imgSec > 0 && <div className="mt-1 text-xs text-text-tertiary">{t.inclImages}</div>}
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {(
            [
              [t.speakingTime, duration(n / speak, units)],
              [t.skimTime, duration(n / 450, units)],
              [t.words, n.toLocaleString()],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-text-secondary">{k}</dt>
              <dd className="font-semibold tabular-nums text-text-primary" dir="ltr">
                {v}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>
      <div className="flex flex-wrap items-end gap-4">
        <Segmented
          label={t.source}
          value={src}
          onChange={setSrc}
          options={[
            { value: "text", label: t.fromText },
            { value: "count", label: t.fromCount },
          ]}
        />
        {src === "count" && (
          <div className="w-40">
            <NumberField label={t.wordCount} value={count} onChange={setCount} min={0} step={100} />
          </div>
        )}
      </div>
      {src === "text" && <TextInput value={s} set={setS} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={PROSE_SAMPLE} exampleLabel={t.example} />}
      <MoreOptions c={c}>
        <div className="grid w-full gap-4 sm:grid-cols-[1fr_1fr_auto]">
          <Slider label={t.readingSpeed} value={read} onChange={setRead} min={100} max={500} step={5} showValue formatValue={(v) => `${v} ${t.wpm}`} />
          <Slider label={t.speakingSpeed} value={speak} onChange={setSpeak} min={80} max={250} step={5} showValue formatValue={(v) => `${v} ${t.wpm}`} />
          <div className="w-32">
            <NumberField label={t.images} value={images} onChange={setImages} min={0} />
          </div>
        </div>
        <p className="text-xs text-text-tertiary">{t.note}</p>
      </MoreOptions>
    </div>
  );
}
