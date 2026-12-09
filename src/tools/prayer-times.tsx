"use client";
// Prayer times: today's five prayers with a live countdown to the next one, a monthly timetable
// (CSV and print), every major calculation method and per-prayer adjustments. Calculated on the device.
import { useEffect, useMemo, useRef, useState } from "react";
import { play } from "@/lib/ui-sound";
import { CalendarPlus, ChevronLeft, ChevronRight, Info, Moon, Print, Sun } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { DownloadButton, MoreOptions, download, ProgressBar, Segmented, fmt, type ToolProps } from "./kit";
import { useNow } from "./_utilities-2/hooks";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { prayerTimes, type HighLat, type PrayerKey, type Times } from "./_islamic/astro";
import { METHOD_IDS, defaultAsr, defaultMethod, methodAngles, methodOf, type MethodId } from "./_islamic/methods";
import { PlacePicker, placeTx, usePlace, type Place } from "./_islamic/location";
import { DAY, toHijri } from "./_islamic/hijri";
import { clockTime, countdown, esc, gregLabel, hijriLabel, num, pageLang, printHtml, weekday, ymdIn } from "./_islamic/format";

type Settings = {
  method: string; // "auto" or a MethodId
  asr: "auto" | "standard" | "hanafi";
  highLat: HighLat;
  clock: "auto" | "12" | "24";
  imsak: boolean;
  midnight: boolean;
  lastThird: boolean;
  notify: boolean;
  imsakMin: number;
  hijriAdj: number;
  fajrAngle: number;
  ishaAngle: number;
  adjFajr: number;
  adjSunrise: number;
  adjDhuhr: number;
  adjAsr: number;
  adjMaghrib: number;
  adjIsha: number;
};
const DEFAULTS: Settings = { method: "auto", asr: "auto", highLat: "angle", clock: "auto", imsak: false, midnight: false, lastThird: false, notify: false, imsakMin: 10, hijriAdj: 0, fajrAngle: 18, ishaAngle: 17, adjFajr: 0, adjSunrise: 0, adjDhuhr: 0, adjAsr: 0, adjMaghrib: 0, adjIsha: 0 };

const FIVE = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
const ADJ = [
  ["fajr", "adjFajr"],
  ["sunrise", "adjSunrise"],
  ["dhuhr", "adjDhuhr"],
  ["asr", "adjAsr"],
  ["maghrib", "adjMaghrib"],
  ["isha", "adjIsha"],
] as const;

