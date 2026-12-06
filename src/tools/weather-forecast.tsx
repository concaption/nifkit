"use client";
import { useRef, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/Button";
import { Cloud, Moon, Search, Snowflake, Sun, Zap, MapPin, Close } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, ErrorText, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { getJson, useSaved } from "./_life-sc/store";
import { intlLocale } from "@/lib/i18n";

type Place = { name: string; admin?: string; country?: string; lat: number; lon: number };
type GeoHit = { name: string; admin1?: string; country?: string; latitude: number; longitude: number; id: number };
type Fc = {
  current: { time: string; temperature_2m: number; relative_humidity_2m: number; apparent_temperature: number; is_day: number; precipitation: number; weather_code: number; wind_speed_10m: number; wind_direction_10m: number; pressure_msl: number; cloud_cover: number };
  hourly: { time: string[]; temperature_2m: number[]; precipitation_probability: (number | null)[]; weather_code: number[]; is_day: number[] };
  daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[]; precipitation_sum: number[]; sunrise: string[]; sunset: string[]; uv_index_max: (number | null)[]; wind_speed_10m_max: number[] };
  timezone: string;
};

/** WMO weather code -> string key and icon. */
function wmo(code: number, day = true): { k: string; Icon: ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean | "true" }> } {
  if (code === 0) return { k: "w0", Icon: day ? Sun : Moon };
  if (code <= 2) return { k: "w1", Icon: day ? Sun : Moon };
  if (code === 3) return { k: "w3", Icon: Cloud };
  if (code === 45 || code === 48) return { k: "w45", Icon: Cloud };
  if (code >= 51 && code <= 57) return { k: "w51", Icon: Cloud };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { k: code >= 80 ? "w80" : "w61", Icon: Cloud };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { k: "w71", Icon: Snowflake };
  if (code >= 95) return { k: "w95", Icon: Zap };
  return { k: "w3", Icon: Cloud };
}
const compass = (deg: number) => ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(((deg % 360) + 360) % 360 / 45) % 8];

