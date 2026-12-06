"use client";
// To-do list: several lists, quick-add with due/priority/tags tokens, subtasks, notes, filters, keyboard first.
// Saved in this browser (localStorage). The first list ("My tasks") is the same list as the Start page to-do widget.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Flag, ListChecks, Plus, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { intlLocale } from "@/lib/i18n";
import { TODO_KEY } from "@/lib/start";
import { cn } from "@/lib/utils";
import { ChipGroup, Segmented, copyText, download, fmt, type ToolProps } from "./kit";
import { BoardBar, DataBar, KeyHints } from "./_tk-productivity/BoardBar";
import { parseCollection, readJson, slugify, todayIso, uid, useLocalDoc, writeJson, type Collection } from "./_tk-productivity/store";
import { START_LIST, dueState, listToMarkdown, markdownToList, parseList, parseTask, quickParse, sampleTasks, visible, type Filter, type Sort, type Task, type TodoList } from "./_tk-productivity/todo";

const KEY = "nifkit:tk-todo";
type Doc = Collection<TodoList>;

const PRI_CLASS = ["", "text-text-tertiary", "text-semantic-warning", "text-semantic-error"];

function load(t: Record<string, string>): Doc {
  const own = parseCollection(readJson(KEY), parseList);
  const startRaw = readJson(TODO_KEY);
  const startTasks = Array.isArray(startRaw) ? startRaw.map(parseTask).filter((x): x is Task => !!x) : [];
  const doc: Doc = own ?? { v: 1, current: START_LIST, items: [] };
  const items = doc.items.filter((l) => l.id !== START_LIST);
  const start = doc.items.find((l) => l.id === START_LIST);
  return { ...doc, items: [{ id: START_LIST, name: start?.name || t.myTasks, tasks: startTasks }, ...items] };
}

function save(doc: Doc): boolean {
  const start = doc.items.find((l) => l.id === START_LIST);
  let ok = true;
  try {
    if (start?.tasks.length) localStorage.setItem(TODO_KEY, JSON.stringify(start.tasks));
    else localStorage.removeItem(TODO_KEY);
  } catch {
    ok = false;
  }
  return writeJson(KEY, { ...doc, items: doc.items.map((l) => (l.id === START_LIST ? { ...l, tasks: [] } : l)) }) && ok;
}

