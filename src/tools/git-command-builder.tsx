"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, fmt, type ToolProps } from "./kit";
import { GROUPS, TASKS, defaults, type Danger, type Values } from "./_utilities-3/gitcmds";

const DANGER_BADGE: Record<Danger, "success" | "warning" | "error"> = { safe: "success", rewrite: "warning", destructive: "error" };

export default function GitCommandBuilder({ t, c }: ToolProps) {
  const [taskId, setTaskId] = useState(TASKS[0].id);
  const [q, setQ] = useState("");
  const [values, setValues] = useState<Record<string, Values>>({});
  const task = TASKS.find((x) => x.id === taskId)!;
  const v = values[taskId] ?? defaults(task);
  const set = (k: string, val: string | number | boolean) => setValues((all) => ({ ...all, [taskId]: { ...(all[taskId] ?? defaults(task)), [k]: val } }));

  const steps = useMemo(() => task.build(v), [task, v]);
  const danger = task.danger(v);
  const script = steps.map((s) => s.cmd).join("\n");

  const needle = q.trim().toLowerCase();
  const filtered = TASKS.filter((x) => !needle || (t[`task_${x.id}`] + " " + t[`desc_${x.id}`] + " " + x.id).toLowerCase().includes(needle));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <nav aria-label={t.tasks} className="panel space-y-3">
          <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} size="sm" />
          <div className="max-h-[28rem] space-y-3 overflow-y-auto">
            {GROUPS.map((g) => {
              const items = filtered.filter((x) => x.group === g);
              if (!items.length) return null;
              return (
                <div key={g}>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-text-tertiary">{t[`g_${g}`]}</p>
                  <ul className="space-y-0.5">
                    {items.map((x) => (
                      <li key={x.id}>
                        <button
                          type="button"
                          onClick={() => setTaskId(x.id)}
                          aria-current={x.id === taskId ? "true" : undefined}
                          className={`w-full rounded-lg px-2.5 py-1.5 text-start text-sm transition-colors ${x.id === taskId ? "bg-brand-primary text-brand-on-primary" : "text-text-secondary hover:bg-surface-section hover:text-text-primary"}`}
                        >
                          {t[`task_${x.id}`]}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {!filtered.length && <p className="text-sm text-text-tertiary">{t.noTasks}</p>}
          </div>
        </nav>

        <div className="space-y-4">
          <div className="panel space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-text-primary">{t[`task_${task.id}`]}</h3>
              <Badge variant={DANGER_BADGE[danger]}>{t[`d_${danger}`]}</Badge>
            </div>
            <p className="text-sm text-text-secondary">{t[`desc_${task.id}`]}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {task.fields.map((f) => {
                const label = t[`f_${f.key}`] + (f.kind === "text" && f.optional ? ` (${t.optional})` : "");
                if (f.kind === "text")
                  return <Input key={f.key} label={label} dir="ltr" className="font-mono" value={String(v[f.key] ?? "")} placeholder={f.ph} onChange={(e) => set(f.key, e.target.value)} />;
                if (f.kind === "num")
                  return <NumberField key={f.key} label={label} value={Number(v[f.key])} onChange={(x) => set(f.key, Math.min(f.max, Math.max(f.min, x ?? f.min)))} min={f.min} max={f.max} />;
                if (f.kind === "select")
                  return <Select key={f.key} label={label} value={String(v[f.key])} onChange={(x) => set(f.key, x)} options={f.options.map((o) => ({ value: o, label: t[`o_${f.key}_${o}`] }))} />;
                return (
                  <div key={f.key} className="flex items-end pb-2">
                    <Check label={label} v={Boolean(v[f.key])} set={(x) => set(f.key, x)} />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-text-primary">{t.commands}</span>
              <CopyButton c={c} text={script} />
            </div>
            <ol className="space-y-3">
              {steps.map((st, i) => (
                <li key={i} className="space-y-1">
                  <div className="flex items-start gap-2">
                    <pre dir="ltr" className="min-w-0 flex-1 overflow-x-auto whitespace-pre rounded-lg bg-surface-section px-3 py-2 text-start font-mono text-[13px] text-text-primary">
                      {st.cmd}
                    </pre>
                    <CopyButton c={c} text={st.cmd} />
                  </div>
                  <p className="text-sm text-text-secondary">{fmt(t[`x_${st.ex}`], st.vars ?? {})}</p>
                </li>
              ))}
            </ol>
            <p className={`rounded-lg px-3 py-2 text-sm ${danger === "safe" ? "bg-semantic-success-muted text-semantic-success-muted-foreground" : danger === "rewrite" ? "bg-semantic-warning-muted text-semantic-warning-muted-foreground" : "bg-semantic-error-muted text-semantic-error-muted-foreground"}`}>
              {t[`dn_${danger}`]}
            </p>
            {task.note && <p className="text-sm text-text-secondary">{t[`n_${task.note}`]}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
