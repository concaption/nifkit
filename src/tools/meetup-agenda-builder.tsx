"use client";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, PauseCircle, Mic, Plus, Print, Sparkles, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, Field, MoreOptions, Panel, download, fmt, type ToolProps } from "./kit";
import { LabeledSeg, move, SplitLayout, uid } from "./_devdocs/ui";

type Kind = "talk" | "break" | "other";
type Item = { id: string; kind: Kind; title: string; speaker: string; minutes: number };

const EXAMPLE: Item[] = [
  { id: "a", kind: "other", title: "Doors open, pizza and drinks", speaker: "", minutes: 30 },
  { id: "b", kind: "other", title: "Welcome and community news", speaker: "Priya Shah", minutes: 10 },
  { id: "c", kind: "talk", title: "Type-safe APIs with tRPC", speaker: "Marco Rossi", minutes: 25 },
  { id: "d", kind: "break", title: "Break", speaker: "", minutes: 10 },
  { id: "e", kind: "talk", title: "Lightning talk: my first open source PR", speaker: "Aiko Tanaka", minutes: 7 },
  { id: "f", kind: "talk", title: "Postgres indexes you are probably missing", speaker: "Sam Okafor", minutes: 25 },
  { id: "g", kind: "other", title: "Networking", speaker: "", minutes: 30 },
];

const KIND_ICON = { talk: Mic, break: PauseCircle, other: Sparkles } as const;
const NEXT_KIND: Record<Kind, Kind> = { talk: "break", break: "other", other: "talk" };

const nextWeek = () => {
  const d = new Date();
  d.setDate(d.getDate() + ((4 - d.getDay() + 7) % 7 || 7));
  return d.toISOString().slice(0, 10);
};

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