export default function PrayerTimes({ t, c }: ToolProps) {
  const lang = pageLang();
  const now = useNow(1000);
  const { place, setCity, setPoint } = usePlace();
  const [s, set, reset, changed] = useStoredSettings("prayer-times", DEFAULTS);
  const [offset, setOffset] = useState(0); // days from today

  const methodId = (s.method === "auto" ? defaultMethod(place?.cc ?? "") : s.method) as MethodId;
  const asr = s.asr === "auto" ? defaultAsr(place?.cc ?? "") : s.asr;
  const calc = useMemo(() => {
    if (!place) return null;
    const method = methodOf(methodId, s.fajrAngle, s.ishaAngle);
    const tune = { fajr: s.adjFajr, sunrise: s.adjSunrise, dhuhr: s.adjDhuhr, asr: s.adjAsr, maghrib: s.adjMaghrib, isha: s.adjIsha };
    return (day: number): Times => {
      const d = new Date(day);
      const ramadan = toHijri(day, "islamic-umalqura", s.hijriAdj).m === 9;
      return prayerTimes(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), place.lat, place.lng, { method, asr, highLat: s.highLat, imsakMin: s.imsakMin, tune, ramadan });
    };
  }, [place, methodId, asr, s]);

  // Prayer-time alerts while the page is open: a system notification (if allowed) and a short chime.
  const fired = useRef(0);
  const nowMsTop = now?.getTime() ?? 0;
  useEffect(() => {
    if (!s.notify || !place || !calc || !nowMsTop) return;
    const p = ymdIn(nowMsTop, place.tz);
    const tm = calc(Date.UTC(p.y, p.m - 1, p.d));
    for (const k of FIVE) {
      const at = tm[k];
      if (at <= nowMsTop && nowMsTop - at < 60_000 && fired.current !== at) {
        fired.current = at;
        play("done", true);
        try {
          if ("Notification" in window && Notification.permission === "granted") new Notification(fmt(t.notifyTitle, { prayer: t[k] }), { body: `${place.name} · ${clockTime(at, place.tz, s.clock, lang)}`, tag: `prayer-${k}` });
        } catch {
          /* some browsers only allow notifications from a service worker */
        }
      }
    }
  }, [nowMsTop, s.notify, s.clock, place, calc, t, lang]);
  const [denied, setDenied] = useState(false);
  const toggleNotify = async (v: boolean) => {
    setDenied(false);
    if (v && "Notification" in window && Notification.permission === "default") {
      const r = await Notification.requestPermission().catch(() => "denied" as NotificationPermission);
      if (r === "denied") setDenied(true);
    } else if (v && "Notification" in window && Notification.permission === "denied") setDenied(true);
    set({ notify: v });
  };

  if (!place || !calc || !now) return <div className="panel h-72 skeleton" aria-busy="true" />;

  const today = (() => {
    const p = ymdIn(now.getTime(), place.tz);
    return Date.UTC(p.y, p.m - 1, p.d);
  })();
  const day = today + offset * DAY;
  const times = calc(day);
  const hijri = toHijri(day, "islamic-umalqura", s.hijriAdj);
  const ramadan = hijri.m === 9;

  // Next prayer (today's, or tomorrow's fajr) and the one before it, for the countdown and progress.
  const nowMs = now.getTime();
  const todays = calc(today);
  const seq = [...FIVE.map((k) => ({ k, at: todays[k] })), { k: "fajr" as const, at: calc(today + DAY).fajr }];
  const ni = seq.findIndex((x) => x.at > nowMs);
  const next = seq[ni];
  const prevAt = ni > 0 ? seq[ni - 1].at : calc(today - DAY).isha;
  const progress = next ? Math.min(1, Math.max(0, (nowMs - prevAt) / (next.at - prevAt))) : 0;
  const current = ni > 0 ? seq[ni - 1].k : "isha";
  // Fajr's time ends at sunrise.
  const currentKey: PrayerKey | null = offset === 0 ? (current === "fajr" && nowMs > todays.sunrise ? null : current) : null;

  const label = (k: PrayerKey) => (ramadan && k === "fajr" ? `${t.fajr} · ${t.sehri}` : ramadan && k === "maghrib" ? `${t.maghrib} · ${t.iftar}` : t[k]);
  const rows: PrayerKey[] = [...(s.imsak || ramadan ? (["imsak"] as const) : []), "fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha", ...(s.midnight ? (["midnight"] as const) : []), ...(s.lastThird ? (["lastThird"] as const) : [])];
  const time = (ms: number) => clockTime(ms, place.tz, s.clock, lang);
  const country = place.cc ? new Intl.DisplayNames([lang, "en"], { type: "region" }).of(place.cc) : "";
  const autoName = t[`m_${defaultMethod(place.cc)}`];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel">
          <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
        </div>

        {/* Next prayer */}
        {next && (
          <section aria-label={t.nextPrayer} className="panel overflow-hidden">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm text-text-secondary">
                  {t.nextPrayer} · {place.name}
                  {country ? `, ${country}` : ""}
                </p>
                <p className="mt-1 text-3xl font-semibold text-text-primary sm:text-4xl">
                  {label(next.k)} <span className="tabular-nums text-brand-primary" dir="ltr">{time(next.at)}</span>
                </p>
              </div>
              <p className="font-mono text-3xl font-semibold tabular-nums text-text-primary sm:text-4xl" dir="ltr" aria-live="off" aria-label={t.timeLeft}>
                {countdown(next.at - nowMs)}
              </p>
            </div>
            <ProgressBar value={progress} ariaLabel={t.timeLeft} size="sm" className="mt-4" />
            <p className="mt-3 text-sm text-text-secondary">
              {hijriLabel(toHijri(today, "islamic-umalqura", s.hijriAdj), t, lang)} · {gregLabel(today, lang, "long")}
              {ramadan && offset === 0 && <span className="ms-2 rounded-full bg-brand-primary/10 px-2 py-0.5 text-xs font-medium text-brand-primary">{t.ramadan}</span>}
            </p>
          </section>
        )}

        {/* Day */}
        <section aria-label={t.prayerTimes} className="panel space-y-3">
          <div className="flex items-center justify-between gap-2">
            <IconButton label={t.prevDay} onClick={() => setOffset((o) => o - 1)}>
              <ChevronLeft size={18} className="rtl:rotate-180" />
            </IconButton>
            <div className="min-w-0 text-center">
              <p className="truncate text-sm font-semibold text-text-primary">{gregLabel(day, lang, "full")}</p>
              <p className="text-xs text-text-tertiary">{hijriLabel(hijri, t, lang)}</p>
            </div>
            <IconButton label={t.nextDay} onClick={() => setOffset((o) => o + 1)}>
              <ChevronRight size={18} className="rtl:rotate-180" />
            </IconButton>
          </div>
          {offset !== 0 && (
            <div className="text-center">
              <Button type="button" size="sm" variant="ghost" onClick={() => setOffset(0)}>
                {t.today}
              </Button>
            </div>
          )}
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {rows.map((k) => {
              const isCurrent = k === currentKey;
              const passed = offset < 0 || (offset === 0 && times[k] < nowMs && !isCurrent);
              const minor = k === "sunrise" || k === "imsak" || k === "midnight" || k === "lastThird";
              return (
                <li key={k} className={cn("flex items-center justify-between gap-3 px-4 py-3", isCurrent && "bg-brand-primary/10", minor && "py-2")} aria-current={isCurrent ? "true" : undefined}>
                  <span className={cn("flex min-w-0 items-center gap-2", minor ? "text-sm text-text-secondary" : "font-medium text-text-primary", passed && "opacity-60")}>
                    {k === "sunrise" ? <Sun size={15} aria-hidden="true" /> : k === "isha" || k === "midnight" || k === "lastThird" ? <Moon size={15} aria-hidden="true" /> : <span className={cn("h-2 w-2 rounded-full", isCurrent ? "bg-brand-primary" : "bg-border")} aria-hidden="true" />}
                    {label(k)}
                    {isCurrent && <span className="rounded-full bg-brand-primary px-2 py-0.5 text-[11px] font-semibold text-brand-on-primary">{t.now}</span>}
                  </span>
                  <span className={cn("tabular-nums", minor ? "text-sm text-text-secondary" : "text-lg font-semibold text-text-primary", passed && "opacity-60")} dir="ltr">
                    {time(times[k])}
                  </span>
                </li>
              );
            })}
          </ul>
          {FIVE.some((k) => !Number.isFinite(times[k])) && <Note icon={<Info size={16} aria-hidden="true" />}>{t.noTwilight}</Note>}
        </section>

        <Month t={t} c={c} methodName={methodId === "custom" ? `${t.m_custom} ${s.fajrAngle}° / ${s.ishaAngle}°` : `${t[`m_${methodId}`]} (${methodAngles(methodId)})`} lang={lang} place={place} day={day} today={today} calc={calc} time={time} hijriAdj={s.hijriAdj} />
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.calculation}>
          <Select
            label={t.method}
            value={s.method}
            onChange={(v) => set({ method: v })}
            options={[
              { value: "auto", label: fmt(t.methodAuto, { method: autoName }), description: country || undefined },
              ...METHOD_IDS.map((id) => ({ value: id, label: t[`m_${id}`], description: methodAngles(id) || undefined })),
            ]}
            panelMinWidth={300}
          />
          {methodId === "custom" && (
            <div className="grid grid-cols-2 gap-2">
              <Input label={t.fajrAngle} type="number" step="0.1" min={8} max={22} value={String(s.fajrAngle)} onChange={(e) => set({ fajrAngle: clamp(+e.target.value, 8, 22, 18) })} dir="ltr" />
              <Input label={t.ishaAngle} type="number" step="0.1" min={8} max={22} value={String(s.ishaAngle)} onChange={(e) => set({ ishaAngle: clamp(+e.target.value, 8, 22, 17) })} dir="ltr" />
            </div>
          )}
          <div className="space-y-1.5">
            <span className="label">{t.asrLabel}</span>
            <Segmented
              label={t.asrLabel}
              value={s.asr}
              onChange={(v) => set({ asr: v })}
              options={[
                { value: "auto", label: t.auto },
                { value: "standard", label: t.asrStandard },
                { value: "hanafi", label: t.asrHanafi },
              ]}
            />
            <p className="text-xs text-text-tertiary">{asr === "hanafi" ? t.asrHanafiHint : t.asrStandardHint}</p>
          </div>
          <Select
            label={t.highLat}
            value={s.highLat}
            onChange={(v) => set({ highLat: v as HighLat })}
            options={[
              { value: "angle", label: t.hlAngle },
              { value: "middle", label: t.hlMiddle },
              { value: "seventh", label: t.hlSeventh },
              { value: "none", label: t.hlNone },
            ]}
          />
        </Group>

        <Group title={t.display}>
          <div className="space-y-1.5">
            <span className="label">{t.clock}</span>
            <Segmented
              label={t.clock}
              value={s.clock}
              onChange={(v) => set({ clock: v })}
              options={[
                { value: "auto", label: t.auto },
                { value: "12", label: "12h" },
                { value: "24", label: "24h" },
              ]}
            />
          </div>
          <Toggle label={t.imsak} hint={fmt(t.imsakHint, { n: s.imsakMin })} v={s.imsak} set={(v) => set({ imsak: v })} />
          <Toggle label={t.midnight} hint={t.midnightHint} v={s.midnight} set={(v) => set({ midnight: v })} />
          <Toggle label={t.lastThird} hint={t.lastThirdHint} v={s.lastThird} set={(v) => set({ lastThird: v })} />
          <Toggle label={t.notify} hint={denied ? t.notifyDenied : t.notifyHint} v={s.notify} set={(v) => void toggleNotify(v)} />
        </Group>

        <Group title={t.adjustments}>
          <p className="text-xs text-text-tertiary">{t.adjustHint}</p>
          <div className="grid grid-cols-2 gap-2">
            {ADJ.map(([k, key]) => (
              <Input key={k} label={t[k]} type="number" step={1} min={-60} max={60} value={String(s[key])} onChange={(e) => set({ [key]: clamp(Math.round(+e.target.value), -60, 60, 0) } as Partial<Settings>)} dir="ltr" />
            ))}
          </div>
          <MoreOptions c={c}>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <Input label={t.imsakMinutes} type="number" min={0} max={30} value={String(s.imsakMin)} onChange={(e) => set({ imsakMin: clamp(Math.round(+e.target.value), 0, 30, 10) })} dir="ltr" />
              <Input label={t.hijriAdjust} type="number" min={-2} max={2} value={String(s.hijriAdj)} onChange={(e) => set({ hijriAdj: clamp(Math.round(+e.target.value), -2, 2, 0) })} dir="ltr" />
            </div>
          </MoreOptions>
        </Group>
      </SettingsPanel>
    </div>
  );
}

