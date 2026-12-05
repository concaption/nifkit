"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, Field, Panel, Segmented, type ToolProps } from "./kit";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";
import { PROSE_SAMPLE } from "./_text/samples";
import { round, sentences, words } from "./_text/text";

export default function ParagraphCounter({ t, c }: ToolProps) {
  const [s, setS] = useState(PROSE_SAMPLE);
  const [split, setSplit] = useState<"blank" | "line">("blank");
  const [skipShort, setSkipShort] = useState(false);
  const text = useDeferredValue(s);
  const list = useMemo(() => {
    let ps = (split === "blank" ? text.split(/\n\s*\n/) : text.split(/\n/)).map((x) => x.trim()).filter(Boolean);
    if (skipShort) ps = ps.filter((p) => words(p).length > 3 && !/^#{1,6}\s/.test(p));
    return ps.map((p, i) => ({ i: i + 1, p, w: words(p).length, s: sentences(p).length, ch: [...p].length }));
  }, [text, split, skipShort]);
  const total = list.reduce((a, x) => a + x.w, 0);
  const longest = list.reduce((m, x) => Math.max(m, x.w), 0);
  const shortest = list.length ? Math.min(...list.map((x) => x.w)) : 0;
  return (
    <div className="space-y-4">
      <MiniStats
        className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
        items={[
          [t.paragraphs, list.length.toLocaleString()],
          [t.avgWords, list.length ? round(total / list.length) : 0],
          [t.avgSentences, list.length ? round(list.reduce((a, x) => a + x.s, 0) / list.length) : 0],
          [t.longest, longest, t.wordsUnit],
          [t.shortest, shortest, t.wordsUnit],
          [t.words, total.toLocaleString()],
        ]}
      />
      <div className="panel flex flex-wrap items-end gap-4">
        <Field label={t.splitBy}>
          <Segmented
            label={t.splitBy}
            value={split}
            onChange={setSplit}
            options={[
              { value: "blank", label: t.blankLines },
              { value: "line", label: t.eachLine },
            ]}
          />
        </Field>
        <Check label={t.skipShort} v={skipShort} set={setSkipShort} />
      </div>
      <TextInput value={s} set={setS} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={PROSE_SAMPLE} exampleLabel={t.example} />
      {list.length > 0 && (
        <Panel className="overflow-auto p-0">
          <table className="w-full min-w-[32rem] text-sm">
            <thead className="bg-surface-section text-text-secondary">
              <tr>
                <th className="px-3 py-2 text-start font-medium">#</th>
                <th className="px-3 py-2 text-start font-medium">{t.paragraph}</th>
                <th className="px-3 py-2 text-end font-medium">{t.words}</th>
                <th className="px-3 py-2 text-end font-medium">{t.sentences}</th>
                <th className="px-3 py-2 text-end font-medium">{t.characters}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.i} className="border-t border-border align-top">
                  <td className="px-3 py-2 tabular-nums text-text-muted">{x.i}</td>
                  <td className="max-w-md px-3 py-2 text-text-primary" dir="auto">
                    <span className="line-clamp-2 break-words">{x.p}</span>
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums">
                    <Badge variant={x.w === longest && list.length > 1 ? "warning" : "default"}>{x.w}</Badge>
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums text-text-secondary">{x.s}</td>
                  <td className="px-3 py-2 text-end tabular-nums text-text-secondary">{x.ch}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
