// To-do list model, quick-add parsing and Markdown/JSON import/export. Pure logic (unit-checked in scratch).
import { addDays, isoDay, num, str, todayIso, uid } from "./store";

export type Sub = { id: string; text: string; done: boolean };
/** pri: 0 none, 1 low, 2 medium, 3 high. Plain {id,text,done} objects are valid tasks (the Start page writes those). */
export type Task = { id: string; text: string; done: boolean; due?: string; pri?: number; tags?: string[]; notes?: string; subs?: Sub[]; created?: number; doneAt?: number };
export type TodoList = { id: string; name: string; tasks: Task[] };

export const START_LIST = "start";

export function parseTask(v: unknown): Task | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const text = str(o.text, 500).trim();
  if (!text) return null;
  const t: Task = { id: str(o.id, 40) || uid(), text, done: !!o.done };
  const due = isoDay(o.due);
  if (due) t.due = due;
  const pri = num(o.pri);
  if (pri >= 1 && pri <= 3) t.pri = Math.round(pri);
  if (Array.isArray(o.tags)) {
    const tags = o.tags.map((x) => str(x, 40).trim().replace(/^#/, "")).filter(Boolean);
    if (tags.length) t.tags = [...new Set(tags)].slice(0, 12);
  }
  const notes = str(o.notes, 5000);
  if (notes.trim()) t.notes = notes;
  if (Array.isArray(o.subs)) {
    const subs = o.subs
      .map((s) => (s && typeof s === "object" ? { id: str((s as Sub).id, 40) || uid(), text: str((s as Sub).text, 300).trim(), done: !!(s as Sub).done } : null))
      .filter((s): s is Sub => !!s && !!s.text);
    if (subs.length) t.subs = subs.slice(0, 100);
  }
  if (typeof o.created === "number") t.created = o.created;
  if (typeof o.doneAt === "number") t.doneAt = o.doneAt;
  return t;
}

export function parseList(v: unknown): TodoList | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const id = str(o.id, 40);
  if (!id) return null;
  const tasks = Array.isArray(o.tasks) ? o.tasks.map(parseTask).filter((x): x is Task => !!x).slice(0, 2000) : [];
  return { id, name: str(o.name, 80), tasks };
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const PRI: Record<string, number> = { "!": 3, "!!": 3, "!!!": 3, "!high": 3, "!h": 3, "!3": 3, "!med": 2, "!medium": 2, "!m": 2, "!2": 2, "!low": 1, "!l": 1, "!1": 1 };

/**
 * Quick add: "Call Sam tomorrow !high #work" -> text "Call Sam", due tomorrow, priority high, tag work.
 * Dates: today, tomorrow (tmr), weekday names (next occurrence), "in 3d" / "in 2w", YYYY-MM-DD, @YYYY-MM-DD.
 * English keywords only, by design (they are typed tokens, not UI text); the rest of the text is kept as typed.
 */
export function quickParse(input: string, today = todayIso()): { text: string; due?: string; pri?: number; tags?: string[] } {
  let s = ` ${input.trim()} `;
  const tags: string[] = [];
  s = s.replace(/\s#([\p{L}\p{N}_-]{1,40})(?=\s)/gu, (_, tg: string) => {
    tags.push(tg);
    return " ";
  });
  let pri: number | undefined;
  s = s.replace(/\s(!{1,3}|![a-z]+|![1-3])(?=\s)/gi, (m, p: string) => {
    const v = PRI[p.toLowerCase()];
    if (v === undefined) return m;
    pri = v;
    return " ";
  });
  let due: string | undefined;
  const take = (re: RegExp, f: (m: RegExpMatchArray) => string | undefined) => {
    if (due) return;
    const m = s.match(re);
    if (!m) return;
    const d = f(m);
    if (d) {
      due = d;
      s = s.replace(m[0], " ");
    }
  };
  take(/\s@?(\d{4}-\d{2}-\d{2})(?=\s)/, (m) => (isoDay(m[1]) ? m[1] : undefined));
  take(/\s(?:due\s+)?(today|tod)(?=\s)/i, () => today);
  take(/\s(?:due\s+)?(tomorrow|tmr|tmrw)(?=\s)/i, () => addDays(today, 1));
  take(/\sin\s+(\d{1,3})\s*(d|day|days|w|wk|week|weeks)(?=\s)/i, (m) => addDays(today, Number(m[1]) * (/^w/i.test(m[2]) ? 7 : 1)));
  const weekday = (m: RegExpMatchArray) => {
    const target = DAYS.indexOf(m[1].slice(0, 3).toLowerCase());
    const [y, mo, d] = today.split("-").map(Number);
    const dow = new Date(y, mo - 1, d).getDay();
    return addDays(today, (target - dow + 7) % 7 || 7);
  };
  // Full weekday names anywhere; short ones ("fri") only after due/on/next, so "I sat down" stays text.
  take(/\s(?:due\s+|on\s+|next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?=\s)/i, weekday);
  take(/\s(?:due|on|next)\s+(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?=\s)/i, weekday);
  const text = s.replace(/\s+/g, " ").trim();
  return { text: text || input.trim(), ...(due ? { due } : {}), ...(pri ? { pri } : {}), ...(tags.length ? { tags } : {}) };
}

