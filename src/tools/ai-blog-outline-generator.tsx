"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { CopyButton, DownloadButton, ErrorText, Field, Panel, Segmented, useUrlState, type ToolProps } from "./kit";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { parseJsonReply } from "./_tk-ai/gemini";
import { RunBar, useCtrlEnter, useRunner } from "./_tk-ai/ui";

type Len = "short" | "medium" | "long";
const SECTIONS: Record<Len, string> = { short: "4 or 5", medium: "6 to 8", long: "9 to 12" };
type Outline = { title: string; intro: string; sections: { heading: string; points: string[] }[]; conclusion: string; faq?: string[] };
const SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    intro: { type: "string", description: "One or two sentences on the hook and what the reader will learn" },
    sections: { type: "array", items: { type: "object", properties: { heading: { type: "string" }, points: { type: "array", items: { type: "string" } } }, required: ["heading", "points"] } },
    conclusion: { type: "string" },
    faq: { type: "array", items: { type: "string" } },
  },
  required: ["title", "intro", "sections", "conclusion"],
};

function toMarkdown(o: Outline) {
  const lines = [`# ${o.title}`, "", `_${o.intro}_`, ""];
  for (const s of o.sections) {
    lines.push(`## ${s.heading}`);
    for (const p of s.points ?? []) lines.push(`- ${p}`);
    lines.push("");
  }
  if (o.faq?.length) {
    lines.push("## FAQ");
    for (const q of o.faq) lines.push(`- ${q}`);
    lines.push("");
  }
  lines.push("## Conclusion", o.conclusion, "");
  return lines.join("\n");
}

export default function AiBlogOutlineGenerator({ t, c }: ToolProps) {
  const ai = useAi({ device: true });
  const run = useRunner(t);
  const [topic, setTopic] = useState(t.sample);
  const [audience, setAudience] = useState(t.sampleAudience);
  const [keyword, setKeyword] = useState("");
  const [len, setLen] = useState<Len>("medium");
  const [out, setOut] = useState<Outline | null>(null);
  useUrlState({ q: { value: topic, set: setTopic, default: t.sample, maxLen: 300 } });

  async function go() {
    if (!topic.trim()) return;
    const r = await run.go((signal) =>
      ai.run({
        system: `You plan blog posts. Write an outline with ${SECTIONS[len]} sections. Each section gets a clear H2 heading and 2 to 4 short bullet points of what it covers (facts to include, examples, steps). Order the sections so the post flows. Add up to 4 FAQ questions readers search for. ${keyword.trim() ? `Target keyword: "${keyword.trim()}"; use it in the title and one or two headings. ` : ""}Write in the language of the topic. Reply in JSON.`,
        prompt: `Topic: ${topic.trim()}${audience.trim() ? `\nAudience: ${audience.trim()}` : ""}`,
        schema: SCHEMA,
        temperature: 0.7,
        signal,
      }),
    );
    if (r == null) return;
    try {
      const j = parseJsonReply<Outline>(r);
      if (!j?.title || !Array.isArray(j.sections)) throw new SyntaxError("shape");
      setOut(j);
    } catch {
      run.setErr(t.gErrJson);
    }
  }
  const ref = useCtrlEnter(go);
  const md = out ? toMarkdown(out) : "";

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      <Field label={t.topic} htmlFor="bo-topic">
        <Input id="bo-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t.topicPh} dir="auto" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label={t.audience} value={audience} onChange={(e) => setAudience(e.target.value)} placeholder={t.audiencePh} dir="auto" />
        <Input label={t.keyword} value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder={t.keywordPh} dir="auto" />
      </div>
      <Segmented
        label={t.length}
        showLabel
        value={len}
        onChange={setLen}
        options={[
          { value: "short", label: t.short },
          { value: "medium", label: t.medium },
          { value: "long", label: t.long },
        ]}
      />
      <RunBar ai={ai} t={t} label={out ? t.again : t.generate} busy={run.busy} disabled={!topic.trim()} onRun={go} onStop={run.stop} />
      <ErrorText msg={run.err} />
      {out && (
        <Panel className="space-y-4" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="min-w-0 flex-1 text-lg font-semibold text-text-primary" dir="auto">
              {out.title}
            </h2>
            <div className="flex gap-2">
              <DownloadButton data={md} filename="outline.md" type="text/markdown;charset=utf-8" c={c} />
              <CopyButton text={md} c={c} label={t.copyMd} />
            </div>
          </div>
          <p className="text-sm italic text-text-secondary" dir="auto">
            {out.intro}
          </p>
          <ol className="list-decimal space-y-3 ps-6" dir="auto">
            {out.sections.map((s, i) => (
              <li key={i} className="text-text-primary">
                <p className="font-medium">{s.heading}</p>
                <ul className="mt-1 list-disc space-y-0.5 ps-5 text-sm text-text-secondary">
                  {(s.points ?? []).map((p, k) => (
                    <li key={k}>{p}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          {!!out.faq?.length && (
            <div dir="auto">
              <p className="text-sm font-medium text-text-primary">{t.faq}</p>
              <ul className="mt-1 list-disc space-y-0.5 ps-5 text-sm text-text-secondary">
                {out.faq.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}
          <div dir="auto">
            <p className="text-sm font-medium text-text-primary">{t.conclusion}</p>
            <p className="text-sm text-text-secondary">{out.conclusion}</p>
          </div>
        </Panel>
      )}
    </div>
  );
}
