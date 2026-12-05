"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/utils";
import { Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { PLATFORMS, URL_RE, findHashtags, findMentions, graphemes, measure } from "./_social/text";

export default function SocialCharacterCounter({ t, c }: ToolProps) {
  const [text, setText] = useState(t.example ?? "");
  const stats = useMemo(() => {
    const g = graphemes(text);
    return {
      chars: g.length,
      units: text.length,
      words: (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) ?? []).length,
      lines: text ? text.split("\n").length : 0,
      hashtags: findHashtags(text).length,
      mentions: findMentions(text).length,
      links: (text.match(URL_RE) ?? []).length,
      emoji: g.filter((x) => /\p{Extended_Pictographic}/u.test(x)).length,
    };
  }, [text]);

  return (
    <div className="space-y-4">
      <Panel>
        <PaneHeader label={t.inputLabel} htmlFor="scc-input">
          <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <Textarea id="scc-input" value={text} onChange={(e) => setText(e.target.value)} rows={8} dir="auto" placeholder={t.placeholder} />
      </Panel>

      <Stats>
        <Stat label={t.statChars} value={stats.chars} />
        <Stat label={t.statWords} value={stats.words} />
        <Stat label={t.statLines} value={stats.lines} />
        <Stat label={t.statEmoji} value={stats.emoji} />
        <Stat label={t.statHashtags} value={stats.hashtags} />
        <Stat label={t.statMentions} value={stats.mentions} />
        <Stat label={t.statLinks} value={stats.links} />
        <Stat label={t.statUnits} value={stats.units} hint={t.statUnitsHint} />
      </Stats>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {PLATFORMS.map((p) => {
          const n = measure(text, p.how);
          const pct = Math.min(100, (n / p.limit) * 100);
          const over = n > p.limit;
          const near = !over && n >= p.limit * 0.9;
          return (
            <div key={p.id} className="rounded-2xl border border-border bg-surface-card p-4 shadow-xs">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-text-primary">
                  {p.name} <span className="text-text-tertiary">{t[p.key]}</span>
                </p>
                <p className={cn("text-sm tabular-nums", over ? "text-semantic-error" : near ? "text-semantic-warning" : "text-text-secondary")} dir="ltr">
                  {n.toLocaleString()} / {p.limit.toLocaleString()}
                </p>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuenow={n} aria-valuemin={0} aria-valuemax={p.limit} aria-label={`${p.name} ${t[p.key]}`}>
                <div className={cn("h-full rounded-full", over ? "bg-semantic-error" : near ? "bg-semantic-warning" : "bg-brand-primary")} style={{ width: `${pct}%` }} />
              </div>
              <p className={cn("mt-2 text-xs", over ? "text-semantic-error" : "text-text-tertiary")}>
                {over ? fmt(t.over, { n: (n - p.limit).toLocaleString() }) : fmt(t.left, { n: (p.limit - n).toLocaleString() })}
                {p.fold && n > p.fold ? ` · ${fmt(t.fold, { n: p.fold })}` : ""}
              </p>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
