"use client";
import { useEffect, useRef, useState } from "react";
import { Check as CheckIcon, Move, Plus, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { CopyButton, fmt, type ToolProps } from "./kit";

// Eisenhower matrix: sort tasks into Do / Schedule / Delegate / Eliminate by dragging, by a move menu, or with
// the keyboard (focus a task, press 1-4 to move it, 0 for the inbox, Space to tick, Delete to remove).
// Saved in this browser only ("nifkit:eisenhower").
type Q = 0 | 1 | 2 | 3 | 4;
type Task = { id: string; text: string; q: Q; done: boolean; created: number };
const KEY = "nifkit:eisenhower";
const QS: Q[] = [1, 2, 3, 4];
const TONE: Record<Q, string> = {
  0: "border-border",
  1: "border-semantic-error/40",
  2: "border-brand-primary/40",
  3: "border-semantic-warning/40",
  4: "border-border",
};
const DOT: Record<Q, string> = { 0: "bg-text-muted", 1: "bg-semantic-error", 2: "bg-brand-primary", 3: "bg-semantic-warning", 4: "bg-text-muted" };

function load(): Task[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return (Array.isArray(v) ? v : [])
      .filter((x) => x && typeof x.text === "string")
      .slice(0, 500)
      .map((x, i) => ({ id: String(x.id ?? i), text: x.text.slice(0, 200), q: ([0, 1, 2, 3, 4].includes(x.q) ? x.q : 0) as Q, done: !!x.done, created: Number(x.created) || Date.now() }));
  } catch {
    return [];
  }
}

