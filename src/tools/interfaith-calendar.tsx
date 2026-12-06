"use client";
// Interfaith calendar: the main holy days of many religions in one list for any year (Christian, Jewish,
// Muslim, Hindu, Buddhist, Sikh, Jain, Bahá'í, Zoroastrian and Chinese New Year), computed in the browser
// from each tradition's own calendar, with filters, .ics, CSV and print. For schools, workplaces and HR.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Info, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Note } from "./_pdf-3/ui";
import { LUNISOLAR, makeLunisolar } from "./_faith/lunisolar";
import { easterOrthodox, easterWestern } from "./_faith/computus";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, num, pageLang, printTable, toCsv, weekdayName } from "./_faith/format";
import { useAstro } from "./_faith/useAstro";
import { DAY, dayFromYmd, isoDay, todayIn } from "./_faith/zone";
import type { Astro } from "./_faith/astro";
import { fromHebrew, isLeapYear } from "./_jewish/hdate";
import { fromHijri } from "./_islamic/hijri";
import { makePanchang } from "./_faith-misc/panchang-lite";
import { makeBahai } from "./_faith-misc/bahai";
import { zEventsInYear } from "./_faith-misc/zoroastrian";

const FAITHS = ["christian", "jewish", "muslim", "hindu", "buddhist", "sikh", "jain", "bahai", "zoroastrian", "chinese"] as const;
type Faith = (typeof FAITHS)[number];
type Ev = { faith: Faith; key: string; day: number; days?: number; eve?: boolean; est?: boolean };
const TONE: Record<Faith, string> = {
  christian: "bg-sky-500", jewish: "bg-indigo-500", muslim: "bg-emerald-500", hindu: "bg-orange-500", buddhist: "bg-amber-500",
  sikh: "bg-yellow-500", jain: "bg-rose-500", bahai: "bg-fuchsia-500", zoroastrian: "bg-red-500", chinese: "bg-red-700",
};

