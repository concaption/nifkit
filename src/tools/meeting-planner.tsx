"use client";
import { DatePicker } from "@/components/ui/DatePicker";
import { useEffect, useMemo, useState } from "react";
import { ArrowUp, Link as LinkIcon, Trash2, Check as CheckIcon, Calendar } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Field, copyText, download, fmt, type ToolProps } from "./kit";
import { toInput } from "./dates";
import { allZones, cityName, localZone, offsetLabel, offsetMin, parts, zonedToUtc } from "./_converters-2/tz";
import { intlLocale } from "@/lib/i18n";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const two = (n: number) => String(n).padStart(2, "0");

export default function MeetingPlanner({ t, c }: ToolProps) {
  const zonesAll = useMemo(allZones, []);
  const [zones, setZones] = useState<string[]>([]);
  const [date, setDate] = useState(() => toInput(new Date()));
  const [sel, setSel] = useState<number | null>(null);
  const [ws, setWs] = useState("9");
  const [we, setWe] = useState("17");
  const [linkDone, setLinkDone] = useState(false);

  // Read the shared link (or start with the user's zone and three common ones).
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const z = q.get("zones")?.split(",").filter((x) => x && zonesAll.includes(x));
    if (z?.length) setZones(z);
    else setZones([...new Set([localZone(), "America/New_York", "Europe/London", "Asia/Tokyo"])].filter((x) => zonesAll.includes(x) || x === "UTC"));
    const d = q.get("date");
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) setDate(d);
    const h = Number(q.get("hour"));
    if (q.has("hour") && Number.isInteger(h) && h >= 0 && h < 24) setSel(h);
    const a = Number(q.get("ws")),
      b = Number(q.get("we"));
    if (q.has("ws") && a >= 0 && a < 24) setWs(String(a));
    if (q.has("we") && b > 0 && b <= 24) setWe(String(b));
  }, [zonesAll]);

  const shareUrl = () => {
    const q = new URLSearchParams(location.search);
    q.set("zones", zones.join(","));
    q.set("date", date);
    if (sel != null) q.set("hour", String(sel));
    else q.delete("hour");
    q.set("ws", ws);
    q.set("we", we);
    return `${location.origin}${location.pathname}?${q.toString().replace(/%2F/g, "/").replace(/%2C/g, ",")}`;
  };
  useEffect(() => {
    if (zones.length) history.replaceState(null, "", shareUrl().replace(location.origin, ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zones, date, sel, ws, we]);

  const base = zones[0] ?? "UTC";
  const [Y, M, D] = date.split("-").map(Number);
  const valid = Number.isFinite(Y) && Number.isFinite(M) && Number.isFinite(D) && !!Y;
  const midnight = valid ? zonedToUtc(Y, M, D, 0, 0, base) : 0;
  const cols = HOURS.map((h) => midnight + h * 3600000);
  const W0 = Number(ws),
    W1 = Number(we);
  const kind = (h: number) => (h >= W0 && h < W1 ? "work" : h >= 7 && h < 22 ? "edge" : "night");
  const grid = zones.map((z) =>
    cols.map((ms) => {
      const p = parts(ms, z);
      const dayDiff = valid ? Math.round((Date.UTC(p.y, p.mo - 1, p.d) - Date.UTC(Y, M - 1, D)) / 86400000) : 0;
      return { p, dayDiff, k: kind(p.h + p.mi / 60) };
    }),
  );
  const overlap = HOURS.map((i) => zones.length > 0 && grid.every((row) => row[i].k === "work"));
  const lang = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || undefined : undefined;
  const full = (ms: number, z: string) => new Date(ms).toLocaleString(lang, { timeZone: z, weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

  const summary =
    sel != null
      ? zones.map((z) => `${cityName(z)}: ${full(cols[sel], z)} (${offsetLabel(offsetMin(cols[sel], z))})`).join("\n")
      : "";

  const ics = () => {
    if (sel == null) return;
    const s = new Date(cols[sel]);
    const e = new Date(cols[sel] + 3600000);
    const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const body = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Nifkit//Meeting Planner//EN",
      "BEGIN:VEVENT",
      `UID:${f(s)}-${Math.random().toString(36).slice(2)}@nifkit`,
      `DTSTAMP:${f(new Date())}`,
      `DTSTART:${f(s)}`,
      `DTEND:${f(e)}`,
      `SUMMARY:${t.meeting}`,
      `DESCRIPTION:${summary.replace(/\n/g, "\\n")}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    download(body, "meeting.ics", "text/calendar;charset=utf-8");
  };

  const hourOpts = Array.from({ length: 25 }, (_, i) => ({ value: String(i), label: `${two(i)}:00` }));
  const addOpts = zonesAll.filter((z) => !zones.includes(z)).map((z) => ({ value: z, label: z.replace(/_/g, " ") }));

  return (
    <div className="space-y-4">
      <div className="panel grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t.date} htmlFor="mp-date">
          <DatePicker id="mp-date" value={date} onChange={setDate} />
        </Field>
        <Select className="py-2.5 text-sm" label={t.addZone} value="" placeholder={t.addZonePh} onChange={(v) => v && setZones((z) => [...z, v])} options={addOpts} searchable />
        <Select className="py-2.5 text-sm" label={t.workStart} value={ws} onChange={setWs} options={hourOpts.slice(0, 24)} />
        <Select className="py-2.5 text-sm" label={t.workEnd} value={we} onChange={setWe} options={hourOpts.slice(1)} />
      </div>

      {zones.length > 0 && valid && (
        <div className="panel p-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 text-xs text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-semantic-success/30" aria-hidden="true" />
              {t.legendWork}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-semantic-warning/25" aria-hidden="true" />
              {t.legendEdge}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-surface-section" aria-hidden="true" />
              {t.legendNight}
            </span>
            <span className="ms-auto text-text-tertiary">{t.clickHint}</span>
          </div>
          <div className="overflow-x-auto" dir="ltr">
            <table className="border-separate border-spacing-0 text-xs tabular-nums">
              <tbody>
                {zones.map((z, zi) => {
                  const off = offsetMin(cols[sel ?? 12], z);
                  return (
                    <tr key={z}>
                      <th scope="row" className="sticky start-0 z-10 min-w-[170px] max-w-[200px] border-b border-border bg-surface-card px-3 py-2 text-start font-normal">
                        <div className="flex items-center gap-1">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-medium text-text-primary">
                              {cityName(z)}
                              {zi === 0 && <span className="ms-1 text-[11px] font-normal text-brand-primary">{t.baseTag}</span>}
                            </div>
                            <div className="truncate text-[11px] text-text-tertiary">{offsetLabel(off)}</div>
                          </div>
                          {zi > 0 && (
                            <IconButton label={fmt(t.makeBase, { city: cityName(z) })} size="sm" variant="ghost" onClick={() => setZones((zs) => [z, ...zs.filter((x) => x !== z)])}>
                              <ArrowUp size={13} aria-hidden="true" />
                            </IconButton>
                          )}
                          <IconButton label={fmt(t.removeZone, { city: cityName(z) })} size="sm" variant="danger" onClick={() => setZones((zs) => zs.filter((x) => x !== z))}>
                            <Trash2 size={13} aria-hidden="true" />
                          </IconButton>
                        </div>
                      </th>
                      {grid[zi].map((cell, i) => (
                        <td key={i} className="border-b border-border p-0">
                          <button
                            type="button"
                            onClick={() => setSel(sel === i ? null : i)}
                            aria-pressed={sel === i}
                            aria-label={`${cityName(z)} ${two(cell.p.h)}:${two(cell.p.mi)}`}
                            className={cn(
                              "flex h-11 w-11 flex-col items-center justify-center border-s border-border/60 focus-visible:shadow-focus focus-visible:outline-none",
                              cell.k === "work" ? "bg-semantic-success/20 text-text-primary" : cell.k === "edge" ? "bg-semantic-warning/15 text-text-primary" : "bg-surface-section text-text-tertiary",
                              overlap[i] && "font-semibold",
                              sel === i && "ring-2 ring-inset ring-brand-primary",
                            )}
                          >
                            <span>{cell.p.mi ? `${cell.p.h}:${two(cell.p.mi)}` : cell.p.h}</span>
                            {cell.dayDiff !== 0 && <span className="text-[9px] leading-none text-text-tertiary">{cell.dayDiff > 0 ? `+${cell.dayDiff}d` : `${cell.dayDiff}d`}</span>}
                          </button>
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr>
                  <th scope="row" className="sticky start-0 z-10 bg-surface-card px-3 py-2 text-start text-[11px] font-normal text-text-secondary">
                    {t.overlap}
                  </th>
                  {overlap.map((o, i) => (
                    <td key={i} className="p-0 text-center">
                      {o && <CheckIcon size={14} className="mx-auto text-semantic-success" aria-label={t.overlap} />}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-sm text-text-secondary" aria-live="polite">
        {overlap.some(Boolean)
          ? fmt(t.overlapCount, { n: overlap.filter(Boolean).length })
          : zones.length > 1
            ? t.noOverlap
            : t.addMore}
      </p>

      {sel != null && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{t.selected}</h2>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={summary} c={c} />
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={ics}>
                <Calendar size={15} aria-hidden="true" />
                {t.ics}
              </Button>
            </div>
          </div>
          <ul className="space-y-1.5">
            {zones.map((z) => (
              <li key={z} className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="text-text-secondary">{cityName(z)}</span>
                <span className="font-mono tabular-nums text-text-primary" dir="ltr">
                  {full(cols[sel], z)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          className="gap-1.5"
          disabled={!zones.length}
          onClick={async () => {
            await copyText(shareUrl());
            setLinkDone(true);
            setTimeout(() => setLinkDone(false), 1500);
          }}
        >
          {linkDone ? <CheckIcon size={15} aria-hidden="true" /> : <LinkIcon size={15} aria-hidden="true" />}
          {linkDone ? c.copied : t.copyLink}
        </Button>
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
