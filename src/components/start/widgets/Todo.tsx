"use client";
import { useEffect, useState } from "react";
import { Check, ListChecks, Plus, X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { TODO_KEY } from "@/lib/start";
import { cn } from "@/lib/utils";
import { Label, type Ui } from "./common";

type Task = { id: string; text: string; done: boolean };

export default function Todo({ ui }: { ui: Ui }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [text, setText] = useState("");
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(TODO_KEY) || "[]");
      if (Array.isArray(v)) setTasks(v.filter((t) => t && typeof t.text === "string").slice(0, 200));
    } catch {}
  }, []);
  const save = (next: Task[]) => {
    setTasks(next);
    try {
      if (next.length) localStorage.setItem(TODO_KEY, JSON.stringify(next));
      else localStorage.removeItem(TODO_KEY);
    } catch {}
  };
  const left = tasks.filter((t) => !t.done).length;
  const done = tasks.length - left;
  return (
    <section>
      <Label
        icon={<ListChecks size={13} aria-hidden="true" />}
        action={
          done > 0 ? (
            <button type="button" onClick={() => save(tasks.filter((t) => !t.done))} className="text-[12.5px] font-medium text-text-secondary hover:text-text-primary hover:underline group-data-[img]/start:text-white/90">
              {ui.startTodoClear}
            </button>
          ) : undefined
        }
      >
        {ui.startTodo}
        {tasks.length > 0 && <span className="font-normal normal-case tracking-normal">· {ui.startTodoLeft.replace("{n}", String(left))}</span>}
      </Label>
      <div className="start-card rounded-2xl border border-border bg-surface-card/90 p-1.5 shadow-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const t = text.trim();
            if (!t) return;
            save([...tasks, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: t.slice(0, 300), done: false }]);
            setText("");
          }}
          className="flex items-center gap-2 px-2"
        >
          <Plus size={16} aria-hidden="true" className="shrink-0 text-text-tertiary" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={ui.startTodoAdd}
            aria-label={ui.startTodoAdd}
            dir="auto"
            enterKeyHint="done"
            className="h-10 min-w-0 flex-1 bg-transparent text-[14px] text-text-primary outline-none placeholder:text-text-tertiary"
          />
        </form>
        {tasks.length > 0 && (
          <ul className="border-t border-border pt-1">
            {tasks.map((t) => (
              <li key={t.id} className="group flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-surface-section">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={t.done}
                  aria-label={t.text}
                  onClick={() => save(tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
                  className={cn(
                    "grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    t.done ? "border-brand-primary bg-brand-primary text-white" : "border-border-hover hover:border-brand-primary",
                  )}
                >
                  {t.done && <Check size={13} aria-hidden="true" />}
                </button>
                <span className={cn("min-w-0 flex-1 break-words text-[14px]", t.done ? "text-text-tertiary line-through" : "text-text-primary")} dir="auto">
                  {t.text}
                </span>
                <IconButton label={ui.startTodoDelete} size="sm" onClick={() => save(tasks.filter((x) => x.id !== t.id))} className="opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100">
                  <X aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
