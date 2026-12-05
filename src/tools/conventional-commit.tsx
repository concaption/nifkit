"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, Field, Segmented, type ToolProps } from "./kit";
import { GenLayout, KVEditor } from "./_developer-2/ui";
import type { KV } from "./_developer-2/request";

const TYPES = ["feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert"];

function wrap(text: string, width: number) {
  return text
    .split("\n")
    .map((line) => {
      if (line.length <= width || /^\s*([-*]|\d+\.)?\s*$/.test(line) || /^\s{4}/.test(line)) return line;
      const words = line.split(" ");
      const out: string[] = [];
      let cur = "";
      for (const w of words) {
        if (cur && (cur + " " + w).length > width) {
          out.push(cur);
          cur = /^\s*[-*] /.test(line) ? "  " + w : w;
        } else cur = cur ? cur + " " + w : w;
      }
      if (cur) out.push(cur);
      return out.join("\n");
    })
    .join("\n");
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export default function ConventionalCommit({ t, c }: ToolProps) {
  const [type, setType] = useState("feat");
  const [scope, setScope] = useState("auth");
  const [subject, setSubject] = useState("add password reset by email");
  const [body, setBody] = useState("Users can request a reset link from the sign-in page. The link expires after 30 minutes.");
  const [breaking, setBreaking] = useState(false);
  const [breakingText, setBreakingText] = useState("");
  const [footers, setFooters] = useState<KV[]>([{ key: "Refs", value: "#123", on: true }]);
  const [doWrap, setDoWrap] = useState(true);
  const [cmdStyle, setCmdStyle] = useState<"m" | "heredoc">("m");

  const header = `${type}${scope.trim() ? `(${scope.trim()})` : ""}${breaking ? "!" : ""}: ${subject.trim()}`;
  const foot = footers.filter((f) => f.on && f.key.trim() && f.value.trim()).map((f) => `${f.key.trim()}${f.key.trim() === "Refs" || f.key.trim() === "Closes" || f.key.trim() === "Fixes" ? " " : ": "}${f.value.trim()}`);
  if (breaking && breakingText.trim()) foot.unshift(`BREAKING CHANGE: ${breakingText.trim()}`);
  const bodyOut = doWrap ? wrap(body.trim(), 72) : body.trim();
  const msg = [header, bodyOut, foot.join("\n")].filter(Boolean).join("\n\n");
  const cmd = cmdStyle === "m" ? ["git commit", shq(header), bodyOut && shq(bodyOut), foot.length && shq(foot.join("\n"))].filter(Boolean).join(" -m ") : `git commit -F - <<'EOF'\n${msg}\nEOF`;

  const warns: string[] = [];
  if (!subject.trim()) warns.push(t.wSubject);
  if (header.length > 72) warns.push(t.wLong.replace("{n}", String(header.length)));
  if (/^[A-Z]/.test(subject.trim())) warns.push(t.wCase);
  if (/\.$/.test(subject.trim())) warns.push(t.wPeriod);
  if (/^(added|fixed|updated|removed|changed)\b/i.test(subject.trim())) warns.push(t.wMood);
  if (scope && !/^[\w.,/-]+$/.test(scope.trim())) warns.push(t.wScope);

  return (
    <GenLayout
      form={
        <>
          <Controls>
            <div className="w-40">
              <Select label={t.type} value={type} onChange={setType} options={TYPES.map((x) => ({ value: x, label: x, description: t[`d_${x}`] }))} />
            </div>
            <Field label={t.scope} className="w-40">
              <input className="field font-mono text-[13px]" dir="ltr" value={scope} onChange={(e) => setScope(e.target.value)} placeholder="api" />
            </Field>
            <Field label={t.subject} className="min-w-[14rem] flex-1" hint={`${header.length} / 72`}>
              <input className="field" dir="auto" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t.subjectPh} />
            </Field>
          </Controls>
          <p className="text-xs text-text-tertiary">{t[`d_${type}`]}</p>
          <div className="panel space-y-4">
            <Field label={t.body} htmlFor="cc-body">
              <textarea id="cc-body" className="field min-h-28 resize-y" dir="auto" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t.bodyPh} />
            </Field>
            <Check label={t.wrap} v={doWrap} set={setDoWrap} />
            <Check label={t.breaking} v={breaking} set={setBreaking} />
            {breaking && (
              <Field label={t.breakingText}>
                <input className="field" dir="auto" value={breakingText} onChange={(e) => setBreakingText(e.target.value)} placeholder={t.breakingPh} />
              </Field>
            )}
            <div>
              <span className="label">{t.footers}</span>
              <KVEditor rows={footers} set={setFooters} t={t} keyPlaceholder="Co-authored-by" valuePlaceholder="Name <email@example.com>" />
            </div>
          </div>
          {warns.length > 0 && (
            <ul className="space-y-1 text-xs text-semantic-warning">
              {warns.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </>
      }
      code={
        <div className="space-y-4" aria-live="polite">
          <div className="min-w-0">
            <div className="mb-2 flex min-h-8 items-center justify-between">
              <span className="text-sm font-medium text-text-primary">{t.message}</span>
              <CopyButton text={msg} c={c} variant="primary" />
            </div>
            <pre dir="auto" className="overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-surface-section p-4 font-mono text-[13px] leading-5 text-text-primary">{msg}</pre>
          </div>
          <div className="min-w-0">
            <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
              <Segmented label={t.command} value={cmdStyle} onChange={setCmdStyle} options={[{ value: "m", label: "git commit -m" }, { value: "heredoc", label: "heredoc" }]} />
              <CopyButton text={cmd} c={c} />
            </div>
            <pre dir="ltr" className="overflow-auto whitespace-pre-wrap break-all rounded-xl border border-border bg-surface-section p-4 font-mono text-[13px] leading-5 text-text-primary">{cmd}</pre>
          </div>
        </div>
      }
    />
  );
}