export default function TodoList({ t, c }: ToolProps) {
  const { doc, setDoc, status, undo, redo, canUndo, canRedo, checkpoint } = useLocalDoc<Doc>(
    KEY,
    () => ({ v: 1, current: START_LIST, items: [{ id: START_LIST, name: t.myTasks, tasks: [] }] }),
    () => null,
    { load: () => load(t), save },
  );
  const [today, setToday] = useState("");
  const [locale, setLocale] = useState("en");
  useEffect(() => {
    setToday(todayIso());
    setLocale(intlLocale(document.documentElement.lang) || "en");
  }, []);
  const list = doc.items.find((l) => l.id === doc.current) ?? doc.items[0];
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("manual");
  const [tag, setTag] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const addRef = useRef<HTMLInputElement>(null);
  const rowsRef = useRef<HTMLUListElement>(null);

  const setTasks = (f: (ts: Task[]) => Task[], history = true) =>
    setDoc((d) => ({ ...d, items: d.items.map((l) => (l.id === list.id ? { ...l, tasks: f(l.tasks) } : l)) }), history);
  const patch = (id: string, p: Partial<Task>, history = true) => setTasks((ts) => ts.map((x) => (x.id === id ? { ...x, ...p } : x)), history);
  const toggle = (task: Task) => {
    patch(task.id, { done: !task.done, doneAt: task.done ? undefined : Date.now() });
    setAnnounce(fmt(task.done ? t.markedOpen : t.markedDone, { task: task.text }));
  };
  const remove = (task: Task) => {
    setTasks((ts) => ts.filter((x) => x.id !== task.id));
    setAnnounce(fmt(t.deleted, { task: task.text }));
  };
  const move = (id: string, dir: -1 | 1) =>
    setTasks((ts) => {
      const i = ts.findIndex((x) => x.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= ts.length) return ts;
      const n = [...ts];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const preview = useMemo(() => (text.trim() ? quickParse(text, today || todayIso()) : null), [text, today]);
  const add = () => {
    if (!preview) return;
    const task: Task = { id: uid(), done: false, created: Date.now(), ...preview, text: preview.text.slice(0, 500) };
    setTasks((ts) => [task, ...ts]);
    setText("");
    setAnnounce(fmt(t.added, { task: task.text }));
  };

  const shown = useMemo(() => (today ? visible(list.tasks, filter, tag, q, sort, today) : list.tasks), [list.tasks, filter, tag, q, sort, today]);
  const allTags = useMemo(() => [...new Set(list.tasks.flatMap((x) => x.tags ?? []))].sort(), [list.tasks]);
  const counts = useMemo(() => {
    const open = list.tasks.filter((x) => !x.done);
    return {
      all: list.tasks.length,
      today: open.filter((x) => x.due && today && x.due <= today).length,
      upcoming: open.filter((x) => x.due && today && x.due > today).length,
      overdue: open.filter((x) => x.due && today && x.due < today).length,
      done: list.tasks.length - open.length,
    };
  }, [list.tasks, today]);

  // Global keys: n or / focuses the add field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.key === "n" || e.key === "/") {
        e.preventDefault();
        addRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const focusRow = (i: number) => {
    const rows = rowsRef.current?.querySelectorAll<HTMLElement>("[data-row]");
    if (!rows?.length) return;
    rows[Math.max(0, Math.min(rows.length - 1, i))]?.focus();
  };
  const onRowKey = (e: React.KeyboardEvent, task: Task, i: number) => {
    if (e.target !== e.currentTarget) return;
    const k = e.key;
    if (e.altKey && (k === "ArrowUp" || k === "ArrowDown")) {
      e.preventDefault();
      if (sort !== "manual" || filter !== "all" || tag || q) return setAnnounce(t.reorderHint);
      move(task.id, k === "ArrowUp" ? -1 : 1);
      requestAnimationFrame(() => focusRow(i + (k === "ArrowUp" ? -1 : 1)));
    } else if (k === "ArrowDown" || k === "j") {
      e.preventDefault();
      focusRow(i + 1);
    } else if (k === "ArrowUp" || k === "k") {
      e.preventDefault();
      focusRow(i - 1);
    } else if (k === "x" || k === " ") {
      e.preventDefault();
      toggle(task);
    } else if (k === "Enter" || k === "e") {
      e.preventDefault();
      setOpen(open === task.id ? null : task.id);
    } else if (k === "Delete" || k === "Backspace") {
      e.preventDefault();
      remove(task);
      requestAnimationFrame(() => focusRow(i));
    } else if (k >= "0" && k <= "3") {
      patch(task.id, { pri: Number(k) || undefined });
    } else if (k === "t") {
      patch(task.id, { due: task.due === today ? undefined : today });
    }
  };

  const dateLabel = (iso: string) => {
    if (iso === today) return t.today;
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(locale, { month: "short", day: "numeric", ...(String(y) !== today.slice(0, 4) ? { year: "numeric" } : {}) });
  };

  const exportAll = () => download(JSON.stringify({ app: "nifkit-todo", ...doc }, null, 2), "todo-lists.json", "application/json");
  const md = () => listToMarkdown(list, list.name || t.untitled);
  const importText = (txt: string, file: File): string | null => {
    if (/\.json$/i.test(file.name) || txt.trim().startsWith("{") || txt.trim().startsWith("[")) {
      const raw = JSON.parse(txt);
      if (Array.isArray(raw)) {
        const tasks = raw.map(parseTask).filter((x): x is Task => !!x);
        if (!tasks.length) return t.importBad;
        const id = uid();
        setDoc((d) => ({ ...d, current: id, items: [...d.items, { id, name: file.name.replace(/\.\w+$/, ""), tasks }] }));
        return null;
      }
      const col = parseCollection(raw, parseList);
      if (!col) return t.importBad;
      // Imported lists are added next to the existing ones (new ids), never overwriting.
      const added = col.items.map((l) => ({ ...l, id: uid(), name: l.name || t.untitled }));
      setDoc((d) => ({ ...d, current: added[0].id, items: [...d.items, ...added] }));
      return null;
    }
    const r = markdownToList(txt, today || todayIso());
    if (!r.tasks.length) return t.importBad;
    const id = uid();
    setDoc((d) => ({ ...d, current: id, items: [...d.items, { id, name: r.name || file.name.replace(/\.\w+$/, ""), tasks: r.tasks }] }));
    return null;
  };

  const done = counts.done;
  const total = list.tasks.length;

  return (
    <div className="space-y-4">
      <BoardBar
        t={{ ...t, collection: t.listLabel, newCollection: t.newList }}
        items={doc.items}
        current={list.id}
        onSelect={(id) => {
          setDoc((d) => ({ ...d, current: id }), false);
          setOpen(null);
          setTag(null);
        }}
        onNew={() => {
          const id = uid();
          setDoc((d) => ({ ...d, current: id, items: [...d.items, { id, name: fmt(t.listN, { n: d.items.length + 1 }), tasks: [] }] }));
        }}
        onRename={(name) => setDoc((d) => ({ ...d, items: d.items.map((l) => (l.id === list.id ? { ...l, name } : l)) }))}
        onDelete={() =>
          setDoc((d) => {
            if (list.id === START_LIST) return { ...d, items: d.items.map((l) => (l.id === START_LIST ? { ...l, tasks: [] } : l)) };
            const items = d.items.filter((l) => l.id !== list.id);
            return { ...d, items, current: items[0].id };
          })
        }
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />
      {list.id === START_LIST && <p className="-mt-2 text-[12.5px] text-text-tertiary">{t.startNote}</p>}

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <div className="flex gap-2">
          <Input
            ref={addRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t.addPlaceholder}
            aria-label={t.addTask}
            dir="auto"
            maxLength={500}
            enterKeyHint="done"
          />
          <Button type="submit" variant="primary" className="shrink-0 gap-1.5" disabled={!text.trim()}>
            <Plus size={16} aria-hidden="true" />
            {t.add}
          </Button>
        </div>
        {preview && (preview.due || preview.pri || preview.tags) ? (
          <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-text-secondary" aria-live="polite">
            <span className="text-text-tertiary">{t.willAdd}</span>
            <span className="font-medium text-text-primary" dir="auto">
              {preview.text}
            </span>
            {preview.due && <MetaChip>{dateLabel(preview.due)}</MetaChip>}
            {preview.pri ? <MetaChip className={PRI_CLASS[preview.pri]}>{[t.priNone, t.priLow, t.priMed, t.priHigh][preview.pri]}</MetaChip> : null}
            {preview.tags?.map((g) => (
              <MetaChip key={g}>#{g}</MetaChip>
            ))}
          </p>
        ) : (
          <p className="text-[12.5px] text-text-tertiary">{t.addHint}</p>
        )}
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <ChipGroup<Filter>
          label={t.filter}
          size="sm"
          value={filter}
          onChange={setFilter}
          options={(["all", "today", "upcoming", "overdue", "done"] as Filter[]).map((f) => ({
            value: f,
            label: (
              <>
                {t[`f_${f}`]}
                <span dir="ltr" className={cn("tabular-nums", f === "overdue" && counts.overdue ? "text-semantic-error" : "text-text-tertiary")}>
                  {counts[f]}
                </span>
              </>
            ),
          }))}
        />
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <SearchInput value={q} onChange={setQ} size="sm" ariaLabel={t.search} placeholder={t.search} className="w-40" />
          <Select
            size="sm"
            aria-label={t.sort}
            value={sort}
            onChange={(v) => setSort(v as Sort)}
            options={[
              { value: "manual", label: t.sortManual },
              { value: "due", label: t.sortDue },
              { value: "priority", label: t.sortPriority },
            ]}
          />
        </div>
      </div>
      {allTags.length > 0 && (
        <ChipGroup<string>
          label={t.tags}
          showLabel="inline"
          size="sm"
          multi
          value={tag ? [tag] : []}
          onChange={(v) => setTag(v.filter((x) => x !== tag)[0] ?? null)}
          options={allTags.map((g) => ({ value: g, label: `#${g}` }))}
        />
      )}

      <div className="rounded-2xl border border-border bg-surface-card shadow-xs">
        {total > 0 && (
          <div className="flex items-center gap-3 border-b border-border px-4 py-2.5 text-[13px] text-text-secondary">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
              <div className="h-full rounded-full bg-brand-primary transition-[width]" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
            </div>
            <span dir="auto">{fmt(t.progress, { done, total })}</span>
            {done > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setTasks((ts) => ts.filter((x) => !x.done))}>
                {t.clearDone}
              </Button>
            )}
          </div>
        )}
        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
            <ListChecks size={28} className="text-text-tertiary" aria-hidden="true" />
            <p className="text-[14px] text-text-secondary">{total ? t.noMatch : t.empty}</p>
            {!total && (
              <Button size="sm" variant="secondary" onClick={() => setTasks(() => sampleTasks(today || todayIso()))}>
                {c.trySample}
              </Button>
            )}
          </div>
        ) : (
          <ul ref={rowsRef} className="divide-y divide-border" aria-label={list.name}>
            {shown.map((task, i) => {
              const ds = today ? dueState(task.due, today) : null;
              const subsDone = task.subs?.filter((s) => s.done).length ?? 0;
              const isOpen = open === task.id;
              return (
                <li key={task.id}>
                  <div
                    data-row
                    tabIndex={0}
                    onKeyDown={(e) => onRowKey(e, task, i)}
                    aria-label={task.text}
                    className="group flex items-start gap-3 px-3 py-2.5 outline-none focus-visible:bg-brand-primary/5 focus-visible:shadow-[inset_3px_0_0_var(--color-brand-primary)] sm:px-4"
                  >
                    <Checkbox checked={task.done} onChange={() => toggle(task)} aria-label={fmt(t.markDone, { task: task.text })} className="mt-0.5" />
                    <button type="button" tabIndex={-1} onClick={() => setOpen(isOpen ? null : task.id)} className="min-w-0 flex-1 text-start">
                      <span dir="auto" className={cn("block break-words text-[14.5px] leading-6", task.done ? "text-text-tertiary line-through" : "text-text-primary")}>
                        {task.text}
                      </span>
                      {(task.due || task.pri || task.tags?.length || task.subs?.length || task.notes) && (
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          {task.pri ? (
                            <MetaChip className={PRI_CLASS[task.pri]}>
                              <Flag size={12} aria-hidden="true" />
                              {[t.priNone, t.priLow, t.priMed, t.priHigh][task.pri]}
                            </MetaChip>
                          ) : null}
                          {task.due && (
                            <MetaChip className={cn(!task.done && ds === "overdue" && "border-semantic-error/40 text-semantic-error", !task.done && ds === "today" && "border-brand-primary/40 text-brand-primary-ink dark:text-brand-primary")}>
                              {ds === "overdue" && !task.done ? fmt(t.overdueOn, { date: dateLabel(task.due) }) : dateLabel(task.due)}
                            </MetaChip>
                          )}
                          {task.subs?.length ? (
                            <MetaChip>
                              <ListChecks size={12} aria-hidden="true" />
                              <span dir="ltr">
                                {subsDone}/{task.subs.length}
                              </span>
                            </MetaChip>
                          ) : null}
                          {task.tags?.map((g) => (
                            <MetaChip key={g}>#{g}</MetaChip>
                          ))}
                          {task.notes && <MetaChip>{t.hasNotes}</MetaChip>}
                        </span>
                      )}
                    </button>
                    <IconButton label={isOpen ? t.collapse : t.details} size="sm" onClick={() => setOpen(isOpen ? null : task.id)} aria-expanded={isOpen}>
                      {isOpen ? <ChevronDown /> : <ChevronRight className="rtl:rotate-180" />}
                    </IconButton>
                    <IconButton label={c.remove} size="sm" variant="danger" className="sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100" onClick={() => remove(task)}>
                      <Trash2 />
                    </IconButton>
                  </div>
                  {isOpen && (
                    <TaskEditor
                      t={t}
                      c={c}
                      task={task}
                      lists={doc.items}
                      listId={list.id}
                      patch={(p, h) => patch(task.id, p, h)}
                      checkpoint={checkpoint}
                      move={(dir) => move(task.id, dir)}
                      canMove={sort === "manual" && filter === "all" && !tag && !q}
                      moveTo={(lid) => {
                        setDoc((d) => ({
                          ...d,
                          items: d.items.map((l) => (l.id === list.id ? { ...l, tasks: l.tasks.filter((x) => x.id !== task.id) } : l.id === lid ? { ...l, tasks: [task, ...l.tasks] } : l)),
                        }));
                        setOpen(null);
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      <KeyHints
        items={[
          ["N", t.kAdd],
          ["↑ ↓", t.kMove],
          ["X", t.kDone],
          ["Enter", t.kOpen],
          ["Alt ↑ ↓", t.kReorder],
          ["1 2 3", t.kPriority],
          ["T", t.kToday],
          ["Del", t.kDelete],
          ["Ctrl Z", t.undo],
        ]}
      />
      <DataBar
        t={t}
        c={c}
        status={status}
        accept=".json,.md,.markdown,.txt,application/json,text/markdown,text/plain"
        onImport={importText}
        exports={[
          { label: t.exportMd, run: () => download(md(), `${slugify(list.name, "todo")}.md`, "text/markdown;charset=utf-8") },
          { label: t.copyMd, run: () => copyText(md()).then(() => undefined) },
          { label: t.exportJson, run: exportAll },
        ]}
      />
    </div>
  );
}

function MetaChip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-px text-[12px] leading-5 text-text-secondary", className)}>{children}</span>;
}

function TaskEditor({
  t,
  c,
  task,
  lists,
  listId,
  patch,
  checkpoint,
  move,
  canMove,
  moveTo,
}: {
  t: Record<string, string>;
  c: Record<string, string>;
  task: Task;
  lists: TodoList[];
  listId: string;
  patch: (p: Partial<Task>, history?: boolean) => void;
  checkpoint: () => void;
  move: (dir: -1 | 1) => void;
  canMove: boolean;
  moveTo: (id: string) => void;
}) {
  const [sub, setSub] = useState("");
  const [tagText, setTagText] = useState((task.tags ?? []).map((g) => `#${g}`).join(" "));
  const subs = task.subs ?? [];
  const setSubs = (next: Task["subs"]) => patch({ subs: next && next.length ? next : undefined });
  return (
    <div className="space-y-3 border-t border-dashed border-border bg-surface-section/60 px-3 py-3 sm:px-4 sm:ps-12">
      <Input value={task.text} onFocus={checkpoint} onChange={(e) => patch({ text: e.target.value.slice(0, 500) }, false)} aria-label={t.taskText} dir="auto" />
      <div className="grid gap-3 sm:grid-cols-3">
        <DatePicker label={t.due} value={task.due ?? ""} onChange={(v) => patch({ due: v || undefined })} clearable size="sm" />
        <div>
          <span className="mb-1.5 block text-sm font-medium text-text-primary">{t.priority}</span>
          <Segmented
            value={String(task.pri ?? 0)}
            onChange={(v) => patch({ pri: Number(v) || undefined })}
            options={[
              { value: "0", label: t.priNone },
              { value: "1", label: t.priLow },
              { value: "2", label: t.priMed },
              { value: "3", label: t.priHigh },
            ]}
            label={t.priority}
            size="sm"
          />
        </div>
        <Input
          label={t.tags}
          value={tagText}
          placeholder="#work #home"
          onChange={(e) => setTagText(e.target.value)}
          onBlur={() => {
            const tags = [...new Set(tagText.split(/[\s,]+/).map((g) => g.replace(/^#/, "").trim()).filter(Boolean))].slice(0, 12);
            patch({ tags: tags.length ? tags : undefined });
            setTagText(tags.map((g) => `#${g}`).join(" "));
          }}
          dir="auto"
        />
      </div>
      <div className="space-y-1.5">
        <span className="block text-sm font-medium text-text-primary">{t.subtasks}</span>
        {subs.map((s, i) => (
          <div key={s.id} className="flex items-center gap-2">
            <Checkbox checked={s.done} onChange={(v) => setSubs(subs.map((x, j) => (j === i ? { ...x, done: v } : x)))} aria-label={s.text} />
            <input
              value={s.text}
              onFocus={checkpoint}
              onChange={(e) => patch({ subs: subs.map((x, j) => (j === i ? { ...x, text: e.target.value.slice(0, 300) } : x)) }, false)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !s.text) {
                  e.preventDefault();
                  setSubs(subs.filter((_, j) => j !== i));
                }
              }}
              aria-label={t.subtask}
              dir="auto"
              className={cn("h-8 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-[14px] outline-none hover:border-border focus:border-brand-primary", s.done && "text-text-tertiary line-through")}
            />
            <IconButton label={c.remove} size="sm" variant="danger" onClick={() => setSubs(subs.filter((_, j) => j !== i))}>
              <X />
            </IconButton>
          </div>
        ))}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!sub.trim()) return;
            setSubs([...subs, { id: uid(), text: sub.trim().slice(0, 300), done: false }]);
            setSub("");
          }}
        >
          <Plus size={16} className="ms-0.5 shrink-0 text-text-tertiary" aria-hidden="true" />
          <input
            value={sub}
            onChange={(e) => setSub(e.target.value)}
            placeholder={t.addSubtask}
            aria-label={t.addSubtask}
            dir="auto"
            className="h-8 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-[14px] outline-none placeholder:text-text-tertiary hover:border-border focus:border-brand-primary"
          />
        </form>
      </div>
      <Textarea label={t.notes} value={task.notes ?? ""} rows={2} onFocus={checkpoint} onChange={(e) => patch({ notes: e.target.value.slice(0, 5000) || undefined }, false)} dir="auto" />
      <div className="flex flex-wrap items-center gap-2">
        <IconButton label={c.moveUp} variant="secondary" size="sm" disabled={!canMove} onClick={() => move(-1)}>
          <ArrowUp />
        </IconButton>
        <IconButton label={c.moveDown} variant="secondary" size="sm" disabled={!canMove} onClick={() => move(1)}>
          <ArrowDown />
        </IconButton>
        {lists.length > 1 && (
          <Select
            size="sm"
            aria-label={t.moveToList}
            placeholder={t.moveToList}
            value=""
            onChange={moveTo}
            options={lists.filter((l) => l.id !== listId).map((l) => ({ value: l.id, label: l.name || t.untitled }))}
          />
        )}
      </div>
    </div>
  );
}
