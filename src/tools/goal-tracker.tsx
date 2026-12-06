"use client";
// Goal tracker: numeric goals (add-up or latest reading) and milestone goals, with an on-pace indicator against the
// due date, the rate needed to finish, a projected finish date and a progress chart. Several lists; saved in this
// browser; export Markdown, CSV (entries) or JSON.
import { useEffect, useMemo, useState } from "react";
import { Edit, Plus, Target, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { intlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Segmented, copyText, download, fmt, type ToolProps } from "./kit";
import { BoardBar, DataBar } from "./_tk-productivity/BoardBar";
import { Dialog, SwatchPicker, swatch } from "./_tk-productivity/Dialog";
import { currentValue, fmtNum, pace, parseGoal, sampleGoals, series, sortEntries, type Goal, type GoalList, type Pace } from "./_tk-productivity/goals";
import { parseCollection, str, todayIso, uid, useLocalDoc, type Collection } from "./_tk-productivity/store";

const KEY = "nifkit:tk-goals";
type Doc = Collection<GoalList>;

const PACE_CLASS: Record<Pace, string> = {
  done: "bg-semantic-success/12 text-semantic-success",
  ahead: "bg-semantic-success/12 text-semantic-success",
  ontrack: "bg-brand-primary/10 text-brand-primary-ink dark:text-brand-primary",
  behind: "bg-semantic-warning/15 text-semantic-warning",
  overdue: "bg-semantic-error/12 text-semantic-error",
  nodate: "bg-surface-section text-text-secondary",
  notstarted: "bg-surface-section text-text-secondary",
};

function parseList(v: unknown): GoalList | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const id = str(o.id, 40);
  if (!id) return null;
  return { id, name: str(o.name, 80), goals: Array.isArray(o.goals) ? o.goals.map(parseGoal).filter((g): g is Goal => !!g) : [] };
}

