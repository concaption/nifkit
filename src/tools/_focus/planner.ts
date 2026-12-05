// Study planner engine: exam date + subjects (with a weight) -> a day-by-day schedule of study sessions working
// back from the exam. The last days before the exam are reserved for review of every subject. Subjects are spread
// with smooth weighted round robin, so heavy subjects come up more often without clumping on the same days.

export type Subject = { id: string; name: string; weight: number };
export type PlanInput = {
  start: string;
  exam: string;
  subjects: Subject[];
  hours: number;
  session: number;
  brk: number;
  at: string;
  off: number[];
  review: number;
};
export type Session = { subject: string; kind: "study" | "review"; start: string; end: string };
export type PlanDay = { date: string; sessions: Session[] };
export type Plan = { days: PlanDay[]; perSubject: Record<string, number>; totalMin: number; error?: "dates" | "noDays" | "noSubjects" };

const parse = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Smooth weighted round robin: yields subject ids in a well-spread order. */
function* swrr(items: { id: string; w: number }[]) {
  const cur = new Map(items.map((i) => [i.id, 0]));
  const total = items.reduce((a, i) => a + i.w, 0);
  if (!total) return;
  for (;;) {
    let best: { id: string; w: number } | null = null;
    for (const i of items) {
      cur.set(i.id, cur.get(i.id)! + i.w);
      if (!best || cur.get(i.id)! > cur.get(best.id)!) best = i;
    }
    cur.set(best!.id, cur.get(best!.id)! - total);
    yield best!.id;
  }
}

export function buildPlan(inp: PlanInput): Plan {
  const subjects = inp.subjects.filter((s) => s.name.trim());
  const empty: Plan = { days: [], perSubject: {}, totalMin: 0 };
  if (!subjects.length) return { ...empty, error: "noSubjects" };
  if (!/^\d{4}-\d\d-\d\d$/.test(inp.start) || !/^\d{4}-\d\d-\d\d$/.test(inp.exam) || inp.exam <= inp.start) return { ...empty, error: "dates" };
  const days: string[] = [];
  for (let d = parse(inp.start); key(d) < inp.exam && days.length < 730; d.setDate(d.getDate() + 1)) if (!inp.off.includes(d.getDay())) days.push(key(d));
  if (!days.length) return { ...empty, error: "noDays" };

  const block = inp.session + inp.brk;
  const perDay = Math.max(1, Math.floor((inp.hours * 60 + inp.brk) / block));
  const reviewN = Math.min(inp.review, Math.max(0, days.length - 1));
  const studyDays = days.slice(0, days.length - reviewN);
  const reviewDays = days.slice(days.length - reviewN);
  const [h, m] = inp.at.split(":").map(Number);
  const startMin = (h || 0) * 60 + (m || 0);
  const perSubject: Record<string, number> = {};
  const names = new Map(subjects.map((s) => [s.id, s.name.trim()]));

  const fill = (list: string[], kind: Session["kind"]) => {
    const order = swrr(subjects.map((s) => ({ id: s.id, w: Math.max(1, s.weight) })));
    return list.map((date) => {
      const sessions: Session[] = [];
      let last = "";
      for (let i = 0; i < perDay; i++) {
        let id = order.next().value as string;
        // Avoid the same subject twice in a row when there is a choice.
        if (id === last && subjects.length > 1) id = order.next().value as string;
        last = id;
        const s0 = startMin + i * block;
        sessions.push({ subject: names.get(id)!, kind, start: hm(s0), end: hm(s0 + inp.session) });
        perSubject[names.get(id)!] = (perSubject[names.get(id)!] ?? 0) + inp.session;
      }
      return { date, sessions };
    });
  };
  const out = [...fill(studyDays, "study"), ...fill(reviewDays, "review")];
  return { days: out, perSubject, totalMin: out.length * perDay * inp.session };
}

/* ---------- Export ---------- */

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const icsLocal = (date: string, time: string) => `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;
const fold = (line: string) => {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = " " + rest.slice(74);
  }
  out.push(rest);
  return out.join("\r\n");
};

/** iCalendar file: one event per session in floating local time, plus an all-day exam event. */
export function toIcs(plan: Plan, exam: string, labels: { study: string; review: string; exam: string }) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Study planner//EN", "CALSCALE:GREGORIAN"];
  plan.days.forEach((d) =>
    d.sessions.forEach((s, i) => {
      const endDate = s.end < s.start ? key(new Date(parse(d.date).getTime() + 86400000)) : d.date;
      lines.push("BEGIN:VEVENT", `UID:${d.date}-${i}-${Math.random().toString(36).slice(2, 8)}@nifkit.com`, `DTSTAMP:${stamp}`, `DTSTART:${icsLocal(d.date, s.start)}`, `DTEND:${icsLocal(endDate, s.end)}`, fold(`SUMMARY:${icsText(`${s.kind === "review" ? labels.review : labels.study}: ${s.subject}`)}`), "END:VEVENT");
    }),
  );
  const next = key(new Date(parse(exam).getTime() + 86400000));
  lines.push("BEGIN:VEVENT", `UID:exam-${exam}@nifkit.com`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${exam.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${next.replace(/-/g, "")}`, fold(`SUMMARY:${icsText(labels.exam)}`), "END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

export function toCsv(plan: Plan, labels: { study: string; review: string }) {
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = ["date,start,end,type,subject"];
  plan.days.forEach((d) => d.sessions.forEach((s) => rows.push([d.date, s.start, s.end, s.kind === "review" ? labels.review : labels.study, s.subject].map(cell).join(","))));
  return rows.join("\n") + "\n";
}
