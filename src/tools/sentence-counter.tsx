"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Check, Panel, fmt, type ToolProps } from "./kit";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";
import { PROSE_SAMPLE } from "./_text/samples";
import { easeLabelKey, readability, round, sentences, countWords } from "./_text/text";

export default function SentenceCounter({ t, c }: ToolProps) {
  const [s, setS] = useState(PROSE_SAMPLE);
  const [long, setLong] = useState<number | null>(25);
  const [onlyLong, setOnlyLong] = useState(false);
  const text = useDeferredValue(s);
  const list = useMemo(() => sentences(text).map((x, i) => ({ i: i + 1, s: x, n: countWords(x) })), [text]);
  const read = useMemo(() => readability(text), [text]);
  const total = list.reduce((a, x) => a + x.n, 0);
  const lim = long ?? 25;
  const longCount = list.filter((x) => x.n > lim).length;
  const longest = list.reduce((m, x) => (x.n > m ? x.n : m), 0);
  const shortest = list.length ? list.reduce((m, x) => (x.n < m ? x.n : m), Infinity) : 0;
  const shown = onlyLong ? list.filter((x) => x.n > lim) : list;
  return (
    <div className="space-y-4">
      <MiniStats
        items={[
          [t.sentences, list.length.toLocaleString()],
          [t.avgLength, list.length ? round(total / list.length) : 0, t.wordsUnit],
          [t.longest, longest, t.wordsUnit],
          [t.shortest, shortest, t.wordsUnit],
          [t.longSentences, longCount, fmt(t.overN, { n: lim })],
          [t.questions, list.filter((x) => /[?？]\s*["'”’)]*$/.test(x.s)).length],
          [t.exclamations, list.filter((x) => /[!！]\s*["'”’)]*$/.test(x.s)).length],
          [t.flesch, read ? round(read.ease) : "-", read ? t[easeLabelKey(read.ease)] : undefined],
        ]}
      />
      <TextInput value={s} set={setS} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={PROSE_SAMPLE} exampleLabel={t.example} />
      {list.length > 0 && (
        <Panel>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-sm font-medium text-text-primary">{t.list}</h2>
            <div className="flex items-end gap-3">
              <div className="w-32">
                <NumberField label={t.longThreshold} value={long} onChange={setLong} min={5} max={100} />
              </div>
              <Check label={t.onlyLong} v={onlyLong} set={setOnlyLong} />
            </div>
          </div>
          <ol className="max-h-[60vh] space-y-1 overflow-auto">
            {shown.map((x) => (
              <li key={x.i} className={cn("flex items-start gap-3 rounded-lg px-2 py-1.5 text-sm", x.n > lim && "bg-semantic-warning/10")}>
                <span className="w-8 shrink-0 text-end tabular-nums text-text-muted">{x.i}</span>
                <span className="min-w-0 flex-1 break-words text-text-primary" dir="auto">
                  {x.s}
                </span>
                <Badge variant={x.n > lim ? "warning" : "default"}>{x.n}</Badge>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-text-tertiary">{t.note}</p>
        </Panel>
      )}
    </div>
  );
}