export default function EisenhowerMatrix({ t, c }: ToolProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [ready, setReady] = useState(false);
  const [text, setText] = useState("");
  const [q, setQ] = useState<Q>(0);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<Q | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const refs = useRef(new Map<string, HTMLLIElement>());

  useEffect(() => {
    setTasks(load());
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(tasks));
    } catch {}
  }, [tasks, ready]);

  const name = (k: Q) => (k === 0 ? t.inbox : t[`q${k}`]);
  const move = (id: string, to: Q) => {
    setTasks((ts) => ts.map((x) => (x.id === id ? { ...x, q: to } : x)));
    const task = tasks.find((x) => x.id === id);
    if (task) setLive(fmt(t.moved, { task: task.text, q: name(to) }));
    setMenu(null);
    requestAnimationFrame(() => refs.current.get(id)?.focus());
  };
  const add = () => {
    const v = text.trim();
    if (!v) return;
    setTasks((ts) => [...ts, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: v.slice(0, 200), q, done: false, created: Date.now() }]);
    setText("");
  };
  const asText = QS.map((k) => {
    const list = tasks.filter((x) => x.q === k);
    return `## ${name(k)}\n${list.length ? list.map((x) => `- [${x.done ? "x" : " "}] ${x.text}`).join("\n") : "-"}`;
  }).join("\n\n");

  const item = (task: Task) => (
    <li
      key={task.id}
      ref={(el) => {
        if (el) refs.current.set(task.id, el);
        else refs.current.delete(task.id);
      }}
      tabIndex={0}
      draggable
      aria-label={`${task.text}${task.done ? `, ${t.done}` : ""}`}
      aria-keyshortcuts="1 2 3 4 0 Space Delete"
      onDragStart={(e) => {
        setDrag(task.id);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", task.id);
      }}
      onDragEnd={() => (setDrag(null), setOver(null))}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (/^[0-4]$/.test(e.key)) (e.preventDefault(), move(task.id, Number(e.key) as Q));
        else if (e.key === " ") (e.preventDefault(), setTasks((ts) => ts.map((x) => (x.id === task.id ? { ...x, done: !x.done } : x))));
        else if (e.key === "Delete" || e.key === "Backspace") (e.preventDefault(), setTasks((ts) => ts.filter((x) => x.id !== task.id)));
      }}
      className={cn(
        "group rounded-xl border border-border bg-surface-card px-2 py-1.5 shadow-xs outline-none focus-visible:shadow-focus",
        drag === task.id && "opacity-50",
        "cursor-grab active:cursor-grabbing",
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          role="checkbox"
          aria-checked={task.done}
          aria-label={fmt(t.toggle, { task: task.text })}
          onClick={() => setTasks((ts) => ts.map((x) => (x.id === task.id ? { ...x, done: !x.done } : x)))}
          className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors focus-visible:shadow-focus focus-visible:outline-none", task.done ? "border-semantic-success bg-semantic-success text-white" : "border-border-hover bg-surface-card")}
        >
          {task.done && <CheckIcon size={13} aria-hidden="true" />}
        </button>
        <span className={cn("min-w-0 flex-1 break-words text-[13.5px]", task.done ? "text-text-tertiary line-through" : "text-text-primary")} dir="auto">
          {task.text}
        </span>
        <IconButton label={fmt(t.moveTask, { task: task.text })} size="sm" active={menu === task.id} aria-expanded={menu === task.id} onClick={() => setMenu(menu === task.id ? null : task.id)}>
          <Move aria-hidden="true" />
        </IconButton>
        <IconButton label={fmt(t.remove, { task: task.text })} size="sm" variant="danger" onClick={() => setTasks((ts) => ts.filter((x) => x.id !== task.id))}>
          <X aria-hidden="true" />
        </IconButton>
      </div>
      {menu === task.id && (
        <div className="mt-1.5 flex flex-wrap gap-1" role="group" aria-label={t.moveTo}>
          {([0, 1, 2, 3, 4] as Q[])
            .filter((k) => k !== task.q)
            .map((k) => (
              <Button key={k} size="sm" variant="secondary" className="gap-1.5" onClick={() => move(task.id, k)}>
                <span className={cn("h-2 w-2 rounded-full", DOT[k])} aria-hidden="true" />
                {name(k)}
              </Button>
            ))}
        </div>
      )}
    </li>
  );

  const zone = (k: Q, className?: string) => {
    const list = tasks.filter((x) => x.q === k);
    return (
      <section
        key={k}
        aria-labelledby={`em-q${k}`}
        onDragOver={(e) => {
          if (!drag) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setOver(k);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
        onDrop={(e) => {
          e.preventDefault();
          const id = e.dataTransfer.getData("text/plain") || drag;
          if (id) move(id, k);
          setDrag(null);
          setOver(null);
        }}
        className={cn("flex min-h-40 flex-col rounded-2xl border-2 bg-surface-section/60 p-3 transition-colors", TONE[k], over === k && "border-brand-primary bg-brand-primary-light/40", className)}
      >
        <header className="mb-2 flex items-start justify-between gap-2">
          <div>
            <h2 id={`em-q${k}`} className="flex items-center gap-1.5 text-[14px] font-semibold text-text-primary">
              <span className={cn("h-2 w-2 rounded-full", DOT[k])} aria-hidden="true" />
              {name(k)}
              {k > 0 && <kbd className="ms-1 rounded border border-border px-1 text-[10.5px] font-normal text-text-tertiary">{k}</kbd>}
            </h2>
            <p className="text-[12px] text-text-tertiary">{k === 0 ? t.inboxDesc : t[`q${k}d`]}</p>
          </div>
          <span className="text-[12px] tabular-nums text-text-tertiary">{list.length}</span>
        </header>
        <ul className="flex flex-1 flex-col gap-1.5">{list.map(item)}</ul>
        {!list.length && <p className="py-4 text-center text-[12.5px] text-text-muted">{t.dropHere}</p>}
      </section>
    );
  };

  const doneCount = tasks.filter((x) => x.done).length;
  return (
    <div className="space-y-4">
      <form
        className="panel flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t.addPh} aria-label={t.addPh} maxLength={200} dir="auto" className="field h-10 min-w-0 flex-[3_1_14rem]" />
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t.addTo}>
          {([0, 1, 2, 3, 4] as Q[]).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={q === k}
              title={name(k)}
              onClick={() => setQ(k)}
              className={cn(
                "flex h-10 items-center gap-1.5 rounded-xl border px-2.5 text-[12.5px] font-medium focus-visible:shadow-focus focus-visible:outline-none",
                q === k ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
              )}
            >
              <span className={cn("h-2 w-2 rounded-full", DOT[k])} aria-hidden="true" />
              <span className="max-sm:sr-only">{name(k)}</span>
            </button>
          ))}
        </div>
        <Button type="submit" variant="primary" className="gap-1.5" disabled={!text.trim()}>
          <Plus size={15} aria-hidden="true" />
          {t.add}
        </Button>
      </form>
      <div className="hidden grid-cols-[auto_1fr_1fr] gap-x-3 text-center text-[11.5px] font-semibold uppercase tracking-wider text-text-tertiary md:grid">
        <span />
        <span>{t.urgent}</span>
        <span>{t.notUrgent}</span>
      </div>
      <div className="grid gap-3 md:grid-cols-[auto_1fr_1fr]">
        <span className="hidden items-center text-[11.5px] font-semibold uppercase tracking-wider text-text-tertiary [writing-mode:vertical-rl] rotate-180 md:flex">{t.important}</span>
        {zone(1)}
        {zone(2)}
        <span className="hidden items-center text-[11.5px] font-semibold uppercase tracking-wider text-text-tertiary [writing-mode:vertical-rl] rotate-180 md:flex">{t.notImportant}</span>
        {zone(3)}
        {zone(4)}
      </div>
      {zone(0)}
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={asText} c={c} />
        <Button size="sm" variant="ghost" className="gap-1.5" disabled={!doneCount} onClick={() => setTasks((ts) => ts.filter((x) => !x.done))}>
          <Trash2 size={14} aria-hidden="true" />
          {fmt(t.clearDone, { n: doneCount })}
        </Button>
        <p className="text-[12px] text-text-tertiary touch:hidden">{t.keys}</p>
      </div>
    </div>
  );
}
