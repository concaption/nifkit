"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { ChipGroup, CopyButton, ErrorText, Field, fmt, useUrlState, type ToolProps } from "./kit";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { parseJsonReply } from "./_tk-ai/gemini";
import { RunBar, useCtrlEnter, useRunner } from "./_tk-ai/ui";
import { Candidate, LengthBadge, type Limit } from "./_tk-ai/write";

const STYLES = ["mixed", "howto", "list", "question", "curiosity", "benefit", "news"] as const;
type Style = (typeof STYLES)[number];
const STYLE_HINT: Record<Style, string> = {
  mixed: "a mix of styles (how-to, numbered list, question, benefit, curiosity)",
  howto: "how-to headlines",
  list: "numbered list headlines",
  question: "question headlines",
  curiosity: "curiosity-gap headlines that stay honest (no clickbait)",
  benefit: "headlines that lead with the reader's benefit",
  news: "plain news-style headlines",
};
const LEN: Limit = { good: 65, max: 90, unit: "chars" };
const SCHEMA = { type: "object", properties: { items: { type: "array", items: { type: "string" } } }, required: ["items"] };

export default function AiHeadlineGenerator({ t, c }: ToolProps) {
  const ai = useAi({ device: true });
  const run = useRunner(t);
  const [topic, setTopic] = useState(t.sample);
  const [keyword, setKeyword] = useState("");
  const [style, setStyle] = useState<Style>("mixed");
  const [items, setItems] = useState<string[]>([]);
  useUrlState({ q: { value: topic, set: setTopic, default: t.sample, maxLen: 600 }, s: { value: style as string, set: (v: string) => setStyle(v as Style), default: "mixed", parse: (v: string) => ((STYLES as readonly string[]).includes(v) ? v : null) } });

  async function go() {
    if (!topic.trim()) return;
    const r = await run.go((signal) =>
      ai.run({
        system: `You write headlines for articles, blog posts, landing pages and videos. Write 10 strong, specific ${STYLE_HINT[style]}. Most should be 40 to 65 characters. No ALL CAPS, no exclamation marks, no clickbait. ${keyword.trim() ? `Include the phrase "${keyword.trim()}" naturally in most of them. ` : ""}Write in the language of the user's description. Reply in JSON.`,
        prompt: topic.trim(),
        schema: SCHEMA,
        temperature: 0.9,
        signal,
      }),
    );
    if (r == null) return;
    try {
      setItems((parseJsonReply<{ items: string[] }>(r).items ?? []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()));
    } catch {
      run.setErr(t.gErrJson);
    }
  }
  const ref = useCtrlEnter(go);

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      <Field label={t.topic} htmlFor="hl-topic" hint={t.topicHint}>
        <textarea id="hl-topic" className="field min-h-20 resize-y [field-sizing:content]" dir="auto" rows={3} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t.topicPh} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Input label={t.keyword} value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder={t.keywordPh} dir="auto" />
        <ChipGroup size="sm" label={t.style} showLabel value={style} onChange={setStyle} options={STYLES.map((s) => ({ value: s, label: t[`st_${s}`] }))} />
      </div>
      <RunBar ai={ai} t={t} label={items.length ? t.again : t.generate} busy={run.busy} disabled={!topic.trim()} onRun={go} onStop={run.stop} />
      <ErrorText msg={run.err} />
      {items.length > 0 && (
        <div aria-live="polite">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{fmt(t.count, { n: items.length })}</p>
            <CopyButton text={items.join("\n")} c={c} label={t.copyAll} />
          </div>
          <ul className="space-y-2">
            {items.map((x, i) => (
              <Candidate key={i} c={c} text={x} badges={<LengthBadge n={[...x].length} l={LEN} t={t} />} />
            ))}
          </ul>
          <p className="mt-2 text-xs text-text-tertiary">{t.lenNote}</p>
        </div>
      )}
    </div>
  );
}
