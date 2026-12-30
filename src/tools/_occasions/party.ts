// Party planner: data model, suggested tasks, budget split, food amounts, calendar file and CSV. No browser APIs.
import { addDays, dayDiff, isoDay, num, str, uid, type Named } from "../_tk-productivity/store";

export const TYPES = ["birthday", "kids", "wedding", "baby", "graduation", "anniversary", "newyear", "dinner", "housewarming", "holiday", "other"] as const;
export type PartyType = (typeof TYPES)[number];
export const RSVPS = ["none", "yes", "maybe", "no"] as const;
export type Rsvp = (typeof RSVPS)[number];
export const CATS = ["place", "food", "drinks", "cake", "decor", "fun", "music", "photo", "outfit", "invites", "gifts", "other"] as const;
export type Cat = (typeof CATS)[number];

/** `off` = days before the party (negative = after). `key` marks a suggested task, so changing the party type can swap it;
 * `pin` means the person chose the day, so nothing moves it. */
export type Task = { id: string; key?: string; text: string; off: number; done: boolean; pin?: boolean };
export type Guest = { id: string; name: string; rsvp: Rsvp; adults: number; kids: number; diet: string };
export type Cost = { id: string; cat: Cat; label: string; est: number; act: number; paid: boolean };
export type Slot = { id: string; time: string; text: string };
export type Party = Named & {
  type: PartyType;
  date: string;
  time: string;
  hours: number;
  place: string;
  currency: string;
  budget: number;
  tasks: Task[];
  guests: Guest[];
  costs: Cost[];
  slots: Slot[];
  food: { people: "coming" | "all" | "own"; adults: number; kids: number; meal: boolean; alcohol: boolean };
};
export const MAX = { tasks: 150, guests: 500, costs: 100, slots: 60 };

const home: PartyType[] = ["birthday", "kids", "baby", "graduation", "anniversary", "newyear", "dinner", "housewarming", "holiday", "other"];
const not = (...x: PartyType[]) => home.filter((t) => !x.includes(t));
/** Suggested tasks: [key, days before, party types]. The text of each is `task_<key>` in the messages. */
export const TEMPLATE: [string, number, readonly PartyType[]][] = [
  ["weddingBudget", 330, ["wedding"]],
  ["weddingGuests", 330, ["wedding"]],
  ["weddingVenue", 300, ["wedding"]],
  ["photographer", 240, ["wedding"]],
  ["officiant", 240, ["wedding"]],
  ["caterer", 210, ["wedding"]],
  ["saveDates", 210, ["wedding"]],
  ["outfits", 210, ["wedding"]],
  ["flowers", 150, ["wedding"]],
  ["weddingMusic", 150, ["wedding"]],
  ["weddingCake", 120, ["wedding"]],
  ["trip", 120, ["wedding"]],
  ["rings", 75, ["wedding"]],
  ["weddingInvites", 70, ["wedding"]],
  ["licence", 45, ["wedding"]],
  ["seating", 14, ["wedding"]],
  ["vows", 14, ["wedding"]],
  ["rehearsal", 1, ["wedding"]],
  ["budget", 42, home],
  ["guestList", 42, home],
  ["place", 40, not("housewarming")],
  ["theme", 35, not("dinner", "housewarming", "anniversary")],
  ["invites", 28, home],
  ["helpers", 21, not("dinner")],
  ["games", 21, ["kids", "birthday", "baby"]],
  ["menu", 14, home],
  ["cake", 14, ["birthday", "kids", "baby", "graduation", "anniversary"]],
  ["decor", 14, not("dinner")],
  ["slideshow", 14, ["graduation", "anniversary"]],
  ["replies", 10, ["wedding", ...home]],
  ["diets", 10, ["wedding", ...home]],
  ["partyBags", 7, ["kids"]],
  ["playlist", 5, not("kids")],
  ["neighbours", 4, ["birthday", "newyear", "housewarming", "graduation"]],
  ["countdown", 3, ["newyear"]],
  ["shop", 2, home],
  ["clean", 1, home],
  ["chill", 1, home],
  ["setup", 0, home],
  ["thanks", -5, ["wedding", ...home]],
];

