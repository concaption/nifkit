"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { CopyButton, fmt, type ToolProps } from "./kit";
import { REDIS_CMDS, REDIS_GROUPS } from "./_database/rediscmds";
import { Chip } from "./_database/ui";

const VERSIONS = ["", "5.0.0", "6.0.0", "6.2.0", "7.0.0", "7.2.0"];
const ver = (v: string) => v.split(".").reduce((a, n) => a * 1000 + Number(n), 0);

export default function RedisCommandReference({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [maxVer, setMaxVer] = useState("");
  const list = useMemo(() => {
    const text = q.trim();
    // A pasted command line: match its first one or two words exactly.
    const words = text.toUpperCase().split(/\s+/);
    const exact = text ? REDIS_CMDS.filter((x) => x.name === words.slice(0, 2).join(" ") || x.name === words[0]) : [];
    if (exact.length && text.includes(" ")) return exact.sort((a, b) => b.name.length - a.name.length).slice(0, 1);
    const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
    return REDIS_CMDS.filter((x) => {
      if (group && x.group !== group) return false;
      if (maxVer && ver(x.since) > ver(maxVer)) return false;
      const hay = `${x.name} ${x.summary} ${x.syntax}`.toLowerCase();
      return terms.every((w) => hay.includes(w));
    });
  }, [q, group, maxVer]);

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <label htmlFor="redis-q" className="block text-sm font-medium text-text-primary">
          {t.searchLabel}
        </label>
        <textarea
          id="redis-q"
          dir="ltr"
          rows={1}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ZADD, expire, sorted set range, or paste a command line"
          className="w-full resize-y rounded-xl border border-border bg-surface-card px-4 py-3 font-mono text-sm text-text-primary placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none"
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label={t.group}>
          <Chip on={!group} onClick={() => setGroup("")}>
            {t.allGroups}
          </Chip>
          {REDIS_GROUPS.map((g) => (
            <Chip key={g} on={group === g} onClick={() => setGroup(group === g ? "" : g)}>
              {t[`g_${g.replace("-", "_")}`] ?? g}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-56">
            <Select label={t.version} value={maxVer} onChange={setMaxVer} options={VERSIONS.map((v) => ({ value: v, label: v ? fmt(t.upTo, { v }) : t.anyVersion }))} />
          </div>
          <p className="text-sm text-text-secondary" aria-live="polite">
            {fmt(t.matches, { n: list.length, total: REDIS_CMDS.length })}
          </p>
        </div>
      </div>
      {list.length === 0 && <p className="text-sm text-text-secondary">{t.noMatch}</p>}
      <ul className="space-y-3">
        {list.map((x) => (
          <li key={x.name} className="panel space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <code dir="ltr" className="font-mono text-base font-semibold text-text-primary">
                {x.name}
              </code>
              <Badge>{t[`g_${x.group.replace("-", "_")}`] ?? x.group}</Badge>
              <Badge variant="info">{fmt(t.since, { v: x.since })}</Badge>
              <Badge variant="brand" title={t.complexity}>
                {x.complexity}
              </Badge>
            </div>
            <p className="text-sm text-text-secondary">{x.summary}</p>
            <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-surface-elevated p-3 text-start font-mono text-xs text-text-primary">
              {x.syntax}
            </pre>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-text-tertiary">{t.example}</span>
              <code dir="ltr" className="min-w-0 flex-1 break-all font-mono text-xs text-text-primary">
                {x.example}
              </code>
              <CopyButton c={c} text={x.example} />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-text-tertiary">{t.englishNote}</p>
    </div>
  );
}