function clock(mins: number, h12: boolean) {
  const m = ((mins % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  if (!h12) return `${String(h).padStart(2, "0")}:${mm}`;
  return `${h % 12 || 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
}

const icsEsc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (line: string) => {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    out.push(rest.slice(0, 73));
    rest = " " + rest.slice(73);
  }
  out.push(rest);
  return out.join("\r\n");
};
function icsStamp(date: string, mins: number) {
  const d = new Date(`${date}T00:00:00`);
  d.setMinutes(mins);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
}
const htmlEsc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

export default function MeetupAgendaBuilder({ t, c }: ToolProps) {
  const [title, setTitle] = useState("Frontend Night #12");
  const [date, setDate] = useState(nextWeek);
  const [start, setStart] = useState("18:30");
  const [place, setPlace] = useState("Hub Coworking, 3rd floor");
  const [items, setItems] = useState<Item[]>(EXAMPLE);
  const [h12, setH12] = useState(false);
  const [icsMode, setIcsMode] = useState<"event" | "items">("event");

  const upd = (id: string, p: Partial<Item>) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const add = (kind: Kind) => setItems((l) => [...l, { id: uid(), kind, title: kind === "break" ? t.breakTitle : "", speaker: "", minutes: kind === "break" ? 10 : kind === "talk" ? 20 : 15 }]);

  const rows = useMemo(() => {
    let at = toMin(start);
    return items.map((it) => {
      const r = { ...it, from: at, to: at + (it.minutes || 0) };
      at = r.to;
      return r;
    });
  }, [items, start]);
  const startMin = toMin(start);
  const endMin = rows.length ? rows[rows.length - 1].to : startMin;
  const total = endMin - startMin;
  const talks = items.filter((i) => i.kind === "talk").length;
  const dateLabel = date ? new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" }) : "";
  const label = (it: Item) => it.title.trim() || t[`k_${it.kind}`];

  const markdown = useMemo(() => {
    const head = [`# ${title.trim() || t.untitled}`, "", [dateLabel, `${clock(startMin, h12)} - ${clock(endMin, h12)}`, place.trim()].filter(Boolean).join(" · "), ""];
    const table = [`| ${t.time} | ${t.item} | ${t.speaker} |`, "| --- | --- | --- |", ...rows.map((r) => `| ${clock(r.from, h12)} - ${clock(r.to, h12)} | ${r.kind === "break" ? `_${label(r)}_` : r.kind === "talk" ? `**${label(r)}**` : label(r)} | ${r.speaker.trim()} |`)];
    return [...head, ...table, ""].join("\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, title, dateLabel, place, h12, t]);

  const ics = useMemo(() => {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const ev = (summary: string, from: number, to: number, desc: string, i: number) =>
      ["BEGIN:VEVENT", `UID:${date}-${from}-${i}@toolkit-agenda`, `DTSTAMP:${stamp}`, `DTSTART:${icsStamp(date, from)}`, `DTEND:${icsStamp(date, to)}`, `SUMMARY:${icsEsc(summary)}`, place.trim() && `LOCATION:${icsEsc(place.trim())}`, desc && `DESCRIPTION:${icsEsc(desc)}`, "END:VEVENT"].filter(Boolean) as string[];
    const agendaText = rows.map((r) => `${clock(r.from, h12)} ${label(r)}${r.speaker.trim() ? ` (${r.speaker.trim()})` : ""}`).join("\n");
    const events = icsMode === "event" ? ev(title.trim() || t.untitled, startMin, endMin, agendaText, 0) : rows.flatMap((r, i) => ev(`${label(r)}${r.speaker.trim() ? ` - ${r.speaker.trim()}` : ""}`, r.from, r.to, title.trim(), i));
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Meetup Agenda//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, title, date, place, icsMode, h12, t]);

  const printable = () => {
    const body = `<h1>${htmlEsc(title.trim() || t.untitled)}</h1><p class="meta">${htmlEsc([dateLabel, `${clock(startMin, h12)} - ${clock(endMin, h12)}`, place.trim()].filter(Boolean).join(" · "))}</p><table>${rows
      .map((r) => `<tr class="${r.kind}"><td class="t">${clock(r.from, h12)}</td><td><strong>${htmlEsc(label(r))}</strong>${r.speaker.trim() ? `<div class="s">${htmlEsc(r.speaker.trim())}</div>` : ""}</td><td class="d">${r.minutes} min</td></tr>`)
      .join("")}</table>`;
    return `<!doctype html><html><head><meta charset="utf-8"><title>${htmlEsc(title)}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:44rem;margin:2.5rem auto;padding:0 1rem;color:#111}h1{font-size:2rem;margin:0}.meta{color:#555;margin:.25rem 0 1.5rem}table{width:100%;border-collapse:collapse}td{padding:.7rem .5rem;border-bottom:1px solid #ddd;vertical-align:top}.t{width:6.5rem;font-variant-numeric:tabular-nums;font-weight:600}.d{text-align:end;color:#666;white-space:nowrap}.s{color:#555;font-size:.9rem}.break td{color:#666;background:#f6f6f6}.break strong{font-weight:500;font-style:italic}</style></head><body>${body}</body></html>`;
  };
  const print = () => {
    const f = document.createElement("iframe");
    f.style.position = "fixed";
    f.style.width = "0";
    f.style.height = "0";
    f.style.border = "0";
    f.srcdoc = printable();
    f.onload = () => {
      f.contentWindow?.print();
      setTimeout(() => f.remove(), 1000);
    };
    document.body.appendChild(f);
  };
  const slug = (title.trim() || "agenda").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "agenda";

  return (
    <SplitLayout
      form={
        <>
          <Panel className="space-y-4">
            <Field label={t.eventTitle} htmlFor="ma-title">
              <input id="ma-title" className="field" dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label={t.date} htmlFor="ma-date">
                <DatePicker id="ma-date" value={date} onChange={setDate} />
              </Field>
              <Field label={t.start} htmlFor="ma-start">
                <TimePicker id="ma-start" value={start} onChange={(v) => setStart(v || "00:00")} />
              </Field>
            </div>
            <Field label={t.place} htmlFor="ma-place">
              <input id="ma-place" className="field" dir="auto" value={place} onChange={(e) => setPlace(e.target.value)} />
            </Field>
          </Panel>
          <Panel className="space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">{t.items}</h2>
            <ol className="divide-y divide-border">
              {rows.map((it, i) => {
                const KindIcon = KIND_ICON[it.kind];
                return (
                  <li key={it.id} className="group flex flex-wrap items-start gap-x-2 gap-y-1 py-2 sm:flex-nowrap">
                    <span className="w-12 shrink-0 pt-2 text-xs font-medium tabular-nums text-text-tertiary" dir="ltr">
                      {clock(it.from, h12)}
                    </span>
                    <IconButton
                      size="sm"
                      variant="secondary"
                      className={cn("mt-0.5 shrink-0", it.kind === "talk" && "text-brand-primary")}
                      label={fmt(t.kindIs, { kind: t[`k_${it.kind}`] })}
                      title={t[`k_${it.kind}`]}
                      onClick={() => upd(it.id, { kind: NEXT_KIND[it.kind] })}
                    >
                      <KindIcon size={15} aria-hidden="true" />
                    </IconButton>
                    <div className="min-w-0 flex-1">
                      <input className={cn("h-9 w-full rounded-lg border border-transparent bg-transparent px-2 text-sm text-text-primary outline-none transition-colors placeholder:text-text-muted hover:border-border focus:border-brand-primary focus:bg-surface-card focus:shadow-focus", it.kind === "talk" && "font-medium", it.kind === "break" && "italic text-text-secondary")} dir="auto" aria-label={t.item} placeholder={t[`k_${it.kind}`]} value={it.title} onChange={(e) => upd(it.id, { title: e.target.value })} />
                      {it.kind !== "break" && (
                        <input className="h-7 w-full rounded-lg border border-transparent bg-transparent px-2 text-[13px] text-text-secondary outline-none transition-colors placeholder:text-text-muted hover:border-border focus:border-brand-primary focus:bg-surface-card focus:shadow-focus" dir="auto" aria-label={t.speaker} placeholder={t.speakerPh} value={it.speaker} onChange={(e) => upd(it.id, { speaker: e.target.value })} />
                      )}
                    </div>
                    <div className="flex basis-full items-center gap-1 ps-[5.5rem] sm:basis-auto sm:ps-0">
                    <div className="w-32 shrink-0">
                      <NumberField aria-label={t.minutes} value={it.minutes} onChange={(v) => upd(it.id, { minutes: v ?? 0 })} min={0} max={600} step={5} />
                    </div>
                    <div className="ms-auto flex shrink-0 opacity-50 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100 sm:ms-0">
                      <IconButton size="sm" label={c.moveUp} disabled={i === 0} onClick={() => setItems((l) => move(l, i, i - 1))}>
                        <ArrowUp size={14} aria-hidden="true" />
                      </IconButton>
                      <IconButton size="sm" label={c.moveDown} disabled={i === rows.length - 1} onClick={() => setItems((l) => move(l, i, i + 1))}>
                        <ArrowDown size={14} aria-hidden="true" />
                      </IconButton>
                      <IconButton size="sm" variant="danger" label={c.remove} onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))}>
                        <Trash2 size={14} aria-hidden="true" />
                      </IconButton>
                    </div>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => add("talk")}>
                <Mic size={15} aria-hidden="true" />
                {t.addTalk}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => add("break")}>
                <PauseCircle size={15} aria-hidden="true" />
                {t.addBreak}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => add("other")}>
                <Plus size={15} aria-hidden="true" />
                {t.addOther}
              </Button>
            </div>
          </Panel>
        </>
      }
      result={
        <>
          <Panel aria-live="polite">
            <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
              <h2 className="min-w-0 text-lg font-semibold text-text-primary" dir="auto">
                {title.trim() || t.untitled}
              </h2>
              <LabeledSeg label={t.clock} value={h12 ? "12" : "24"} onChange={(v) => setH12(v === "12")} options={[{ value: "24", label: "24h" }, { value: "12", label: "12h" }]} />
            </div>
            <p className="text-sm text-text-secondary" dir="auto">
              {[dateLabel, place.trim()].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-1 text-xs text-text-tertiary">{fmt(t.summary, { from: clock(startMin, h12), to: clock(endMin, h12), h: Math.floor(total / 60), m: total % 60, n: talks })}</p>
            <ol className="mt-4 border-s-2 border-border">
              {rows.map((r) => (
                <li key={r.id} className="relative ps-4 pb-3 last:pb-0">
                  <span className={cn("absolute -start-[5px] top-1.5 h-2 w-2 rounded-full", r.kind === "talk" ? "bg-brand-primary" : "bg-border-hover")} aria-hidden="true" />
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <span className="w-24 shrink-0 text-sm font-semibold tabular-nums text-text-primary" dir="ltr">
                      {clock(r.from, h12)}
                    </span>
                    <span className={cn("min-w-0 text-sm", r.kind === "break" ? "italic text-text-tertiary" : "text-text-primary")} dir="auto">
                      {label(r)}
                      {r.speaker.trim() && r.kind !== "break" && <span className="text-text-secondary"> · {r.speaker.trim()}</span>}
                    </span>
                    <span className="ms-auto text-xs tabular-nums text-text-tertiary">{r.minutes} min</span>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>
          <Panel className="space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">{t.export}</h2>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="primary" className="gap-1.5" onClick={print}>
                <Print size={16} aria-hidden="true" />
                {t.print}
              </Button>
              <DownloadButton data={ics} filename={`${slug}.ics`} type="text/calendar;charset=utf-8" c={c} label={t.ics} size="md" />
              <CopyButton text={markdown} c={c} size="md" />
            </div>
            <MoreOptions c={c}>
              <LabeledSeg label={t.icsMode} value={icsMode} onChange={setIcsMode} options={[{ value: "event", label: t.icsEvent }, { value: "items", label: t.icsItems }]} />
              <div className="flex flex-wrap gap-2">
                <DownloadButton data={markdown} filename={`${slug}.md`} type="text/markdown;charset=utf-8" c={c} label="Markdown" />
                <Button type="button" size="sm" variant="secondary" onClick={() => download(printable(), `${slug}.html`, "text/html;charset=utf-8")}>
                  HTML
                </Button>
              </div>
              <textarea readOnly value={markdown} dir="auto" aria-label="Markdown" rows={6} className="code-field w-full bg-surface-section" />
            </MoreOptions>
          </Panel>
        </>
      }
    />
  );
}