/** Squeeze the days-before numbers into the time that is left, so a party in ten days does not start with overdue tasks. */
export function fitOffsets(offs: number[], lead: number): number[] {
  const max = Math.max(0, ...offs);
  if (lead < 0 || max <= lead) return offs;
  return offs.map((o) => (o <= 0 ? o : Math.max(o > 1 && lead > 1 ? 1 : 0, Math.round((o * lead) / max))));
}

/** Tasks for a party type. Keeps everything the person added, edited or finished. `lead` = days left, or null without a date. */
export function suggest(old: Task[], type: PartyType, words: Record<string, string>, lead: number | null): Task[] {
  const mine = old.filter((t) => !t.key || t.done || t.pin || t.text !== words[`task_${t.key}`]);
  const have = new Set(mine.map((t) => t.key));
  const list = TEMPLATE.filter(([k, , types]) => types.includes(type) && !have.has(k));
  const offs = lead == null ? list.map((x) => x[1]) : fitOffsets(list.map((x) => x[1]), lead);
  return [...mine, ...list.map(([key], i) => ({ id: uid(), key, text: words[`task_${key}`] ?? key, off: offs[i], done: false }))].sort((a, b) => b.off - a.off).slice(0, MAX.tasks);
}

/** Move the suggested tasks to a new party date. Finished tasks and days chosen by hand stay. */
export function retime(tasks: Task[], lead: number | null): Task[] {
  const base = new Map(TEMPLATE.map(([k, off]) => [k, off]));
  const auto = tasks.filter((t) => t.key && base.has(t.key) && !t.done && !t.pin);
  const offs = auto.map((t) => base.get(t.key!)!);
  const fit = lead == null ? offs : fitOffsets(offs, lead);
  const by = new Map(auto.map((t, i) => [t.id, fit[i]]));
  return tasks.map((t) => (by.has(t.id) ? { ...t, off: by.get(t.id)! } : t));
}

/** Spread the open tasks over the days that are left. */
export function respread(tasks: Task[], lead: number): Task[] {
  const open = tasks.filter((t) => !t.done);
  const offs = fitOffsets(open.map((t) => t.off), Math.max(0, lead));
  const by = new Map(open.map((t, i) => [t.id, offs[i]]));
  return tasks.map((t) => (by.has(t.id) ? { ...t, off: by.get(t.id)! } : t));
}

export type Group = "overdue" | "week" | "later" | "day" | "after" | "done";
export const GROUPS: Group[] = ["overdue", "week", "later", "day", "after", "done"];
/** Which part of the checklist a task belongs to. Without a date nothing can be overdue. */
export function groupOf(t: Task, date: string, today: string): Group {
  if (t.done) return "done";
  if (date) {
    const left = dayDiff(today, addDays(date, -t.off));
    if (left < 0) return "overdue";
    if (t.off === 0) return "day";
    if (t.off < 0) return "after";
    return left <= 7 ? "week" : "later";
  }
  return t.off === 0 ? "day" : t.off < 0 ? "after" : "later";
}

export function headcount(guests: Guest[]) {
  const n = { yes: 0, maybe: 0, no: 0, none: 0, adults: 0, kids: 0, allAdults: 0, allKids: 0 };
  for (const g of guests) {
    const people = g.adults + g.kids;
    n[g.rsvp] += people;
    if (g.rsvp === "yes") {
      n.adults += g.adults;
      n.kids += g.kids;
    }
    if (g.rsvp !== "no") {
      n.allAdults += g.adults;
      n.allKids += g.kids;
    }
  }
  return n;
}

/** Names pasted one per line (or separated by commas or semicolons). "Sara +2" is Sara and two more adults. */
export function parseNames(text: string): Pick<Guest, "name" | "adults">[] {
  return text
    .split(/[\n,;،؛、]+/)
    .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(.*\S)\s*\+\s*(\d{1,2})$/.exec(s);
      return { name: (m ? m[1] : s).slice(0, 80), adults: m ? 1 + Number(m[2]) : 1 };
    });
}