const clamp = (v: number, lo: number, hi: number, dflt: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);


/** The month of the viewed day as a timetable, with CSV and print. */
function Month({ t, c, methodName, lang, place, day, today, calc, time, hijriAdj }: { t: Record<string, string>; c: Record<string, string>; methodName: string; lang: string; place: Place; day: number; today: number; calc: (d: number) => Times; time: (ms: number) => string; hijriAdj: number }) {
  const d = new Date(day);
  const y = d.getUTCFullYear(),
    m = d.getUTCMonth();
  const days = useMemo(() => {
    const n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return Array.from({ length: n }, (_, i) => Date.UTC(y, m, i + 1));
  }, [y, m]);
  const cols: PrayerKey[] = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"];
  const data = days.map((dd) => ({ dd, h: toHijri(dd, "islamic-umalqura", hijriAdj), tm: calc(dd) }));
  const title = `${new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(day)} · ${place.name}`;
  const hTxt = (h: { d: number; m: number }) => `${num(h.d, lang)} ${t[`hm${h.m}`]}`;
  const csv = [[t.date, t.hijri, ...cols.map((k) => t[k])].join(","), ...data.map(({ dd, h, tm }) => [new Date(dd).toISOString().slice(0, 10), `"${h.d} ${t[`hm${h.m}`]} ${h.y}"`, ...cols.map((k) => clockTime(tm[k], place.tz, "24", "en-GB"))].join(","))].join("\n");
  const ics = () => {
    const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const line = (s: string) => s.replace(/[\\;,]/g, (x) => `\\${x}`).replace(/\n/g, "\\n");
    const ev = data.flatMap(({ dd, tm }) =>
      (["fajr", "dhuhr", "asr", "maghrib", "isha"] as const)
        .filter((k) => Number.isFinite(tm[k]))
        .map((k) => ["BEGIN:VEVENT", `UID:${dd}-${k}-${place.lat.toFixed(3)},${place.lng.toFixed(3)}@nifkit.com`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(tm[k])}`, `DTEND:${stamp(tm[k] + 20 * 60_000)}`, `SUMMARY:${line(t[k])}`, `LOCATION:${line(place.name)}`, "TRANSP:TRANSPARENT", "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${line(t[k])}`, "TRIGGER:PT0M", "END:VALARM", "END:VEVENT"].join("\r\n")),
    );
    const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Prayer times//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${line(title)}`, ...ev, "END:VCALENDAR"].join("\r\n");
    download(body, `prayer-times-${place.name.toLowerCase().replace(/\W+/g, "-")}-${y}-${String(m + 1).padStart(2, "0")}.ics`, "text/calendar;charset=utf-8");
  };
  const print = () => {
    const dir = lang === "ar" || lang === "ur" ? "rtl" : "ltr";
    const rows = data.map(({ dd, h, tm }) => `<tr${dd === today ? ' class="today"' : ""}><td>${esc(weekday(dd, lang))} ${num(new Date(dd).getUTCDate(), lang)}</td><td>${esc(hTxt(h))}</td>${cols.map((k) => `<td>${esc(time(tm[k]))}</td>`).join("")}</tr>`).join("");
    printHtml(`<!doctype html><html lang="${lang}" dir="${dir}"><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:13px system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0 0 4px}p{margin:0 0 12px;color:#555}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:5px 8px;text-align:center}th{background:#f2f2f2}td:first-child,td:nth-child(2){text-align:start}.today td{background:#eef4ff;font-weight:600}</style><h1>${esc(title)}</h1><p>${esc(methodName)} · ${esc(place.lat.toFixed(3))}, ${esc(place.lng.toFixed(3))} · ${esc(place.tz)}</p><table><thead><tr><th>${esc(t.date)}</th><th>${esc(t.hijri)}</th>${cols.map((k) => `<th>${esc(t[k])}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></html>`);
  };
  return (
    <section aria-label={t.monthTable} className="panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <div className="flex gap-2">
          <DownloadButton data={csv} filename={`prayer-times-${place.name.toLowerCase().replace(/\W+/g, "-")}-${y}-${String(m + 1).padStart(2, "0")}.csv`} type="text/csv;charset=utf-8" c={c} label="CSV" />
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={ics} title={t.calendarHint}>
            <CalendarPlus size={15} aria-hidden="true" />
            {t.calendar}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={print}>
            <Print size={15} aria-hidden="true" />
            {t.print}
          </Button>
        </div>
      </div>
      <div className="max-h-[28rem] overflow-auto rounded-xl border border-border">
        <table className="w-full min-w-[34rem] border-collapse text-[13px]">
          <thead className="sticky top-0 z-10 bg-surface-section">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-medium text-text-secondary">
                {t.date}
              </th>
              <th scope="col" className="px-3 py-2 text-start font-medium text-text-secondary">
                {t.hijri}
              </th>
              {cols.map((k) => (
                <th key={k} scope="col" className="px-3 py-2 text-end font-medium text-text-secondary">
                  {t[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map(({ dd, h, tm }) => (
              <tr key={dd} className={cn("border-t border-border", dd === today && "bg-brand-primary/10 font-semibold", dd === day && dd !== today && "bg-surface-section")}>
                <td className="whitespace-nowrap px-3 py-1.5 text-text-primary">
                  {weekday(dd, lang)} {num(new Date(dd).getUTCDate(), lang)}
                </td>
                <td className="whitespace-nowrap px-3 py-1.5 text-text-secondary">{hTxt(h)}</td>
                {cols.map((k) => (
                  <td key={k} className="whitespace-nowrap px-3 py-1.5 text-end tabular-nums text-text-primary" dir="ltr">
                    {time(tm[k])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