export default function GoalTracker({ t, c }: ToolProps) {
  const sample = (today: string) => sampleGoals(today, { books: t.sBooks, booksUnit: t.sBooksUnit, run: t.sRun, site: t.sSite, m: [t.sM1, t.sM2, t.sM3, t.sM4] });
  const { doc, setDoc, status, undo, redo, canUndo, canRedo, checkpoint } = useLocalDoc<Doc>(
    KEY,
    () => {
      const id = uid();
      return { v: 1, current: id, items: [{ id, name: t.myGoals, goals: sample(todayIso()) }] };
    },
    (v) => parseCollection(v, parseList),
  );
  const list = doc.items.find((l) => l.id === doc.current) ?? doc.items[0];
  const [today, setToday] = useState("");
  const [locale, setLocale] = useState("en");
  useEffect(() => {
    setToday(todayIso());
    setLocale(intlLocale(document.documentElement.lang) || "en");
  }, []);
  const [editing, setEditing] = useState<string | null>(null);

  const setGoals = (f: (g: Goal[]) => Goal[], history = true) => setDoc((d) => ({ ...d, items: d.items.map((l) => (l.id === list.id ? { ...l, goals: f(l.goals) } : l)) }), history);
  const patch = (id: string, p: Partial<Goal>, history = true) => setGoals((gs) => gs.map((g) => (g.id === id ? { ...g, ...p } : g)), history);
  const goal = list.goals.find((g) => g.id === editing);

  const dateLabel = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale, { month: "short", day: "numeric", ...(iso.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) });
  };
  const n = (x: number) => fmtNum(x, locale);

  const addGoal = () => {
    const g: Goal = { id: uid(), title: t.newGoalTitle, kind: "number", unit: "", mode: "total", startValue: 0, target: 10, startDate: today || todayIso(), entries: [], milestones: [], color: "blue" };
    setGoals((gs) => [...gs, g]);
    setEditing(g.id);
  };

  const md = () => {
    const out = [`# ${list.name || t.untitled}`, ""];
    for (const g of list.goals) {
      const p = pace(g, today || todayIso());
      out.push(`## ${g.title}`, "");
      if (g.kind === "number") out.push(`- ${t.current}: ${n(currentValue(g))} / ${n(g.target)} ${g.unit}`.trimEnd());
      out.push(`- ${t.progressLabel}: ${Math.round(p.progress * 100)}%`, `- ${t.status}: ${t[`p_${p.pace}`]}`);
      if (g.due) out.push(`- ${t.due}: ${g.due}`);
      for (const m of g.milestones) out.push(`- [${m.done ? "x" : " "}] ${m.text}`);
      out.push("");
    }
    return out.join("\n");
  };
  const csv = () => {
    const rows = [[t.goal, t.date, t.value, t.note]];
    for (const g of list.goals) for (const e of g.entries) rows.push([g.title, e.date, String(e.value), e.note ?? ""]);
    return rows.map((r) => r.map((x) => (/[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(",")).join("\r\n") + "\r\n";
  };

  return (
    <div className="space-y-4">
      <BoardBar
        t={{ ...t, collection: t.listLabel, newCollection: t.newList }}
        items={doc.items}
        current={list.id}
        onSelect={(id) => setDoc((d) => ({ ...d, current: id }), false)}
        onNew={() => {
          const id = uid();
          setDoc((d) => ({ ...d, current: id, items: [...d.items, { id, name: fmt(t.listN, { n: d.items.length + 1 }), goals: [] }] }));
        }}
        onRename={(name) => setDoc((d) => ({ ...d, items: d.items.map((l) => (l.id === list.id ? { ...l, name } : l)) }))}
        onDelete={() =>
          setDoc((d) => {
            const items = d.items.filter((l) => l.id !== list.id);
            if (!items.length) {
              const id = uid();
              return { ...d, current: id, items: [{ id, name: t.myGoals, goals: [] }] };
            }
            return { ...d, items, current: items[0].id };
          })
        }
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />

      {today && (
        <div className="grid gap-4 md:grid-cols-2">
          {list.goals.map((g) => (
            <GoalCard key={g.id} g={g} t={t} today={today} n={n} dateLabel={dateLabel} onEdit={() => setEditing(g.id)} patch={(p) => patch(g.id, p)} />
          ))}
          <button
            type="button"
            onClick={addGoal}
            className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border text-[14px] text-text-secondary outline-none hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus"
          >
            <Plus size={20} aria-hidden="true" />
            {t.addGoal}
          </button>
        </div>
      )}
      {today && !list.goals.length && (
        <div className="text-center">
          <Button size="sm" variant="secondary" onClick={() => setGoals(() => sample(today))}>
            {c.trySample}
          </Button>
        </div>
      )}

      <DataBar
        t={t}
        c={c}
        status={status}
        onImport={(txt, file) => {
          const raw = JSON.parse(txt);
          const col = parseCollection(raw, parseList);
          const added = (col?.items ?? []).map((l) => ({ ...l, id: uid(), name: l.name || file.name.replace(/\.\w+$/, "") }));
          if (!added.length) return t.importBad;
          setDoc((d) => ({ ...d, current: added[0].id, items: [...d.items, ...added] }));
          return null;
        }}
        exports={[
          { label: t.exportMd, run: () => download(md(), "goals.md", "text/markdown;charset=utf-8") },
          { label: t.copyMd, run: () => copyText(md()).then(() => undefined) },
          { label: "CSV", run: () => download(csv(), "goal-entries.csv", "text/csv;charset=utf-8") },
          { label: t.exportJson, run: () => download(JSON.stringify({ app: "nifkit-goals", ...doc }, null, 2), "goals.json", "application/json") },
        ]}
      />

      <Dialog
        open={!!goal}
        onClose={() => setEditing(null)}
        title={t.editGoal}
        closeLabel={t.close}
        footer={
          goal && (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5 text-semantic-error"
                onClick={() => {
                  setGoals((gs) => gs.filter((x) => x.id !== goal.id));
                  setEditing(null);
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
                {t.deleteGoal}
              </Button>
              <Button size="sm" variant="primary" className="ms-auto" onClick={() => setEditing(null)}>
                {t.done}
              </Button>
            </>
          )
        }
      >
        {goal && <GoalEditor g={goal} t={t} c={c} patch={(p, h) => patch(goal.id, p, h)} checkpoint={checkpoint} today={today || todayIso()} />}
      </Dialog>
    </div>
  );
}

function GoalCard({ g, t, today, n, dateLabel, onEdit, patch }: { g: Goal; t: Record<string, string>; today: string; n: (x: number) => string; dateLabel: (s: string) => string; onEdit: () => void; patch: (p: Partial<Goal>) => void }) {
  const p = pace(g, today);
  const col = swatch(g.color);
  const [amount, setAmount] = useState<number | null>(null);
  const cur = currentValue(g);
  const log = () => {
    if (amount == null || !Number.isFinite(amount)) return;
    patch({ entries: sortEntries([...g.entries, { id: uid(), date: today, value: amount }]) });
    setAmount(null);
  };
  const unit = g.unit ? ` ${g.unit}` : "";
  let hint = "";
  if (p.pace === "done") hint = t.hintDone;
  else if (p.pace === "overdue") hint = fmt(t.hintOverdue, { date: dateLabel(g.due!) });
  else if (p.pace === "notstarted") hint = fmt(t.hintStarts, { date: dateLabel(g.startDate) });
  else if (p.perDay != null && p.daysLeft != null)
    hint =
      g.kind === "milestones"
        ? fmt(t.hintMilestones, { n: p.remaining, days: p.daysLeft })
        : fmt(p.perDay >= 1 || p.daysLeft < 14 ? t.hintPerDay : t.hintPerWeek, { amount: n(p.perDay >= 1 || p.daysLeft < 14 ? p.perDay : p.perWeek ?? 0), unit, days: p.daysLeft });
  else if (p.projected) hint = fmt(t.hintProjected, { date: dateLabel(p.projected) });

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-card p-4 shadow-xs" aria-label={g.title}>
      <header className="flex items-start gap-2">
        <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ background: col.bg, color: col.ink }} aria-hidden="true">
          <Target size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 dir="auto" className="break-words text-[15.5px] font-semibold text-text-primary">
            {g.title}
          </h3>
          <p className="text-[12.5px] text-text-tertiary">
            {g.due ? fmt(t.byDate, { date: dateLabel(g.due) }) : t.noDue}
          </p>
        </div>
        <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-[12px] font-semibold", PACE_CLASS[p.pace])}>{t[`p_${p.pace}`]}</span>
        <IconButton label={t.editGoal} size="sm" onClick={onEdit}>
          <Edit />
        </IconButton>
      </header>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[22px] font-semibold tabular-nums text-text-primary" dir="ltr">
            {g.kind === "number" ? (
              <>
                {n(cur)}
                <span className="text-[14px] font-normal text-text-tertiary">
                  {" / "}
                  {n(g.target)}
                  {unit}
                </span>
              </>
            ) : (
              <>
                {g.milestones.filter((m) => m.done).length}
                <span className="text-[14px] font-normal text-text-tertiary"> / {g.milestones.length}</span>
              </>
            )}
          </span>
          <span className="text-[14px] font-semibold tabular-nums text-text-secondary" dir="ltr">
            {Math.round(p.progress * 100)}%
          </span>
        </div>
        <div className="relative mt-2 h-2.5 rounded-full bg-surface-section" role="progressbar" aria-valuenow={Math.round(p.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t.progressLabel}>
          <div className="h-full rounded-full transition-[width]" style={{ width: `${p.progress * 100}%`, background: col.solid }} />
          {p.expected != null && p.pace !== "done" && (
            <span className="absolute -top-1 h-4.5 w-0.5 rounded bg-text-primary/60" style={{ insetInlineStart: `calc(${p.expected * 100}% - 1px)` }} title={t.expectedMarker} aria-hidden="true" />
          )}
        </div>
        {hint && (
          <p className="mt-2 text-[13px] text-text-secondary" aria-live="polite">
            {hint}
          </p>
        )}
      </div>

      {g.kind === "number" ? (
        <>
          {g.entries.length > 0 && <Chart g={g} today={today} color={col.solid} label={t.chart} />}
          <form
            className="mt-auto flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              log();
            }}
          >
            <NumberField label={g.mode === "latest" ? t.newReading : t.addAmount} value={amount} onChange={setAmount} suffix={g.unit || undefined} step={1} allowEmpty />
            <Button type="submit" variant="secondary" disabled={amount == null}>
              {t.log}
            </Button>
          </form>
        </>
      ) : (
        <ul className="space-y-1">
          {g.milestones.map((m) => (
            <li key={m.id} className="flex items-center gap-2">
              <Checkbox
                checked={m.done}
                onChange={(v) => patch({ milestones: g.milestones.map((x) => (x.id === m.id ? { ...x, done: v, doneAt: v ? today : undefined } : x)) })}
                aria-label={m.text}
              />
              <span dir="auto" className={cn("min-w-0 flex-1 break-words text-[14px]", m.done ? "text-text-tertiary line-through" : "text-text-primary")}>
                {m.text}
              </span>
              {m.doneAt && <span className="text-[12px] text-text-tertiary">{dateLabel(m.doneAt)}</span>}
            </li>
          ))}
          {!g.milestones.length && <li className="text-[13px] text-text-tertiary">{t.noMilestones}</li>}
        </ul>
      )}
    </article>
  );
}