const SPLIT: Partial<Record<Cat, number>> = { place: 20, food: 30, drinks: 12, cake: 8, decor: 10, fun: 10, invites: 3, other: 7 };
const SPLIT_WEDDING: Partial<Record<Cat, number>> = { place: 27, food: 25, drinks: 8, photo: 11, decor: 9, outfit: 7, music: 6, cake: 2, invites: 2, other: 3 };
/** A starting split of the budget by category, in whole units that add up to the budget exactly. */
export function splitBudget(total: number, type: PartyType): { cat: Cat; est: number }[] {
  const parts = Object.entries(type === "wedding" ? SPLIT_WEDDING : SPLIT) as [Cat, number][];
  const step = total >= 1000 ? 10 : 1;
  const out = parts.map(([cat, pc]) => ({ cat, est: Math.floor((total * pc) / 100 / step) * step }));
  const rest = total - out.reduce((s, x) => s + x.est, 0);
  const last = out[out.length - 1];
  last.est = Math.round((last.est + rest) * 100) / 100;
  return out;
}

export function totals(costs: Cost[]) {
  let est = 0, act = 0, due = 0, likely = 0;
  for (const c of costs) {
    est += c.est;
    act += c.act;
    // What it will cost: the real price once known, the estimate until then.
    likely += c.act || c.est;
    if (!c.paid) due += c.act || c.est;
  }
  return { est, act, due, likely };
}

export type Food = { drinks: number; alcohol: number; ice: number; snacks: number; mains: number; pizzas: number; cake: number; cups: number };
/** Common hosting rules of thumb: one drink per hour plus one on arrival, 3 slices of pizza per adult and 2 per child. */
export function foodFor(adults: number, kids: number, hours: number, meal: boolean, alcohol: boolean): Food {
  const people = adults + kids;
  const h = Math.max(1, hours);
  const adultDrinks = adults * (h + 1);
  const wine = alcohol ? Math.round(adultDrinks / 2) : 0;
  const bites = meal ? 4 : 6 + 2 * Math.min(6, h);
  return {
    drinks: Math.ceil(adultDrinks - wine + kids * h),
    alcohol: wine,
    ice: Math.ceil(people * 0.5),
    snacks: Math.ceil(adults * bites + kids * bites * 0.5),
    mains: meal ? Math.ceil(adults + kids * 0.6) : 0,
    pizzas: meal ? Math.ceil((adults * 3 + kids * 2) / 8) : 0,
    cake: Math.ceil(people * 1.1),
    cups: Math.ceil(people * 2),
  };
}

export const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const clock = (m: number) => {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};
/** Order of the day: times before 5 in the morning belong to the night of the party. */
export const slotOrder = (t: string) => (mins(t) + 1440 - 300) % 1440;
export function suggestSlots(time: string, hours: number, type: PartyType, words: Record<string, string>): Slot[] {
  const s = mins(time || "18:00");
  const len = Math.max(1, hours) * 60;
  const list: [string, number][] =
    type === "wedding"
      ? [["ready", -240], ["setup", -120], ["arrive", -30], ["ceremony", 0], ["photos", 45], ["meal", 120], ["toast", 180], ["dance", 210], ["cake", len - 60], ["end", len]]
      : [["setup", -120], ["ready", -30], ["arrive", 0], ["games", 30], ["meal", Math.min(75, len / 3)], ["toast", len / 2], ["cake", len / 2 + 15], ["end", len], ["tidy", len + 15]];
  const skip = type === "dinner" ? ["games", "cake"] : type === "kids" ? ["toast"] : type === "newyear" ? ["games", "toast", "cake"] : [];
  if (type === "newyear" && s + len > 1440 && s < 1440) list.push(["midnight", 1440 - s]);
  return list
    .filter(([k]) => !skip.includes(k))
    .map(([k, m]) => ({ id: uid(), time: clock(Math.round((s + m) / 5) * 5), text: words[`slot_${k}`] ?? k }))
    .sort((a, b) => slotOrder(a.time) - slotOrder(b.time));
}

/* ------------------------------------------------------------ files */

/** One CSV cell. A leading = + - @ would run as a formula in a spreadsheet, so it gets an apostrophe. */
export const cell = (v: string | number) => {
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const csv = (rows: (string | number)[][]) => "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

export const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, "\\$&");
/** Lines longer than 75 bytes must be folded. */
export function fold(line: string) {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  let n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      n = 0;
    }
    cur += ch;
    n += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}
