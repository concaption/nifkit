"use client";
// World clocks: cities / time zones via Intl, with the offset from here and day or night ("nifkit:start-clocks").
import { intlLocale } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import { Globe, Moon, Sun, X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { CLOCKS_KEY } from "@/lib/start";
import { allZones, cityOf, fmtDiff, fmtOffset, localZone, offsetMin, validZone, wall } from "@/lib/focus/tz";
import { cn } from "@/lib/utils";
import { CARD, Label, useStored, type Ui } from "./common";

const DEFAULTS = ["America/New_York", "Europe/London", "Asia/Tokyo"];
const clean = (v: unknown) => (Array.isArray(v) ? v.filter((z): z is string => typeof z === "string" && validZone(z)).slice(0, 12) : DEFAULTS);

export default function WorldClocks({ ui, locale, h12 }: { ui: Ui; locale: string; h12: boolean | undefined }) {
  const [zones, save, ready] = useStored<string[]>(CLOCKS_KEY, DEFAULTS, clean);
  const [now, setNow] = useState(() => new Date());
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  const here = useMemo(localZone, []);
  const options = useMemo(() => {
    if (!adding) return [];
    const d = new Date();
    return allZones()
      .filter((z) => !zones.includes(z))
      .map((z) => ({ value: z, label: `${cityOf(z)} (${fmtOffset(offsetMin(d, z))})`, description: z }));
  }, [adding, zones]);
  if (!ready) return null;
  const hereOff = offsetMin(now, here);
  const hereDay = wall(now, here).day;
  return (
    <section>
      <Label icon={<Globe size={13} aria-hidden="true" />}>{ui.startW_worldclocks}</Label>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.75rem),1fr))] gap-2">
        {zones.map((z) => {
          const w = wall(now, z);
          const diff = offsetMin(now, z) - hereOff;
          const day = w.hour >= 6 && w.hour < 18;
          const rel = w.day === hereDay ? "" : diff > 0 ? ui.startWcTomorrow : ui.startWcYesterday;
          const time = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: z, hour: "numeric", minute: "2-digit", ...(h12 === undefined ? {} : { hour12: h12 }) }).format(now);
          return (
            <li key={z} className={cn(CARD, "group relative px-3 py-2.5")}>
              <div className="flex items-center gap-1.5 pe-6">
                {day ? <Sun size={13} className="shrink-0 text-amber-500" aria-label={ui.startWcDay} /> : <Moon size={13} className="shrink-0 text-indigo-400" aria-label={ui.startWcNight} />}
                <span className="min-w-0 truncate text-[13px] font-medium text-text-secondary" title={z}>
                  {cityOf(z)}
                </span>
              </div>
              <p className="mt-0.5 whitespace-nowrap text-[22px] font-semibold tabular-nums leading-8 text-text-primary [unicode-bidi:plaintext]">{time}</p>
              <p className="truncate text-[12px] text-text-tertiary">
                {diff === 0 ? ui.startWcSame : (diff > 0 ? ui.startWcAhead : ui.startWcBehind).replace("{t}", fmtDiff(diff))}
                {rel && ` · ${rel}`}
              </p>
              <IconButton
                label={ui.startWcRemove.replace("{city}", cityOf(z))}
                size="sm"
                onClick={() => save(zones.filter((x) => x !== z))}
                className="absolute end-1 top-1 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100"
              >
                <X aria-hidden="true" />
              </IconButton>
            </li>
          );
        })}
        {zones.length < 12 && (
          <li className="flex items-center">
            {adding ? (
              <Select
                size="sm"
                searchable
                value=""
                placeholder={ui.startWcAdd}
                aria-label={ui.startWcAdd}
                containerClassName="w-full"
                options={options}
                onChange={(v) => {
                  if (v) save([...zones, v]);
                  setAdding(false);
                }}
              />
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="h-full min-h-11 w-full rounded-2xl border border-dashed border-border-hover px-3 text-[13px] font-medium text-text-secondary transition-colors hover:border-brand-primary hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none group-data-[img]/start:border-white/40 group-data-[img]/start:text-white/90"
              >
                + {ui.startWcAdd}
              </button>
            )}
          </li>
        )}
      </ul>
    </section>
  );
}