/** Progress so far (solid) against the straight line from start to target by the due date (dashed). */
function Chart({ g, today, color, label }: { g: Goal; today: string; color: string; label: string }) {
  const pts = series(g);
  const W = 320;
  const H = 70;
  const end = g.due && g.due > today ? g.due : today;
  const t0 = Date.parse(g.startDate);
  const t1 = Math.max(Date.parse(end), t0 + 86400000);
  const vals = [...pts.map((p) => p.value), g.target, g.startValue];
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const x = (d: string) => ((Date.parse(d) - t0) / (t1 - t0)) * (W - 8) + 4;
  const y = (v: number) => H - 6 - ((v - lo) / (hi - lo || 1)) * (H - 12);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-16 w-full" role="img" aria-label={label}>
      {g.due && <line x1={x(g.startDate)} y1={y(g.startValue)} x2={x(g.due)} y2={y(g.target)} stroke="currentColor" strokeDasharray="3 4" className="text-text-tertiary" strokeWidth="1.2" />}
      <path d={path} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      {pts.slice(1).map((p, i) => (
        <circle key={i} cx={x(p.date)} cy={y(p.value)} r="2.6" fill={color} />
      ))}
      <line x1={x(today)} x2={x(today)} y1="2" y2={H - 2} stroke="currentColor" className="text-border" strokeWidth="1" />
    </svg>
  );
}