export default function WeatherForecast({ t }: ToolProps) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<GeoHit[] | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [fc, setFc] = useState<Fc | null>(null);
  const [units, setUnits] = useSaved<"metric" | "imperial">("weather-units", "metric");
  const [recent, setRecent] = useSaved<Place[]>("weather-recent", []);
  const [busy, setBusy] = useState<"" | "search" | "fc" | "geo">("");
  const [err, setErr] = useState("");
  const ac = useRef<AbortController | null>(null);
  const lang = typeof document !== "undefined" ? (intlLocale(document.documentElement.lang) || "en").split("-")[0] : "en";

  const search = async () => {
    const s = q.trim();
    if (!s) return;
    setBusy("search");
    setErr("");
    try {
      const j = await getJson<{ results?: GeoHit[] }>(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(s)}&count=8&language=${lang}&format=json`);
      setHits(j.results ?? []);
    } catch (e) {
      setErr(fmt(t.netErr, { e: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy("");
    }
  };

  const load = async (p: Place, u = units) => {
    ac.current?.abort();
    const ctl = (ac.current = new AbortController());
    setBusy("fc");
    setErr("");
    setPlace(p);
    setHits(null);
    try {
      const imp = u === "imperial";
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(4)}&longitude=${p.lon.toFixed(4)}` +
        "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl,cloud_cover" +
        "&hourly=temperature_2m,precipitation_probability,weather_code,is_day" +
        "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max" +
        `&timezone=auto&forecast_days=7${imp ? "&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch" : ""}`;
      const j = await getJson<Fc>(url, ctl.signal);
      setFc(j);
      setRecent((r) => [p, ...r.filter((x) => x.name !== p.name || x.country !== p.country)].slice(0, 6));
    } catch (e) {
      if (!ctl.signal.aborted) setErr(fmt(t.netErr, { e: e instanceof Error ? e.message : String(e) }));
    } finally {
      if (ac.current === ctl) setBusy("");
    }
  };

  const locate = () => {
    if (!navigator.geolocation) return setErr(t.noGeo);
    setBusy("geo");
    navigator.geolocation.getCurrentPosition(
      (pos) => load({ name: t.myLocation, lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => {
        setBusy("");
        setErr(t.geoDenied);
      },
      { timeout: 15000, maximumAge: 600000 },
    );
  };

  const deg = units === "imperial" ? "°F" : "°C";
  const wind = units === "imperial" ? "mph" : "km/h";
  const precip = units === "imperial" ? "in" : "mm";
  const hourStart = fc ? Math.max(0, fc.hourly.time.findIndex((x) => x >= fc.current.time.slice(0, 13))) : 0;
  const hours = fc ? fc.hourly.time.slice(hourStart, hourStart + 24).map((time, i) => ({ time, temp: fc.hourly.temperature_2m[hourStart + i], pp: fc.hourly.precipitation_probability[hourStart + i], code: fc.hourly.weather_code[hourStart + i], day: fc.hourly.is_day[hourStart + i] === 1 })) : [];
  const hh = (iso: string) => new Date(`${iso}:00`).toLocaleTimeString(undefined, { hour: "numeric" });
  const tm = (iso: string) => new Date(`${iso}:00`).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const dname = (iso: string, i: number) => (i === 0 ? t.today : new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric" }));
  const tMin = fc ? Math.min(...fc.daily.temperature_2m_min) : 0,
    tMax = fc ? Math.max(...fc.daily.temperature_2m_max) : 1;
  const label = (p: Place) => [p.name, p.admin, p.country].filter(Boolean).join(", ");
  const cur = fc ? wmo(fc.current.weather_code, fc.current.is_day === 1) : null;

  return (
    <div className="space-y-4">
      <Controls>
        <form
          className="flex min-w-0 flex-1 basis-72 items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            search();
          }}
        >
          <div className="min-w-0 flex-1">
            <label className="label" htmlFor="wx-q">
              {t.city}
            </label>
            <input id="wx-q" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.cityPh} dir="auto" autoComplete="off" />
          </div>
          <Button type="submit" variant="primary" className="gap-1.5" isLoading={busy === "search"} disabled={!q.trim()}>
            <Search size={15} aria-hidden="true" />
            {t.search}
          </Button>
        </form>
        <Button variant="secondary" className="gap-1.5" isLoading={busy === "geo"} onClick={locate}>
          <MapPin size={15} aria-hidden="true" />
          {t.useLocation}
        </Button>
        <Segmented
          value={units}
          onChange={(u) => {
            setUnits(u);
            if (place) load(place, u);
          }}
          label={t.units}
          options={[{ value: "metric", label: "°C, km/h" }, { value: "imperial", label: "°F, mph" }]}
        />
        <p className="basis-full text-xs text-text-tertiary">{t.service}</p>
      </Controls>
      <ErrorText msg={err} />

      {hits && (
        <div className="panel p-0">
          {hits.length === 0 ? (
            <p className="px-4 py-3 text-sm text-text-tertiary">{t.noHits}</p>
          ) : (
            <ul className="divide-y divide-border">
              {hits.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start text-sm hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none"
                    onClick={() => load({ name: h.name, admin: h.admin1, country: h.country, lat: h.latitude, lon: h.longitude })}
                  >
                    <span className="text-text-primary" dir="auto">
                      {[h.name, h.admin1, h.country].filter(Boolean).join(", ")}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-text-tertiary" dir="ltr">
                      {h.latitude.toFixed(2)}, {h.longitude.toFixed(2)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!fc && recent.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-tertiary">{t.recent}</span>
          {recent.map((p) => (
            <span key={`${p.lat},${p.lon}`} className="inline-flex items-center rounded-lg border border-border bg-surface-card shadow-xs">
              <button type="button" className="px-2.5 py-1 text-xs text-text-secondary hover:text-text-primary" onClick={() => load(p)} dir="auto">
                {p.name}
              </button>
              <button type="button" aria-label={fmt(t.forget, { p: p.name })} className="pe-1.5 text-text-tertiary hover:text-text-primary" onClick={() => setRecent((r) => r.filter((x) => x !== p))}>
                <Close size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      {busy === "fc" && <p className="text-sm text-text-secondary">{t.loading}</p>}

      {fc && place && cur && (
        <div className="space-y-4" aria-live="polite">
          <div className="panel flex flex-wrap items-center gap-5">
            <cur.Icon size={56} aria-hidden="true" className="text-brand-primary" />
            <div className="min-w-0 flex-1">
              <div className="text-sm text-text-secondary" dir="auto">
                {label(place)}
              </div>
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="text-5xl font-semibold tabular-nums text-text-primary" dir="ltr">
                  {Math.round(fc.current.temperature_2m)}
                  {deg}
                </span>
                <span className="text-lg text-text-primary">{t[cur.k]}</span>
              </div>
              <div className="text-sm text-text-secondary">{fmt(t.feels, { f: `${Math.round(fc.current.apparent_temperature)}${deg}`, h: Math.round(fc.daily.temperature_2m_max[0]), l: Math.round(fc.daily.temperature_2m_min[0]) })}</div>
            </div>
          </div>
          <Stats>
            <Stat label={t.wind} value={<span dir="ltr">{`${Math.round(fc.current.wind_speed_10m)} ${wind} ${compass(fc.current.wind_direction_10m)}`}</span>} />
            <Stat label={t.humidity} value={`${fc.current.relative_humidity_2m}%`} />
            <Stat label={t.pressure} value={<span dir="ltr">{`${Math.round(fc.current.pressure_msl)} hPa`}</span>} />
            <Stat label={t.clouds} value={`${fc.current.cloud_cover}%`} />
            <Stat label={t.sun} value={<span dir="ltr">{`${tm(fc.daily.sunrise[0])} / ${tm(fc.daily.sunset[0])}`}</span>} />
            <Stat label={t.uv} value={fc.daily.uv_index_max[0] != null ? fc.daily.uv_index_max[0]!.toFixed(1) : "-"} />
          </Stats>

          <div className="panel">
            <div className="mb-3 text-sm font-medium text-text-primary">{t.next24}</div>
            <div className="flex gap-1 overflow-x-auto pb-1">
              {hours.map((h, i) => {
                const w = wmo(h.code, h.day);
                return (
                  <div key={h.time} className="flex w-14 shrink-0 flex-col items-center gap-1 rounded-xl py-2 text-xs" title={t[w.k]}>
                    <span className="text-text-tertiary">{i === 0 ? t.now : hh(h.time)}</span>
                    <w.Icon size={20} aria-hidden="true" className="text-text-secondary" />
                    <span className="font-semibold tabular-nums text-text-primary" dir="ltr">
                      {Math.round(h.temp)}°
                    </span>
                    <span className={cn("tabular-nums", (h.pp ?? 0) >= 50 ? "text-brand-primary" : "text-text-tertiary")}>{h.pp != null ? `${h.pp}%` : ""}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel p-0">
            <div className="border-b border-border px-4 py-3 text-sm font-medium text-text-primary">{t.week}</div>
            <ul className="divide-y divide-border">
              {fc.daily.time.map((d, i) => {
                const w = wmo(fc.daily.weather_code[i]);
                const lo = fc.daily.temperature_2m_min[i],
                  hi = fc.daily.temperature_2m_max[i];
                const span = tMax - tMin || 1;
                return (
                  <li key={d} className="grid grid-cols-[4.5rem_1.5rem_1fr] items-center gap-3 px-4 py-2.5 text-sm sm:grid-cols-[6rem_1.5rem_10rem_1fr_5rem]">
                    <span className="text-text-primary">{dname(d, i)}</span>
                    <w.Icon size={18} aria-hidden="true" className="text-text-secondary" />
                    <span className="truncate text-text-secondary max-sm:hidden">{t[w.k]}</span>
                    <div className="flex items-center gap-2" dir="ltr">
                      <span className="w-8 text-end tabular-nums text-text-tertiary">{Math.round(lo)}°</span>
                      <div className="relative h-1.5 flex-1 rounded-full bg-surface-section">
                        <div className="absolute inset-y-0 rounded-full bg-brand-primary" style={{ insetInlineStart: `${((lo - tMin) / span) * 100}%`, width: `${Math.max(2, ((hi - lo) / span) * 100)}%` }} />
                      </div>
                      <span className="w-8 tabular-nums text-text-primary">{Math.round(hi)}°</span>
                    </div>
                    <span className="text-end text-xs tabular-nums text-text-tertiary max-sm:hidden" dir="ltr">
                      {fc.daily.precipitation_probability_max[i] != null ? `${fc.daily.precipitation_probability_max[i]}%` : ""} {fc.daily.precipitation_sum[i] > 0 ? `${fc.daily.precipitation_sum[i].toFixed(1)} ${precip}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="text-xs text-text-tertiary">{fmt(t.credit, { z: fc.timezone })}</p>
        </div>
      )}
    </div>
  );
}