const PRI_MD = ["", "!low", "!med", "!high"];

export function listToMarkdown(list: TodoList, title?: string): string {
  const lines = [`# ${title ?? list.name}`, ""];
  for (const t of list.tasks) {
    const meta = [t.due ? `@${t.due}` : "", t.pri ? PRI_MD[t.pri] : "", ...(t.tags ?? []).map((g) => `#${g}`)].filter(Boolean).join(" ");
    lines.push(`- [${t.done ? "x" : " "}] ${t.text}${meta ? ` ${meta}` : ""}`);
    for (const s of t.subs ?? []) lines.push(`  - [${s.done ? "x" : " "}] ${s.text}`);
    if (t.notes?.trim()) for (const n of t.notes.trim().split(/\r?\n/)) lines.push(`  > ${n}`);
  }
  return lines.join("\n") + "\n";
}

/** Markdown or plain text to tasks: "- [ ] x", "- x", "1. x", "* x", or bare lines. Indented items become subtasks. */
export function markdownToList(md: string, today = todayIso()): { name?: string; tasks: Task[] } {
  const tasks: Task[] = [];
  let name: string | undefined;
  for (const raw of md.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const h = raw.match(/^\s*#{1,6}\s+(.+)/);
    if (h) {
      if (!name) name = h[1].trim();
      continue;
    }
    const indent = (raw.match(/^\s*/)?.[0] ?? "").replace(/\t/g, "  ").length;
    const note = raw.match(/^\s*>\s?(.*)$/);
    if (note && tasks.length) {
      const last = tasks[tasks.length - 1];
      last.notes = (last.notes ? last.notes + "\n" : "") + note[1];
      continue;
    }
    const m = raw.match(/^\s*(?:[-*+]|\d+[.)])?\s*(?:\[([ xX])\]\s*)?(.*)$/);
    if (!m || !m[2].trim()) continue;
    const done = !!m[1] && m[1] !== " ";
    if (indent >= 2 && tasks.length) {
      const last = tasks[tasks.length - 1];
      (last.subs ??= []).push({ id: uid(), text: m[2].trim().slice(0, 300), done });
      continue;
    }
    const q = quickParse(m[2], today);
    tasks.push({ id: uid(), done, created: Date.now(), ...q, text: q.text.slice(0, 500) });
  }
  return { name, tasks };
}

export type Filter = "all" | "today" | "upcoming" | "overdue" | "done";
export type Sort = "manual" | "due" | "priority";

export function dueState(due: string | undefined, today: string): "overdue" | "today" | "soon" | "later" | null {
  if (!due) return null;
  if (due < today) return "overdue";
  if (due === today) return "today";
  if (due <= addDays(today, 7)) return "soon";
  return "later";
}

export function visible(tasks: Task[], f: Filter, tag: string | null, q: string, sort: Sort, today: string): Task[] {
  const ql = q.trim().toLowerCase();
  let out = tasks.filter((t) => {
    if (f === "done" ? !t.done : f !== "all" && t.done) return false;
    if (f === "today" && !(t.due && t.due <= today)) return false;
    if (f === "upcoming" && !(t.due && t.due > today)) return false;
    if (f === "overdue" && !(t.due && t.due < today)) return false;
    if (tag && !(t.tags ?? []).includes(tag)) return false;
    if (ql && !(t.text.toLowerCase().includes(ql) || (t.notes ?? "").toLowerCase().includes(ql) || (t.tags ?? []).some((g) => g.toLowerCase().includes(ql)))) return false;
    return true;
  });
  if (sort === "due") out = [...out].sort((a, b) => (a.due ?? "9999") .localeCompare(b.due ?? "9999") || (b.pri ?? 0) - (a.pri ?? 0));
  else if (sort === "priority") out = [...out].sort((a, b) => (b.pri ?? 0) - (a.pri ?? 0) || (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  if (f === "all") out = [...out.filter((t) => !t.done), ...out.filter((t) => t.done)];
  return out;
}

export function sampleTasks(today: string): Task[] {
  const now = Date.now();
  return [
    { id: uid(), text: "Send the project proposal", done: false, due: today, pri: 3, tags: ["work"], subs: [{ id: uid(), text: "Add pricing table", done: true }, { id: uid(), text: "Proofread", done: false }], created: now },
    { id: uid(), text: "Book dentist appointment", done: false, due: addDays(today, 2), pri: 2, tags: ["health"], created: now },
    { id: uid(), text: "Buy groceries", done: false, tags: ["home"], notes: "Milk, eggs, spinach, coffee", created: now },
    { id: uid(), text: "Renew library books", done: false, due: addDays(today, -1), pri: 1, created: now },
    { id: uid(), text: "Plan weekend hike", done: true, tags: ["home"], created: now, doneAt: now },
  ];
}