function eventsFor(gy: number, A: Astro): Ev[] {
  const out: Ev[] = [];
  const add = (faith: Faith, key: string, day: number | null, o: Partial<Ev> = {}) => day !== null && Number.isFinite(day) && out.push({ faith, key, day, ...o });
  // Christian (Western and Orthodox)
  const e = easterWestern(gy);
  const o = easterOrthodox(gy);
  add("christian", "ashWednesday", e - 46 * DAY);
  add("christian", "goodFriday", e - 2 * DAY);
  add("christian", "easter", e);
  add("christian", "pentecost", e + 49 * DAY);
  add("christian", "christmas", dayFromYmd(gy, 12, 25));
  add("christian", "orthodoxEaster", o);
  add("christian", "orthodoxChristmas", dayFromYmd(gy, 1, 7));
  // Jewish (start at sunset the evening before)
  for (const hy of [gy + 3760, gy + 3761]) {
    add("jewish", "roshHashanah", fromHebrew(hy, 7, 1), { days: 2, eve: true });
    add("jewish", "yomKippur", fromHebrew(hy, 7, 10), { eve: true });
    add("jewish", "sukkot", fromHebrew(hy, 7, 15), { days: 7, eve: true });
    add("jewish", "hanukkah", fromHebrew(hy, 9, 25), { days: 8, eve: true });
    add("jewish", "purim", fromHebrew(hy, isLeapYear(hy) ? 13 : 12, 14), { eve: true });
    add("jewish", "passover", fromHebrew(hy, 1, 15), { days: 8, eve: true });
    add("jewish", "shavuot", fromHebrew(hy, 3, 6), { days: 2, eve: true });
  }
  // Muslim (Umm al-Qura; local sighting may differ by a day)
  for (const hy of [gy - 580, gy - 579, gy - 578]) {
    const h = (m: number, d: number) => fromHijri({ y: hy, m, d }, "islamic-umalqura");
    add("muslim", "islamicNewYear", h(1, 1), { est: true, eve: true });
    add("muslim", "ashura", h(1, 10), { est: true, eve: true });
    add("muslim", "mawlid", h(3, 12), { est: true, eve: true });
    add("muslim", "ramadan", h(9, 1), { est: true, eve: true });
    add("muslim", "laylatAlQadr", h(9, 27), { est: true, eve: true });
    add("muslim", "eidAlFitr", h(10, 1), { est: true, eve: true });
    add("muslim", "eidAlAdha", h(12, 10), { est: true, eve: true });
  }
  // Hindu, Sikh, Jain, Buddhist dates on the lunar calendar, for New Delhi
  const P = makePanchang(A, { lat: 28.6139, lng: 77.209, tz: "Asia/Kolkata" });
  add("hindu", "makarSankranti", P.sankrantiDay(gy, 9), { est: true });
  add("hindu", "mahaShivaratri", P.tithiDay(gy, 10, 28, "midnight"), { est: true });
  const holika = P.holikaDahan(gy);
  add("hindu", "holi", holika === null ? null : holika + DAY, { est: true });
  add("hindu", "ramNavami", P.tithiDay(gy, 0, 8, "midday"), { est: true });
  add("hindu", "rakshaBandhan", P.rakshaBandhan(gy), { est: true });
  add("hindu", "janmashtami", P.tithiDay(gy, 4, 22, "sunrise"), { est: true });
  add("hindu", "ganeshChaturthi", P.tithiDay(gy, 5, 3, "midday"), { est: true });
  add("hindu", "navaratri", P.tithiDay(gy, 6, 0, "sunrise"), { est: true, days: 9 });
  add("hindu", "dussehra", P.tithiDay(gy, 6, 9, "aparahna"), { est: true });
  const diwali = P.tithiDay(gy, 6, 29, "sunset");
  add("hindu", "diwali", diwali, { est: true });
  add("buddhist", "vesak", P.tithiDay(gy, 1, 14, "sunrise"), { est: true });
  add("sikh", "vaisakhi", dayFromYmd(gy, 4, 14));
  add("sikh", "bandiChhor", diwali, { est: true });
  add("sikh", "guruNanak", P.tithiDay(gy, 7, 14, "sunrise"), { est: true });
  add("jain", "mahavirJayanti", P.tithiDay(gy, 0, 12, "sunrise"), { est: true });
  add("jain", "samvatsari", P.tithiDay(gy, 5, 3, "sunrise"), { est: true });
  add("jain", "mahavirNirvan", diwali, { est: true });
  // Bahá'í (days begin at sunset)
  const B = makeBahai(A);
  for (const by of [gy - 1844, gy - 1843]) {
    for (const h of B.holyDays(by)) if (["nawRuz", "ridvan1", "declarationBab", "martyrdomBab", "birthBab", "birthBahaullah"].includes(h.key)) add("bahai", `b_${h.key}`, h.day, { eve: true });
  }
  // Zoroastrian (Shahenshahi) and Jamshedi Navroz
  add("zoroastrian", "jamshediNavroz", dayFromYmd(gy, 3, 21));
  for (const z of zEventsInYear(gy, "shahenshahi")) if (["navroz", "khordadSal", "zarthostNoDiso"].includes(z.ev.key)) add("zoroastrian", `z_${z.ev.key}`, z.day);
  // Chinese New Year (Spring Festival)
  add("chinese", "lunarNewYear", makeLunisolar(A, LUNISOLAR.chinese).toDay({ year: gy, month: 1, day: 1 }));
  const a = dayFromYmd(gy, 1, 1);
  const b = dayFromYmd(gy + 1, 1, 1);
  const seen = new Set<string>();
  return out
    .filter((x) => x.day >= a && x.day < b)
    .filter((x) => (seen.has(x.key + x.day) ? false : (seen.add(x.key + x.day), true)))
    .sort((x, y) => x.day - y.day);
}

