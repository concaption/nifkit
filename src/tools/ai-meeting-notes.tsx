"use client";
import { useMemo, useState } from "react";
import { CopyButton, DownloadButton, ErrorText, Panel, Segmented, TextInput, fmt, type ToolProps } from "./kit";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { parseJsonReply } from "./_tk-ai/gemini";
import { RunBar, useCtrlEnter, useRunner } from "./_tk-ai/ui";

type Notes = {
  title: string;
  summary: string;
  decisions: string[];
  actions: { task: string; owner?: string; due?: string }[];
  questions: string[];
  topics: string[];
};
const SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    decisions: { type: "array", items: { type: "string" } },
    actions: { type: "array", items: { type: "object", properties: { task: { type: "string" }, owner: { type: "string" }, due: { type: "string" } }, required: ["task"] } },
    questions: { type: "array", items: { type: "string" } },
    topics: { type: "array", items: { type: "string" } },
  },
  required: ["title", "summary", "decisions", "actions", "questions", "topics"],
};

/** Strip WebVTT/SRT cue numbers and timestamps so less text is sent and the model reads speech, not timecodes. */
export function cleanTranscript(s: string) {
  return s
    .replace(/^WEBVTT.*$/m, "")
    .replace(/^\d+\s*$/gm, "")
    .replace(/^\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}.*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function toMarkdown(n: Notes, t: Record<string, string>) {
  const L = [`# ${n.title}`, "", `## ${t.summary}`, n.summary, ""];
  if (n.decisions.length) L.push(`## ${t.decisions}`, ...n.decisions.map((d) => `- ${d}`), "");
  if (n.actions.length) L.push(`## ${t.actions}`, ...n.actions.map((a) => `- [ ] ${a.task}${a.owner ? ` (${a.owner})` : ""}${a.due ? ` - ${a.due}` : ""}`), "");
  if (n.questions.length) L.push(`## ${t.questions}`, ...n.questions.map((q) => `- ${q}`), "");
  if (n.topics.length) L.push(`## ${t.topics}`, ...n.topics.map((q) => `- ${q}`), "");
  return L.join("\n");
}
const csvCell = (s = "") => `"${s.replace(/"/g, '""')}"`;

export default function AiMeetingNotes({ t, c }: ToolProps) {
  const ai = useAi({ device: true });
  const run = useRunner(t);
  const [text, setText] = useState(t.sample);
  const [detail, setDetail] = useState<"brief" | "detailed">("brief");
  const [notes, setNotes] = useState<Notes | null>(null);
  const clean = useMemo(() => cleanTranscript(text), [text]);

  async function go() {
    if (!clean) return;
    const r = await run.go((signal) =>
      ai.run({
        system: `You turn meeting transcripts or rough notes into clear minutes. Write a short title, a ${detail === "brief" ? "3 to 4 sentence" : "detailed, one paragraph per main topic"} summary, the decisions that were made, action items (task, owner if named, due date if said, exactly as said), open questions left unresolved, and the main topics. Only include what the transcript supports: never invent owners, dates or decisions. Use empty lists when there are none. Write in the transcript's language. Reply in JSON.`,
        prompt: clean,
        schema: SCHEMA,
        temperature: 0.2,
        signal,
      }),
    );
    if (r == null) return;
    try {
      const j = parseJsonReply<Notes>(r);
      if (!j?.summary) throw new SyntaxError("shape");
      setNotes({ title: j.title || t.untitled, summary: j.summary, decisions: j.decisions ?? [], actions: (j.actions ?? []).filter((a) => a?.task), questions: j.questions ?? [], topics: j.topics ?? [] });
    } catch {
      run.setErr(t.gErrJson);
    }
  }
  const ref = useCtrlEnter(go);
  const md = notes ? toMarkdown(notes, t) : "";
  const csv = notes ? [[t.task, t.owner, t.due].map(csvCell).join(","), ...notes.actions.map((a) => [a.task, a.owner, a.due].map((x) => csvCell(x ?? "")).join(","))].join("\n") : "";

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      <TextInput value={text} set={setText} c={c} label={t.input} openLabel={t.open} placeholder={t.inputPh} accept=".txt,.md,.vtt,.srt,text/*" example={t.sample} exampleLabel={t.example} rows={8} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={t.detail}
          showLabel
          value={detail}
          onChange={setDetail}
          options={[
            { value: "brief", label: t.brief },
            { value: "detailed", label: t.detailed },
          ]}
        />
        <span className="text-xs text-text-tertiary" dir="auto">
          {fmt(t.words, { n: clean ? clean.split(/\s+/).length : 0 })}
        </span>
      </div>
      <RunBar ai={ai} t={t} label={notes ? t.again : t.generate} busy={run.busy} disabled={!clean} onRun={go} onStop={run.stop} />
      <ErrorText msg={run.err} />
      {notes && (
        <Panel className="space-y-4" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="min-w-0 flex-1 text-lg font-semibold text-text-primary" dir="auto">
              {notes.title}
            </h2>
            <div className="flex flex-wrap gap-2">
              {notes.actions.length > 0 && <DownloadButton data={csv} filename="action-items.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />}
              <DownloadButton data={md} filename="meeting-notes.md" type="text/markdown;charset=utf-8" c={c} />
              <CopyButton text={md} c={c} />
            </div>
          </div>
          <Section title={t.summary}>
            <p className="whitespace-pre-line text-sm text-text-secondary">{notes.summary}</p>
          </Section>
          <Section title={t.decisions} empty={!notes.decisions.length} none={t.none}>
            <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
              {notes.decisions.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </Section>
          <Section title={t.actions} empty={!notes.actions.length} none={t.none}>
            <ul className="space-y-1.5 text-sm">
              {notes.actions.map((a, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-text-primary">{a.task}</span>
                  {a.owner && <span className="rounded-md bg-surface-section px-1.5 text-xs text-text-secondary">{a.owner}</span>}
                  {a.due && <span className="text-xs text-text-tertiary">{a.due}</span>}
                </li>
              ))}
            </ul>
          </Section>
          <Section title={t.questions} empty={!notes.questions.length} none={t.none}>
            <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
              {notes.questions.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </Section>
          {notes.topics.length > 0 && (
            <p className="text-xs text-text-tertiary" dir="auto">
              {t.topics}: {notes.topics.join(", ")}
            </p>
          )}
        </Panel>
      )}
    </div>
  );
}

function Section({ title, children, empty, none }: { title: string; children: React.ReactNode; empty?: boolean; none?: string }) {
  return (
    <section dir="auto">
      <h3 className="mb-1 text-sm font-semibold text-text-primary">{title}</h3>
      {empty ? <p className="text-sm text-text-tertiary">{none}</p> : children}
    </section>
  );
}