/** The party and its open tasks as a calendar file. Times are "floating": they mean the clock at the place of the party. */
export function ics(p: Party, title: string, stamp: string): string {
  const d = (iso: string) => iso.replace(/-/g, "");
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Party planner//EN", "CALSCALE:GREGORIAN"];
  const ev = (id: string, lines: string[]) => L.push("BEGIN:VEVENT", `UID:${id}@party-planner.nifkit`, `DTSTAMP:${stamp}`, ...lines, "END:VEVENT");
  const when = p.time
    ? (() => {
        const end = mins(p.time) + Math.max(0.5, p.hours) * 60;
        return [`DTSTART:${d(p.date)}T${p.time.replace(":", "")}00`, `DTEND:${d(addDays(p.date, Math.floor(end / 1440)))}T${clock(end).replace(":", "")}00`];
      })()
    : [`DTSTART;VALUE=DATE:${d(p.date)}`, `DTEND;VALUE=DATE:${d(addDays(p.date, 1))}`];
  ev(p.id, [...when, `SUMMARY:${icsText(title)}`, ...(p.place ? [`LOCATION:${icsText(p.place)}`] : [])]);
  for (const t of p.tasks)
    if (!t.done && t.text.trim()) {
      const due = addDays(p.date, -t.off);
      ev(`${p.id}-${t.id}`, [`DTSTART;VALUE=DATE:${d(due)}`, `DTEND;VALUE=DATE:${d(addDays(due, 1))}`, `SUMMARY:${icsText(t.text)}`, "TRANSP:TRANSPARENT"]);
    }
  return [...L, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}

/* ------------------------------------------------------------ stored data */

const one = <T extends string>(v: unknown, of: readonly T[], d: T): T => (of.includes(v as T) ? (v as T) : d);
const hhmm = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "");
const amount = (v: unknown, max = 1e9) => Math.min(max, Math.max(0, num(v)));
const rows = <T,>(v: unknown, max: number, f: (x: Record<string, unknown>) => T): T[] => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === "object").map((x) => f(x as Record<string, unknown>)) : []);

export function newParty(type: PartyType, words: Record<string, string>, currency = "USD"): Party {
  return { id: uid(), name: "", type, date: "", time: "18:00", hours: 4, place: "", currency, budget: 0, tasks: suggest([], type, words, null), guests: [], costs: [], slots: [], food: { people: "coming", adults: 10, kids: 0, meal: true, alcohol: false } };
}

/** Validate a stored or imported party; null when it is not one. */
export function parseParty(v: unknown): Party | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.tasks) || !Array.isArray(o.guests)) return null;
  const f = (o.food ?? {}) as Record<string, unknown>;
  const seen = new Set<string>();
  // Ids are used as list keys, so they have to be there and be different.
  const id = (x: unknown) => {
    let s = str(x, 40);
    if (!s || seen.has(s)) s = uid();
    seen.add(s);
    return s;
  };
  return {
    id: str(o.id, 40) || uid(),
    name: str(o.name, 80),
    type: one(o.type, TYPES, "other"),
    date: isoDay(o.date) ?? "",
    time: hhmm(o.time),
    hours: Math.min(24, Math.max(0.5, num(o.hours, 4))),
    place: str(o.place, 200),
    currency: /^[A-Z]{3}$/.test(str(o.currency)) ? (o.currency as string) : "USD",
    budget: amount(o.budget),
    tasks: rows(o.tasks, MAX.tasks, (t) => ({ id: id(t.id), ...(typeof t.key === "string" ? { key: str(t.key, 30) } : {}), ...(t.pin === true ? { pin: true } : {}), text: str(t.text, 200), off: Math.round(Math.max(-365, Math.min(1000, num(t.off)))), done: t.done === true })),
    guests: rows(o.guests, MAX.guests, (g) => ({ id: id(g.id), name: str(g.name, 80), rsvp: one(g.rsvp, RSVPS, "none"), adults: Math.round(amount(g.adults, 99)), kids: Math.round(amount(g.kids, 99)), diet: str(g.diet, 120) })),
    costs: rows(o.costs, MAX.costs, (c) => ({ id: id(c.id), cat: one(c.cat, CATS, "other"), label: str(c.label, 80), est: amount(c.est), act: amount(c.act), paid: c.paid === true })),
    slots: rows(o.slots, MAX.slots, (s) => ({ id: id(s.id), time: hhmm(s.time) || "12:00", text: str(s.text, 160) })),
    food: { people: one(f.people, ["coming", "all", "own"] as const, "coming"), adults: Math.round(amount(f.adults, 5000)), kids: Math.round(amount(f.kids, 5000)), meal: f.meal !== false, alcohol: f.alcohol === true },
  };
}