export default function InterfaithCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const { astro, error } = useAstro();
  const [s, set] = useStoredSettings<{ off: string[] }>("interfaith-calendar", { off: [] });
  const [gy, setGy] = useState<number | null>(null);
  const [today, setToday] = useState(0);
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setGy(new Date(d).getUTCFullYear());
  }, []);
  const all = useMemo(() => (astro && gy !== null ? eventsFor(gy, astro) : []), [astro, gy]);
  if (error) return <p className="panel text-sm text-semantic-error">{error}</p>;
  if (!astro || gy === null) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const list = all.filter((x) => !s.off.includes(x.faith));
  const name = (x: Ev) => t[`e_${x.key}`];
  const when = (x: Ev) => `${weekdayName(x.day, lang)} ${dateLabel(x.day, lang, "medium")}${x.days && x.days > 1 ? ` - ${dateLabel(x.day + (x.days - 1) * DAY, lang, "medium")}` : ""}`;
  const ics = () => toIcs(list.map((x) => ({ title: `${name(x)} (${t[`f_${x.faith}`]})`, start: x.day, days: x.days ?? 1, description: [x.eve ? t.eveNote : "", x.est ? t.estNote : ""].filter(Boolean).join(" "), uid: `interfaith-${x.key}-${isoDay(x.day)}@nifkit.com` })), `${t.icsName} ${gy}`);
  const csv = () => toCsv([["date", "end", "faith", "observance", "begins_evening_before", "may_vary"], ...list.map((x) => [isoDay(x.day), isoDay(x.day + ((x.days ?? 1) - 1) * DAY), t[`f_${x.faith}`], name(x), x.eve ? "yes" : "", x.est ? "yes" : ""])]);
  let lastMonth = -1;

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-label={t.filters}>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-32">
            <NumberField label={t.year} value={gy} min={1950} max={2100} onChange={(v) => v !== null && setGy(Math.round(v))} />
          </div>
          <div className="ms-auto flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `interfaith-calendar-${gy}.ics`, ICS_MIME)}>
              <CalendarPlus size={15} aria-hidden="true" />
              {t.addToCalendar}
            </Button>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `interfaith-calendar-${gy}.csv`, "text/csv;charset=utf-8")}>
              <Download size={15} aria-hidden="true" />
              CSV
            </Button>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(fmt(t.printTitle, { y: gy }), t.printSub, [t.date, t.faith, t.observance], list.map((x) => [when(x), t[`f_${x.faith}`], `${name(x)}${x.eve ? " *" : ""}${x.est ? " †" : ""}`]), lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
              <Print size={15} aria-hidden="true" />
              {t.print}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.filters}>
          {FAITHS.map((f) => {
            const on = !s.off.includes(f);
            return (
              <Button key={f} type="button" size="sm" variant={on ? "secondary" : "ghost"} aria-pressed={on} className={cn("gap-1.5", !on && "opacity-60")} onClick={() => set({ off: on ? [...s.off, f] : s.off.filter((x) => x !== f) })}>
                <span className={cn("h-2.5 w-2.5 rounded-full", TONE[f])} aria-hidden="true" />
                {t[`f_${f}`]}
              </Button>
            );
          })}
        </div>
      </section>
      <section className="panel" aria-label={fmt(t.printTitle, { y: gy })}>
        <ol>
          {list.map((x) => {
            const m = new Date(x.day).getUTCMonth();
            const head = m !== lastMonth;
            lastMonth = m;
            return (
              <li key={x.key + x.day} className={cn(x.day + (x.days ?? 1) * DAY <= today && "opacity-60")}>
                {head && <h3 className="mt-3 border-b border-border pb-1 text-xs font-semibold uppercase tracking-wide text-text-tertiary first:mt-0">{new Intl.DateTimeFormat(lang, { month: "long", timeZone: "UTC" }).format(x.day)}</h3>}
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5">
                  <span className="w-36 shrink-0 text-sm tabular-nums text-text-secondary">{when(x)}</span>
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-sm text-text-primary">
                    <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", TONE[x.faith])} aria-hidden="true" />
                    {name(x)}
                    {x.eve && <span className="text-xs text-text-tertiary" title={t.eveNote}>*</span>}
                    {x.est && <span className="text-xs text-text-tertiary" title={t.estNote}>†</span>}
                  </span>
                  <span className="text-xs text-text-tertiary">{t[`f_${x.faith}`]}</span>
                </div>
              </li>
            );
          })}
        </ol>
        {!list.length && <p className="text-sm text-text-tertiary">{t.none}</p>}
        <p className="mt-3 text-xs text-text-tertiary">
          * {t.eveNote} † {t.estNote}
        </p>
      </section>
      <Note icon={<Info size={15} />}>{fmt(t.note, { n: num(all.length, lang) })}</Note>
    </div>
  );
}
