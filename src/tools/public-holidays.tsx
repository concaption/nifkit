"use client";
import { useEffect, useMemo, useState } from "react";
import type HolidaysType from "date-holidays";
import type { HolidaysTypes } from "date-holidays";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { DatePicker } from "@/components/ui/DatePicker";
import { Download } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { toCsv } from "./_finance/num";
import { intlLocale } from "@/lib/i18n";

type Ctor = typeof HolidaysType;
type HType = HolidaysTypes.HolidayType;
const TYPES: HType[] = ["public", "bank", "optional", "school", "observance"];
const TONE: Record<HType, "brand" | "info" | "warning" | "success" | "default"> = { public: "brand", bank: "info", optional: "warning", school: "success", observance: "default" };

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const icsEsc = (s: string) => s.replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");

export default function PublicHolidays({ t, c }: ToolProps) {
  const [H, setH] = useState<Ctor | null>(null);
  const [err, setErr] = useState("");
  const [country, setCountry] = useState("");
  const [state, setState] = useState("");
  const [region, setRegion] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [types, setTypes] = useState<HType[]>(["public", "bank"]);
  const [check, setCheck] = useState("");
  const lang = typeof document !== "undefined" ? (intlLocale(document.documentElement.lang) || "en").split("-")[0] : "en";

  useEffect(() => {
    let live = true;
    import("date-holidays")
      .then((m) => {
        if (!live) return;
        const C = m.default as Ctor;
        setH(() => C);
        const all = new C().getCountries("en");
        const guess = (navigator.language.split("-")[1] || "").toUpperCase();
        setCountry(all[guess] ? guess : "US");
      })
      .catch((e) => live && setErr(String(e)));
    return () => {
      live = false;
    };
  }, []);

  const lists = useMemo(() => {
    if (!H) return null;
    const h = new H();
    const countries = h.getCountries(lang);
    const states = country ? (h.getStates(country, lang) ?? {}) : {};
    const regions = country && state ? (h.getRegions(country, state, lang) ?? {}) : {};
    return { countries, states, regions };
  }, [H, country, state, lang]);

  const hd = useMemo(() => {
    if (!H || !country) return null;
    const h = new H();
    h.init(country, state || undefined, region || undefined, { types: TYPES });
    return h;
  }, [H, country, state, region]);

  const all = useMemo(() => (hd ? hd.getHolidays(Number(year), lang) : []), [hd, year, lang]);
  const list = all.filter((x) => types.includes(x.type));
  const today = ymd(new Date());
  const next = useMemo(() => {
    if (!hd) return null;
    const y = new Date().getFullYear();
    return [...hd.getHolidays(y, lang), ...hd.getHolidays(y + 1, lang)].find((x) => x.type === "public" && x.date.slice(0, 10) >= today) ?? null;
  }, [hd, lang, today]);
  const checked = useMemo(() => (hd && check ? hd.isHoliday(new Date(`${check}T12:00:00`)) : null), [hd, check]);

  if (err) return <ErrorText msg={err} />;
  if (!H || !lists)
    return (
      <div className="flex items-center gap-2 text-sm text-text-secondary">
        <Spinner size="sm" /> {t.loading}
      </div>
    );

  const days = (x: HolidaysTypes.Holiday) => Math.max(1, Math.round((x.end.getTime() - x.start.getTime()) / 86400000));
  const dateLabel = (x: HolidaysTypes.Holiday) => new Date(`${x.date.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const weekday = list.filter((x) => x.type === "public" && ![0, 6].includes(new Date(`${x.date.slice(0, 10)}T12:00:00`).getDay())).length;
  const place = [lists.countries[country], state && lists.states[state], region && lists.regions[region]].filter(Boolean).join(", ");
  const file = `holidays-${country}${state ? `-${state}` : ""}${region ? `-${region}` : ""}-${year}`;
  const ics = () => {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const ev = list.map((x, i) => {
      const s = x.date.slice(0, 10);
      const e = new Date(`${s}T12:00:00`);
      e.setDate(e.getDate() + days(x));
      return ["BEGIN:VEVENT", `UID:${file}-${i}-${s}@nifkit.com`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${s.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${ymd(e).replace(/-/g, "")}`, `SUMMARY:${icsEsc(x.name)}`, `CATEGORIES:${x.type}`, "TRANSP:TRANSPARENT", "END:VEVENT"].join("\r\n");
    });
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Public Holidays//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${icsEsc(`${place} ${year}`)}`, ...ev, "END:VCALENDAR", ""].join("\r\n");
  };
  const sortName = (o: Record<string, string>) => Object.entries(o).sort((a, b) => a[1].localeCompare(b[1]));
  const yNow = new Date().getFullYear();

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.country}
          value={country}
          onChange={(v) => (setCountry(v), setState(""), setRegion(""))}
          searchable
          containerClassName="w-full sm:w-72"
          options={sortName(lists.countries).map(([k, v]) => ({ value: k, label: v, description: k }))}
        />
        {Object.keys(lists.states).length > 0 && (
          <Select label={t.state} value={state} onChange={(v) => (setState(v), setRegion(""))} containerClassName="w-full sm:w-64" options={[{ value: "", label: t.wholeCountry }, ...sortName(lists.states).map(([k, v]) => ({ value: k, label: v }))]} />
        )}
        {Object.keys(lists.regions).length > 0 && (
          <Select label={t.region} value={region} onChange={setRegion} containerClassName="w-full sm:w-56" options={[{ value: "", label: t.wholeState }, ...sortName(lists.regions).map(([k, v]) => ({ value: k, label: v }))]} />
        )}
        <Select label={t.year} value={year} onChange={setYear} containerClassName="w-full sm:w-32" options={Array.from({ length: 21 }, (_, i) => String(yNow - 5 + i)).map((y) => ({ value: y, label: y }))} />
        <div className="basis-full">
          <span className="label">{t.types}</span>
          <div className="flex flex-wrap gap-x-5">
            {TYPES.map((ty) => (
              <Check key={ty} label={`${t[ty]} (${all.filter((x) => x.type === ty).length})`} v={types.includes(ty)} set={(b) => setTypes((xs) => (b ? [...xs, ty] : xs.filter((x) => x !== ty)))} />
            ))}
          </div>
        </div>
      </Controls>

      <Stats>
        <Stat label={t.publicCount} value={all.filter((x) => x.type === "public").length} hint={fmt(t.publicHint, { y: year })} />
        <Stat label={t.weekdayCount} value={weekday} hint={t.weekdayHint} />
        <Stat
          label={t.next}
          value={next ? next.name : "-"}
          hint={next ? fmt(t.nextHint, { d: dateLabel(next), n: Math.round((new Date(`${next.date.slice(0, 10)}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86400000) }) : undefined}
          live
        />
      </Stats>

      <div className="panel p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <span className="text-sm font-medium text-text-primary">{fmt(t.listTitle, { p: place, y: year, n: list.length })}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" className="gap-1.5" disabled={!list.length} onClick={() => download(ics(), `${file}.ics`, "text/calendar;charset=utf-8")}>
              <Download size={15} aria-hidden="true" />
              {t.ics}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!list.length}
              onClick={() => download(toCsv([[t.date, t.weekday, t.name, t.type, t.days], ...list.map((x) => [x.date.slice(0, 10), new Date(`${x.date.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { weekday: "long" }), x.name, t[x.type], days(x)])]), `${file}.csv`, "text/csv;charset=utf-8")}
            >
              CSV
            </Button>
          </div>
        </div>
        {list.length === 0 ? (
          <p className="px-4 py-6 text-sm text-text-tertiary">{t.none}</p>
        ) : (
          <ul className="divide-y divide-border">
            {list.map((x, i) => {
              const d = x.date.slice(0, 10);
              return (
                <li key={`${d}-${i}`} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm", d < today && "opacity-60", d === today && "bg-brand-primary-light/40")}>
                  <span className="w-28 shrink-0 tabular-nums text-text-secondary">{dateLabel(x)}</span>
                  <span className="min-w-0 flex-1 text-text-primary" dir="auto">
                    {x.name}
                    {x.substitute && <span className="ms-2 text-xs text-text-tertiary">{t.substitute}</span>}
                    {days(x) > 1 && <span className="ms-2 text-xs text-text-tertiary">{fmt(t.nDays, { n: days(x) })}</span>}
                  </span>
                  <Badge variant={TONE[x.type]}>{t[x.type]}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Controls>
        <DatePicker label={t.checkDate} value={check} onChange={setCheck} className="w-full sm:w-56" clearable />
        {check && (
          <p className="self-end pb-2 text-sm text-text-primary" aria-live="polite">
            {checked && checked.length ? fmt(t.isHoliday, { n: checked.map((x) => `${x.name} (${t[x.type]})`).join(", ") }) : t.notHoliday}
          </p>
        )}
      </Controls>
      <p className="text-xs text-text-tertiary">{t.credit}</p>
    </div>
  );
}
