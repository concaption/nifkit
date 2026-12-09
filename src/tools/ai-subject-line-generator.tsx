"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, ErrorText, Field, fmt, Segmented, useUrlState, type ToolProps } from "./kit";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { parseJsonReply } from "./_tk-ai/gemini";
import { RunBar, useCtrlEnter, useRunner } from "./_tk-ai/ui";
import { Candidate, LengthBadge, type Limit } from "./_tk-ai/write";

type Tone = "professional" | "friendly" | "urgent" | "playful";
const KINDS = ["newsletter", "cold", "promo", "announce", "followup", "event"] as const;
const SUBJ: Limit = { good: 50, max: 70, unit: "chars" };
const PREV: Limit = { good: 90, max: 130, unit: "chars" };
type Item = { subject: string; preview?: string };
const SCHEMA = {
  type: "object",
  properties: { items: { type: "array", items: { type: "object", properties: { subject: { type: "string" }, preview: { type: "string" } }, required: ["subject"] } } },
  required: ["items"],
};

export default function AiSubjectLineGenerator({ t, c }: ToolProps) {
  const ai = useAi({ device: true });
  const run = useRunner(t);
  const [about, setAbout] = useState(t.sample);
  const [kind, setKind] = useState<(typeof KINDS)[number]>("newsletter");
  const [tone, setTone] = useState<Tone>("friendly");
  const [preview, setPreview] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  useUrlState({ q: { value: about, set: setAbout, default: t.sample, maxLen: 600 }, k: { value: kind as string, set: (v: string) => setKind(v as (typeof KINDS)[number]), default: "newsletter", parse: (v: string) => ((KINDS as readonly string[]).includes(v) ? v : null) } });

  async function go() {
    if (!about.trim()) return;
    const r = await run.go((signal) =>
      ai.run({
        system: `You write email subject lines that get opened without sounding like spam. Write 10 varied options for a ${kind === "cold" ? "cold outreach" : kind === "promo" ? "promotional" : kind === "announce" ? "product announcement" : kind === "followup" ? "follow-up" : kind} email in a ${tone} tone. Keep most subjects under 50 characters. No ALL CAPS, no spam trigger words, at most one emoji in the whole list.${preview ? " Give each a preview text (preheader) of 40 to 90 characters that adds to the subject." : ""} Write in the language of the user's description. Reply in JSON.`,
        prompt: about.trim(),
        schema: SCHEMA,
        temperature: 0.9,
        signal,
      }),
    );
    if (r == null) return;
    try {
      const j = parseJsonReply<{ items: Item[] }>(r);
      setItems((j.items ?? []).filter((x) => x && typeof x.subject === "string" && x.subject.trim()));
    } catch {
      run.setErr(t.gErrJson);
    }
  }
  const ref = useCtrlEnter(go);
  const all = items.map((x) => (preview && x.preview ? `${x.subject}\n${x.preview}` : x.subject)).join("\n\n");

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      <Field label={t.about} htmlFor="sl-about" hint={t.aboutHint}>
        <textarea id="sl-about" className="field min-h-20 resize-y [field-sizing:content]" dir="auto" rows={3} value={about} onChange={(e) => setAbout(e.target.value)} placeholder={t.aboutPh} />
      </Field>
      <div className="flex flex-wrap items-end gap-4">
        <Select size="sm" label={t.kind} value={kind} onChange={(v) => setKind(v as (typeof KINDS)[number])} options={KINDS.map((k) => ({ value: k, label: t[`k_${k}`] }))} containerClassName="w-48" />
        <Segmented
          label={t.tone}
          showLabel
          value={tone}
          onChange={setTone}
          options={(["professional", "friendly", "urgent", "playful"] as const).map((v) => ({ value: v, label: t[`tone_${v}`] }))}
        />
        <Check label={t.withPreview} v={preview} set={setPreview} />
      </div>
      <RunBar ai={ai} t={t} label={items.length ? t.again : t.generate} busy={run.busy} disabled={!about.trim()} onRun={go} onStop={run.stop} />
      <ErrorText msg={run.err} />
      {items.length > 0 && (
        <div aria-live="polite">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{fmt(t.count, { n: items.length })}</p>
            <CopyButton text={all} c={c} label={t.copyAll} />
          </div>
          <ul className="space-y-2">
            {items.map((x, i) => (
              <Candidate
                key={i}
                c={c}
                text={x.subject}
                sub={preview ? x.preview : undefined}
                copy={preview && x.preview ? `${x.subject}\n${x.preview}` : x.subject}
                badges={
                  <>
                    <LengthBadge n={[...x.subject].length} l={SUBJ} t={t} />
                    {preview && x.preview && <LengthBadge n={[...x.preview].length} l={PREV} t={t} />}
                  </>
                }
              />
            ))}
          </ul>
          <p className="mt-2 text-xs text-text-tertiary">{t.lenNote}</p>
        </div>
      )}
    </div>
  );
}
