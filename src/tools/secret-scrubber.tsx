"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { CopyButton, DownloadButton, Panel, fmt, type ToolProps } from "./kit";
import { RULES, redact, replacement, sample, scan, type Group, type Hit, type Style } from "./_devdocs/secrets";
import { Chips, LabeledSeg, SplitLayout, ToggleChip } from "./_devdocs/ui";

const GROUPS: Group[] = ["keys", "jwt", "pem", "passwords", "emails", "ips", "entropy"];

export default function SecretScrubber({ t, c }: ToolProps) {
  const [input, setInput] = useState(sample);
  const [on, setOn] = useState<Set<Group>>(new Set(GROUPS));
  const [style, setStyle] = useState<Style>("label");
  const [view, setView] = useState<"found" | "clean">("found");
  const [deferred, setDeferred] = useState(input);

  useEffect(() => {
    if (input.length < 100_000) return setDeferred(input);
    const id = setTimeout(() => setDeferred(input), 250);
    return () => clearTimeout(id);
  }, [input]);

  const hits = useMemo(() => scan(deferred, on), [deferred, on]);
  const clean = useMemo(() => redact(deferred, hits, style), [deferred, hits, style]);
  const byRule = useMemo(() => {
    const m = new Map<string, number>();
    hits.forEach((h) => m.set(h.rule, (m.get(h.rule) ?? 0) + 1));
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [hits]);
  const byGroup = (g: Group) => hits.filter((h) => h.group === g).length;

  const toggle = (g: Group, v: boolean) =>
    setOn((s) => {
      const n = new Set(s);
      if (v) n.add(g);
      else n.delete(g);
      return n;
    });

  const highlighted = useMemo(() => {
    const parts: ReactNode[] = [];
    let at = 0;
    hits.forEach((h: Hit, i) => {
      parts.push(deferred.slice(at, h.start));
      const value = deferred.slice(h.start, h.end);
      parts.push(
        <mark key={i} title={`${t[`r_${h.rule}`] ?? h.rule}: ${replacement(value, h.rule, style)}`} className="rounded-sm bg-semantic-error/15 px-0.5 text-semantic-error underline decoration-dotted underline-offset-2">
          {value}
        </mark>,
      );
      at = h.end;
    });
    parts.push(deferred.slice(at));
    return parts;
  }, [hits, deferred, style, t]);

  const ruleIds = new Set(RULES.map((r) => r.id).concat("entropy"));

  return (
    <SplitLayout
      form={
        <>
          <div className="min-w-0">
            <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-medium text-text-primary" htmlFor="ss-in">
                {t.input}
              </label>
              <div className="flex gap-1.5">
                <Button type="button" size="sm" variant="ghost" onClick={() => setInput(sample())}>
                  {t.example}
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
                  {c.clear}
                </Button>
              </div>
            </div>
            <textarea id="ss-in" rows={14} className="code-field" dir="ltr" spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} placeholder={t.placeholder} />
          </div>
          <Panel className="space-y-4">
            <div>
              <span className="label">{t.detect}</span>
              <div className="flex flex-wrap gap-1.5">
                {GROUPS.map((g) => (
                  <ToggleChip key={g} on={on.has(g)} set={(v) => toggle(g, v)} count={byGroup(g)}>
                    {t[`g_${g}`]}
                  </ToggleChip>
                ))}
              </div>
            </div>
            <Chips
              label={t.replaceWith}
              value={style}
              onChange={setStyle}
              options={[
                { value: "label", label: <span className="font-mono text-xs">[REDACTED:type]</span>, ltr: true },
                { value: "mask", label: <span className="font-mono text-xs">********</span>, ltr: true },
                { value: "partial", label: t.partial },
              ]}
            />
          </Panel>
        </>
      }
      result={
        <>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1" aria-live="polite">
            <span className={cn("text-4xl font-semibold leading-none tabular-nums", hits.length ? "text-semantic-error" : "text-semantic-success")}>{hits.length}</span>
            <span className="text-sm text-text-secondary">{fmt(t.foundLine, { n: byRule.length, lines: deferred ? deferred.split("\n").length : 0 })}</span>
          </div>
          {byRule.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label={t.types}>
              {byRule.map(([rule, n]) => (
                <li key={rule} className="rounded-md border border-border bg-surface-card px-2.5 py-1 text-xs text-text-secondary">
                  {ruleIds.has(rule) ? t[`r_${rule}`] ?? rule : rule} <span className="font-medium text-text-primary tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <LabeledSeg label={t.view} value={view} onChange={setView} options={[{ value: "found", label: t.viewFound }, { value: "clean", label: t.viewClean }]} />
              <div className="flex flex-wrap gap-1.5">
                <DownloadButton data={clean} filename="scrubbed.txt" c={c} />
                <CopyButton text={clean} c={c} variant="primary" />
              </div>
            </div>
            <pre dir="ltr" aria-live="polite" className="max-h-[32rem] min-h-40 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-border bg-surface-section p-4 font-mono text-[13px] leading-5 text-text-primary">
              {view === "found" ? highlighted : clean}
            </pre>
            <p className="text-xs text-text-tertiary">{hits.length ? fmt(t.note, { n: hits.length }) : deferred ? t.none : t.empty}</p>
          </div>
        </>
      }
    />
  );
}
