"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, Panel, PaneHeader, fmt, type ToolProps } from "./kit";
import { cn } from "@/lib/utils";
import { VAR_RE } from "./_outreach-2/text";

type Kind = "notePremium" | "noteFree" | "inmail" | "message" | "post" | "comment" | "headline" | "about";
const LIMITS: Record<Kind, number> = { notePremium: 300, noteFree: 200, inmail: 1900, message: 8000, post: 3000, comment: 1250, headline: 220, about: 2600 };
const ORDER: Kind[] = ["notePremium", "noteFree", "inmail", "message", "post", "comment", "headline", "about"];
const SEE_MORE = 210; // characters a feed post shows before "...see more" on desktop (about 140 on phones)

const SAMPLE = `Hi {{first_name}}, saw your post about rebuilding the ops team at {{company}}. We went through the same thing last year and I wrote up what worked. Happy to share it if useful. Would love to connect.`;

export default function LinkedinMessageCounter({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [subject, setSubject] = useState("");
  const [kind, setKind] = useState<Kind>("notePremium");
  const [expand, setExpand] = useState(true);
  const [varLen, setVarLen] = useState<number | null>(10);
  const [name, setName] = useState("Sarah Connor");
  const d = useDeferredValue(text);

  const r = useMemo(() => {
    const vars = [...d.matchAll(VAR_RE)];
    const filled = expand ? d.replace(VAR_RE, "x".repeat(Math.max(0, varLen ?? 0))) : d;
    const units = filled.length; // UTF-16 units: emoji count as 2, as LinkedIn's counters do
    const chars = [...filled].length;
    const words = filled.trim() ? filled.trim().split(/\s+/).length : 0;
    const emoji = (filled.match(/\p{Extended_Pictographic}/gu) ?? []).length;
    const lines = filled ? filled.split("\n").length : 0;
    return { vars: vars.length, units, chars, words, emoji, lines };
  }, [d, expand, varLen]);

  const limit = LIMITS[kind];
  const left = limit - r.units;
  const shown = useMemo(() => d.replace(VAR_RE, (_, n: string, fb?: string) => (/first/i.test(n) ? name.split(" ")[0] : fb ?? `[${n.trim()}]`)), [d, name]);

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.type} options={ORDER.map((k) => ({ value: k, label: fmt(t[`k_${k}`], { n: LIMITS[k].toLocaleString() }) }))} value={kind} onChange={(v) => setKind(v as Kind)} containerClassName="w-full sm:w-72" />
        <Check label={t.expand} v={expand} set={setExpand} />
        {expand && <NumberField label={t.varLen} value={varLen} onChange={setVarLen} min={0} max={60} className="w-32" />}
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          {kind === "inmail" && <Input label={fmt(t.subject, { n: 200 })} value={subject} onChange={(e) => setSubject(e.target.value)} dir="auto" error={subject.length > 200 ? fmt(t.over, { n: subject.length - 200 }) : undefined} />}
          <div>
            <PaneHeader label={t.input} htmlFor="o2-li">
              <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
                {c.clear}
              </Button>
              <CopyButton text={text} c={c} />
            </PaneHeader>
            <textarea id="o2-li" className="code-field min-h-56" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} dir="auto" />
          </div>
          <div aria-live="polite" className="flex flex-wrap items-baseline justify-between gap-2">
            <span className={cn("text-2xl font-semibold tabular-nums", left < 0 ? "text-semantic-error" : left < limit * 0.1 ? "text-semantic-warning" : "text-text-primary")}>
              {r.units.toLocaleString()} / {limit.toLocaleString()}
            </span>
            <span className={cn("text-sm", left < 0 ? "text-semantic-error" : "text-text-secondary")}>{left < 0 ? fmt(t.over, { n: (-left).toLocaleString() }) : fmt(t.left, { n: left.toLocaleString() })}</span>
          </div>
          <p className="text-xs text-text-tertiary">{fmt(t.stats, { words: r.words, lines: r.lines, emoji: r.emoji, vars: r.vars })}</p>
        </div>
        <Panel className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <p className="text-sm font-semibold text-text-primary">{t.preview}</p>
            <div className="w-full sm:w-48">
              <Input label={t.name} value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
            </div>
          </div>
          {kind === "post" ? (
            <div className="rounded-xl border border-border p-3 text-sm leading-6 text-text-primary">
              <p className="whitespace-pre-wrap break-words" dir="auto">
                {[...shown].length > SEE_MORE ? (
                  <>
                    {[...shown].slice(0, SEE_MORE).join("")}
                    <span className="text-text-tertiary">{t.seeMore}</span>
                  </>
                ) : (
                  shown
                )}
              </p>
              <p className="mt-2 text-xs text-text-tertiary">{t.seeMoreNote}</p>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-surface-section p-3">
              {kind === "inmail" && subject && <p className="mb-1 text-sm font-semibold text-text-primary" dir="auto">{subject}</p>}
              <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-ss-sm bg-surface-card px-3 py-2 text-sm leading-6 text-text-primary shadow-xs" dir="auto">
                {left < 0 ? (
                  <>
                    {shown.slice(0, Math.max(0, shown.length + left))}
                    <span className="bg-semantic-error-muted text-semantic-error-muted-foreground">{shown.slice(Math.max(0, shown.length + left))}</span>
                  </>
                ) : (
                  shown || " "
                )}
              </div>
              {left < 0 && <p className="mt-2 text-xs text-semantic-error">{t.cutNote}</p>}
            </div>
          )}
        </Panel>
      </div>
      <Panel>
        <p className="mb-3 text-sm font-semibold text-text-primary">{t.allLimits}</p>
        <ul className="space-y-2.5">
          {ORDER.map((k) => {
            const lim = LIMITS[k];
            const ratio = Math.min(1, r.units / lim);
            const over = r.units > lim;
            return (
              <li key={k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[14rem_minmax(0,1fr)_7rem]">
                <span className={cn("text-sm", k === kind ? "font-semibold text-text-primary" : "text-text-secondary")}>{fmt(t[`k_${k}`], { n: lim.toLocaleString() })}</span>
                <span className="order-3 col-span-2 h-2 overflow-hidden rounded-full bg-surface-section sm:order-none sm:col-span-1">
                  <span className={cn("block h-full rounded-full", over ? "bg-semantic-error" : ratio > 0.9 ? "bg-semantic-warning" : "bg-semantic-success")} style={{ width: `${ratio * 100}%` }} />
                </span>
                <span className={cn("text-end text-sm tabular-nums", over ? "text-semantic-error" : "text-text-tertiary")}>{over ? fmt(t.overShort, { n: (r.units - lim).toLocaleString() }) : fmt(t.leftShort, { n: (lim - r.units).toLocaleString() })}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-text-tertiary">{t.note}</p>
      </Panel>
    </div>
  );
}
