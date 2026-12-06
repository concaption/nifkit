"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, fmt, Output, Panel, PaneHeader, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { findSpans, redact, RULE_IDS, type RuleId, type Span, type Style } from "./_debug/redact";

const SAMPLE = `2026-12-05 10:00:01.210 INFO  [http-1] c.a.Signup - New user jane.doe@example.com from 203.0.113.7 phone +1 415-555-0132
2026-12-05 10:00:01.480 DEBUG [http-1] c.a.Http - Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NSIsInJvbGUiOiJhZG1pbiJ9.Gm5aV1x6mVXf0x2tQq8l
2026-12-05 10:00:02.004 INFO  [pay-2] c.a.Billing - Charging card 4111 1111 1111 1111 for order 9921
2026-12-05 10:00:02.311 WARN  [pay-2] c.a.Billing - Retry with api_key=${"sk_" + "live_"}EXAMPLE000000000000000000 session=550e8400-e29b-41d4-a716-446655440000
2026-12-05 10:00:03.902 ERROR [db-1] c.a.Db - Cannot connect to postgres://app:Pa55w0rd!@10.0.4.12:5432/shop (client 2001:db8::7)`;

export default function LogRedactor({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [on, setOn] = useState<Set<RuleId>>(new Set(["email", "card", "phone", "ipv4", "ipv6", "jwt", "bearer", "secret", "urlcred", "iban"]));
  const [style, setStyle] = useState<Style>("label");
  const [custom, setCustom] = useState("");
  const text = useDeferredValue(log.text);
  const dc = useDeferredValue(custom);

  const spans = useMemo(() => {
    const base = findSpans(text, on);
    const terms = dc
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!terms.length) return base;
    const extra: Span[] = [];
    for (const term of terms) {
      let re: RegExp;
      try {
        re = /^\/.+\/[gimsuy]*$/.test(term) ? new RegExp(term.replace(/^\/(.+)\/([a-z]*)$/, "$1"), `${term.replace(/^\/.+\/([a-z]*)$/, "$1").replace("g", "")}g`) : new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      } catch {
        continue;
      }
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        if (!m[0]) {
          re.lastIndex++;
          continue;
        }
        extra.push({ start: m.index, end: m.index + m[0].length, rule: "secret", value: m[0] });
      }
    }
    const merged = [...base, ...extra].sort((a, b) => a.start - b.start || b.end - a.end);
    const out: Span[] = [];
    for (const s of merged) if (!out.length || s.start >= out[out.length - 1].end) out.push(s);
    return out;
  }, [text, on, dc]);

  const counts = useMemo(() => {
    const m = new Map<RuleId, number>();
    for (const s of spans) m.set(s.rule, (m.get(s.rule) ?? 0) + 1);
    return m;
  }, [spans]);
  const result = useMemo(() => redact(text, spans, style), [text, spans, style]);
  const lines = useMemo(() => new Set(spans.map((s) => text.slice(0, s.start).split("\n").length)).size, [spans, text]);

  // preview: first 4000 chars with highlights
  const preview = useMemo(() => {
    const lim = 4000;
    const parts: { s: string; rule?: RuleId }[] = [];
    let last = 0;
    for (const s of spans) {
      if (s.start >= lim) break;
      parts.push({ s: text.slice(last, s.start) }, { s: text.slice(s.start, s.end), rule: s.rule });
      last = s.end;
    }
    parts.push({ s: text.slice(last, Math.max(last, lim)) });
    return parts;
  }, [spans, text]);

  const toggle = (r: RuleId) => {
    const n = new Set(on);
    if (n.has(r)) n.delete(r);
    else n.add(r);
    setOn(n);
  };

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".log,.txt,.json,.jsonl,.csv,.out,.gz,text/plain" placeholder={t.placeholder} sample={SAMPLE} sampleLabel={t.sample} />
      <Panel className="space-y-3">
        <PaneHeader label={t.what} />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {RULE_IDS.map((r) => (
            <div key={r} className="flex items-center justify-between gap-2">
              <Check label={t[`rule_${r}`]} v={on.has(r)} set={() => toggle(r)} />
              {text && on.has(r) && <Badge variant={counts.get(r) ? "warning" : "default"}>{counts.get(r) ?? 0}</Badge>}
            </div>
          ))}
        </div>
        <Input label={t.custom} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={t.customPh} dir="ltr" />
      </Panel>
      <Controls>
        <Segmented
          label={t.style}
          showLabel
          value={style}
          onChange={setStyle}
          options={[
            { value: "label", label: t.style_label },
            { value: "partial", label: t.style_partial },
            { value: "pseudonym", label: t.style_pseudonym },
            { value: "stars", label: t.style_stars },
          ]}
        />
      </Controls>
      {text && (
        <>
          <Stats>
            <Stat label={t.found} value={spans.length} />
            <Stat label={t.lines} value={lines} />
            <Stat label={t.types} value={counts.size} />
          </Stats>
          {spans.length > 0 && (
            <div className="space-y-2">
              <PaneHeader label={t.preview} />
              <Panel className="max-h-72 overflow-auto">
                <pre dir="ltr" className="whitespace-pre-wrap break-words font-mono text-[12px] text-text-primary">
                  {preview.map((p, i) =>
                    p.rule ? (
                      <mark key={i} title={t[`rule_${p.rule}`]} className="rounded-sm bg-semantic-warning-muted px-0.5 text-text-primary">
                        {p.s}
                      </mark>
                    ) : (
                      <span key={i}>{p.s}</span>
                    ),
                  )}
                </pre>
              </Panel>
            </div>
          )}
          <Output value={result} c={c} label={t.result} filename={log.file ? `${log.file.name.replace(/\.gz$/, "")}.redacted.log` : "redacted.log"} rows={10} />
          <p className="text-xs text-text-tertiary">{fmt(t.note, {})}</p>
        </>
      )}
    </div>
  );
}
