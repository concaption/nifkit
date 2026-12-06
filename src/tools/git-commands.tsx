"use client";
import { useMemo, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { CopyButton, fmt, type ToolProps } from "./kit";
import { Chip } from "./_developer-2/ui";
import { GIT } from "./_developer-2/git-data";

export default function GitCommands({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const cats = useMemo(() => [...new Set(GIT.map((g) => g[1]))], []);
  const needle = q.trim().toLowerCase();
  const list = GIT.filter(([k, category, cmd]) => (cat === "all" || category === cat) && (!needle || cmd.toLowerCase().includes(needle) || (t[k] ?? "").toLowerCase().includes(needle)));
  const groups = cats.map((g) => [g, list.filter((x) => x[1] === g)] as const).filter(([, l]) => l.length);
  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <SearchInput value={q} onChange={setQ} placeholder={t.search} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.category}>
          <Chip on={cat === "all"} onClick={() => setCat("all")}>
            {t.all}
          </Chip>
          {cats.map((x) => (
            <Chip key={x} on={cat === x} onClick={() => setCat(x)}>
              {t[`c_${x}`]}
            </Chip>
          ))}
        </div>
        <p className="text-xs text-text-tertiary">
          {fmt(t.count, { n: list.length })}. {t.placeholderNote}
        </p>
      </div>
      {groups.map(([g, items]) => (
        <section key={g} className="space-y-2">
          <h2 className="text-sm font-semibold text-text-primary">{t[`c_${g}`]}</h2>
          <div className="overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card">
            {items.map(([k, , cmd]) => (
              <div key={k} className="flex flex-col gap-1 border-b border-border px-4 py-3 last:border-0 sm:flex-row sm:items-center sm:gap-4">
                <code dir="ltr" className="min-w-0 break-all font-mono text-[13px] text-text-primary sm:w-[46%] sm:shrink-0">{cmd}</code>
                <p className="min-w-0 flex-1 text-sm text-text-secondary">{t[k]}</p>
                <div className="self-end sm:self-auto">
                  <CopyButton text={cmd} c={c} variant="ghost" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
      {!list.length && <p className="text-sm text-text-tertiary">{t.none}</p>}
    </div>
  );
}