function GoalEditor({ g, t, c, patch, checkpoint, today }: { g: Goal; t: Record<string, string>; c: Record<string, string>; patch: (p: Partial<Goal>, history?: boolean) => void; checkpoint: () => void; today: string }) {
  const [ms, setMs] = useState("");
  const names = useMemo(() => t, [t]);
  return (
    <>
      <Input label={t.goalTitle} value={g.title} onFocus={checkpoint} onChange={(e) => patch({ title: e.target.value.slice(0, 200) }, false)} dir="auto" />
      <Segmented
        value={g.kind}
        onChange={(v) => patch({ kind: v })}
        label={t.goalType}
        showLabel
        options={[
          { value: "number", label: t.typeNumber },
          { value: "milestones", label: t.typeMilestones },
        ]}
      />
      {g.kind === "number" ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <NumberField label={t.startValue} value={g.startValue} onChange={(v) => patch({ startValue: v ?? 0 })} />
            <NumberField label={t.target} value={g.target} onChange={(v) => patch({ target: v ?? 0 })} />
            <Input label={t.unit} value={g.unit} placeholder="km" onFocus={checkpoint} onChange={(e) => patch({ unit: e.target.value.slice(0, 30) }, false)} dir="auto" />
          </div>
          <Segmented
            value={g.mode}
            onChange={(v) => patch({ mode: v })}
            label={t.entriesMean}
            showLabel
            options={[
              { value: "total", label: t.modeTotal },
              { value: "latest", label: t.modeLatest },
            ]}
          />
          <p className="-mt-2 text-[12.5px] text-text-tertiary">{g.mode === "total" ? t.modeTotalHint : t.modeLatestHint}</p>
        </>
      ) : (
        <div className="space-y-1.5">
          <span className="block text-sm font-medium text-text-primary">{t.milestones}</span>
          {g.milestones.map((m, i) => (
            <div key={m.id} className="flex items-center gap-2">
              <Checkbox checked={m.done} onChange={(v) => patch({ milestones: g.milestones.map((x) => (x.id === m.id ? { ...x, done: v, doneAt: v ? today : undefined } : x)) })} aria-label={m.text} />
              <input
                value={m.text}
                onFocus={checkpoint}
                onChange={(e) => patch({ milestones: g.milestones.map((x, j) => (j === i ? { ...x, text: e.target.value.slice(0, 200) } : x)) }, false)}
                aria-label={t.milestone}
                dir="auto"
                className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface-card px-2 text-[14px] outline-none focus:border-brand-primary"
              />
              <IconButton label={c.remove} size="sm" variant="danger" onClick={() => patch({ milestones: g.milestones.filter((x) => x.id !== m.id) })}>
                <X />
              </IconButton>
            </div>
          ))}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!ms.trim()) return;
              patch({ milestones: [...g.milestones, { id: uid(), text: ms.trim().slice(0, 200), done: false }] });
              setMs("");
            }}
          >
            <Input value={ms} onChange={(e) => setMs(e.target.value)} placeholder={t.addMilestone} aria-label={t.addMilestone} dir="auto" />
            <Button type="submit" variant="secondary" disabled={!ms.trim()}>
              {t.add}
            </Button>
          </form>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <DatePicker label={t.startDate} value={g.startDate} onChange={(v) => v && patch({ startDate: v })} />
        <DatePicker label={t.due} value={g.due ?? ""} onChange={(v) => patch({ due: v || undefined })} clearable />
      </div>
      <div>
        <span className="mb-1.5 block text-sm font-medium text-text-primary">{t.colour}</span>
        <SwatchPicker label={t.colour} names={names} value={g.color} onChange={(id) => patch({ color: id })} />
      </div>
      {g.kind === "number" && g.entries.length > 0 && (
        <div>
          <span className="mb-1.5 block text-sm font-medium text-text-primary">{fmt(t.entriesN, { n: g.entries.length })}</span>
          <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-xl border border-border">
            {[...g.entries].reverse().map((e) => (
              <li key={e.id} className="flex items-center gap-2 px-2 py-1">
                <DatePicker aria-label={t.date} value={e.date} onChange={(v) => v && patch({ entries: sortEntries(g.entries.map((x) => (x.id === e.id ? { ...x, date: v } : x))) })} size="sm" className="w-36" />
                <NumberField aria-label={t.value} value={e.value} onChange={(v) => patch({ entries: g.entries.map((x) => (x.id === e.id ? { ...x, value: v ?? 0 } : x)) })} />
                <IconButton label={c.remove} size="sm" variant="danger" onClick={() => patch({ entries: g.entries.filter((x) => x.id !== e.id) })}>
                  <X />
                </IconButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
