"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { ExternalLink, Pause, Play, Radio, Search, Star } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, Segmented, fmt, type ToolProps } from "./kit";
import { getJson, useSaved } from "./_life-sc/store";
import { intlLocale } from "@/lib/i18n";

type Station = {
  stationuuid: string;
  name: string;
  url_resolved: string;
  homepage: string;
  tags: string;
  country: string;
  countrycode: string;
  language: string;
  codec: string;
  bitrate: number;
  votes: number;
  clickcount: number;
  geo_lat: number | null;
  geo_long: number | null;
  hls: number;
};
type CountryRow = { name: string; iso_3166_1: string; stationcount: number };
type TagRow = { name: string; stationcount: number };

const HOSTS = ["de1", "de2", "all"];
const GENRES = ["pop", "rock", "jazz", "classical", "news", "talk", "electronic", "dance", "hip hop", "country", "oldies", "80s", "90s", "chillout", "ambient", "lounge", "folk", "latin", "reggae", "blues", "metal", "indie", "soul", "religious", "sports", "kids"];

async function rb<T>(path: string, signal?: AbortSignal): Promise<T> {
  let last: unknown;
  for (const h of HOSTS) {
    try {
      return await getJson<T>(`https://${h}.api.radio-browser.info${path}`, signal, 12000);
    } catch (e) {
      if (signal?.aborted) throw e;
      last = e;
    }
  }
  throw last;
}

export default function WorldRadio({ t }: ToolProps) {
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [country, setCountry] = useState("");
  const [genre, setGenre] = useState("");
  const [name, setName] = useState("");
  const [order, setOrder] = useState<"clickcount" | "votes" | "name">("clickcount");
  const [httpsOnly, setHttpsOnly] = useState(true);
  const [view, setView] = useState<"list" | "map" | "fav">("list");
  const [list, setList] = useState<Station[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState<Station | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [vol, setVol] = useSaved("radio-volume", 80);
  const [favs, setFavs] = useSaved<Station[]>("radio-favs", []);
  const [dots, setDots] = useState<[number, number][] | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const ac = useRef<AbortController | null>(null);

  useEffect(() => {
    // Country list (no user data in the request).
    rb<CountryRow[]>("/json/countries?order=stationcount&reverse=true&hidebroken=true")
      .then((rows) => {
        setCountries(rows.filter((r) => r.iso_3166_1 && r.stationcount > 0));
        const guess = (navigator.language.split("-")[1] || "").toUpperCase();
        if (rows.some((r) => r.iso_3166_1 === guess)) setCountry(guess);
      })
      .catch(() => undefined);
    return () => {
      audio.current?.pause();
      ac.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (audio.current) audio.current.volume = vol / 100;
  }, [vol]);

  useEffect(() => {
    if (view !== "map" || dots) return;
    import("world-countries").then((m) => setDots(m.default.map((c) => [c.latlng[0], c.latlng[1]] as [number, number]))).catch(() => setDots([]));
  }, [view, dots]);

  const regionName = useMemo(() => {
    try {
      const dn = new Intl.DisplayNames([intlLocale(document.documentElement.lang) || "en", "en"], { type: "region" });
      return (code: string, fallback: string) => dn.of(code) ?? fallback;
    } catch {
      return (_: string, f: string) => f;
    }
  }, []);

  const search = async () => {
    ac.current?.abort();
    const ctl = (ac.current = new AbortController());
    setBusy(true);
    setErr("");
    try {
      const p = new URLSearchParams({ limit: "100", hidebroken: "true", order, reverse: order === "name" ? "false" : "true" });
      if (country) p.set("countrycode", country);
      if (genre) p.set("tag", genre);
      if (name.trim()) p.set("name", name.trim());
      const rows = await rb<Station[]>(`/json/stations/search?${p}`, ctl.signal);
      setList(rows);
      if (view === "fav") setView("list");
    } catch (e) {
      if (!ctl.signal.aborted) setErr(fmt(t.netErr, { e: e instanceof Error ? e.message : String(e) }));
    } finally {
      if (ac.current === ctl) setBusy(false);
    }
  };

  const playable = (s: Station) => s.url_resolved && (!httpsOnly || s.url_resolved.startsWith("https://"));
  const shown = (view === "fav" ? favs : (list ?? [])).filter((s) => view === "fav" || playable(s));
  const hiddenCount = view !== "fav" && list ? list.length - shown.length : 0;

  const play = (s: Station) => {
    const a = audio.current;
    if (!a) return;
    if (now?.stationuuid === s.stationuuid && playing) {
      a.pause();
      return;
    }
    if (now?.stationuuid !== s.stationuuid) {
      setNow(s);
      a.src = s.url_resolved;
    }
    setErr("");
    setLoadingAudio(true);
    a.volume = vol / 100;
    a.play().catch(() => {
      setLoadingAudio(false);
      setErr(fmt(t.playErr, { n: s.name }));
    });
  };
  const isFav = (s: Station) => favs.some((f) => f.stationuuid === s.stationuuid);
  const toggleFav = (s: Station) => setFavs((f) => (isFav(s) ? f.filter((x) => x.stationuuid !== s.stationuuid) : [s, ...f].slice(0, 100)));

  const W = 720,
    H = 360;
  const px = (lon: number) => ((lon + 180) / 360) * W;
  const py = (lat: number) => ((90 - lat) / 180) * H;

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.country}
          value={country}
          onChange={setCountry}
          searchable
          containerClassName="w-full sm:w-64"
          options={[{ value: "", label: t.anyCountry }, ...countries.map((c) => ({ value: c.iso_3166_1, label: regionName(c.iso_3166_1, c.name), description: fmt(t.nStations, { n: c.stationcount }) }))]}
        />
        <Select label={t.genre} value={genre} onChange={setGenre} searchable containerClassName="w-full sm:w-48" options={[{ value: "", label: t.anyGenre }, ...GENRES.map((g) => ({ value: g, label: g }))]} />
        <form
          className="flex min-w-0 flex-1 basis-56 items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            search();
          }}
        >
          <div className="min-w-0 flex-1">
            <label className="label" htmlFor="radio-name">
              {t.name}
            </label>
            <input id="radio-name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePh} dir="auto" />
          </div>
          <Button type="submit" variant="primary" className="gap-1.5" isLoading={busy}>
            <Search size={15} aria-hidden="true" />
            {t.search}
          </Button>
        </form>
        <Select label={t.order} value={order} onChange={(v) => setOrder(v as typeof order)} containerClassName="w-full sm:w-44" options={[{ value: "clickcount", label: t.popular }, { value: "votes", label: t.votes }, { value: "name", label: t.az }]} />
        <Check label={t.httpsOnly} v={httpsOnly} set={setHttpsOnly} />
        <p className="basis-full text-xs text-text-tertiary">{t.service}</p>
      </Controls>
      <ErrorText msg={err} />

      <div className="panel flex flex-wrap items-center gap-3">
        <Radio size={22} aria-hidden="true" className={cn("shrink-0", playing ? "text-brand-primary" : "text-text-tertiary")} />
        <div className="min-w-0 flex-1 basis-48" aria-live="polite">
          <div className="truncate text-sm font-medium text-text-primary" dir="auto">
            {now ? now.name : t.nothing}
          </div>
          <div className="truncate text-xs text-text-secondary">{now ? (loadingAudio ? t.connecting : playing ? t.playing : t.paused) : t.pick}</div>
        </div>
        {now && (
          <Button size="sm" variant={playing ? "secondary" : "primary"} className="gap-1.5" onClick={() => play(now)}>
            {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
            {playing ? t.pause : t.play}
          </Button>
        )}
        <div className="w-full sm:w-44">
          <Slider label={t.volume} min={0} max={100} step={1} value={vol} onChange={setVol} showValue={false} />
        </div>
        <audio
          ref={audio}
          preload="none"
          onPlaying={() => (setPlaying(true), setLoadingAudio(false))}
          onPause={() => setPlaying(false)}
          onWaiting={() => setLoadingAudio(true)}
          onError={() => {
            setPlaying(false);
            setLoadingAudio(false);
            if (now) setErr(fmt(t.playErr, { n: now.name }));
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented value={view} onChange={setView} label={t.view} options={[{ value: "list", label: t.listView }, { value: "map", label: t.mapView }, { value: "fav", label: fmt(t.favView, { n: favs.length }) }]} />
        {view !== "fav" && list && (
          <span className="text-xs text-text-tertiary" aria-live="polite">
            {fmt(t.count, { n: shown.length })}
            {hiddenCount > 0 ? ` ${fmt(t.hidden, { n: hiddenCount })}` : ""}
          </span>
        )}
      </div>

      {view === "map" ? (
        <div className="panel">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full rounded-lg bg-surface-section" role="img" aria-label={t.mapLabel} direction="ltr">
            {[-60, -30, 0, 30, 60].map((lat) => (
              <line key={lat} x1={0} x2={W} y1={py(lat)} y2={py(lat)} className="stroke-border" strokeWidth={0.5} />
            ))}
            {[-120, -60, 0, 60, 120].map((lon) => (
              <line key={lon} y1={0} y2={H} x1={px(lon)} x2={px(lon)} className="stroke-border" strokeWidth={0.5} />
            ))}
            {(dots ?? []).map(([la, lo], i) => (
              <circle key={i} cx={px(lo)} cy={py(la)} r={2.2} className="fill-text-muted" opacity={0.5} />
            ))}
            {shown
              .filter((s) => s.geo_lat != null && s.geo_long != null)
              .map((s) => (
                <circle key={s.stationuuid} cx={px(s.geo_long!)} cy={py(s.geo_lat!)} r={now?.stationuuid === s.stationuuid ? 6 : 4} className={cn("cursor-pointer stroke-surface-card", now?.stationuuid === s.stationuuid ? "fill-semantic-success" : "fill-brand-primary")} strokeWidth={1} onClick={() => play(s)}>
                  <title>{`${s.name} (${s.country})`}</title>
                </circle>
              ))}
          </svg>
          <p className="mt-2 text-xs text-text-tertiary">{list ? fmt(t.mapHint, { n: shown.filter((s) => s.geo_lat != null).length }) : t.searchFirst}</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="text-sm text-text-tertiary">{view === "fav" ? t.noFavs : list ? t.noResults : t.searchFirst}</p>
      ) : (
        <ul className="panel divide-y divide-border p-0">
          {shown.map((s) => {
            const on = now?.stationuuid === s.stationuuid;
            return (
              <li key={s.stationuuid} className={cn("flex items-center gap-3 px-3 py-2.5", on && "bg-brand-primary-light/30")}>
                <IconButton label={on && playing ? t.pause : fmt(t.playN, { n: s.name })} variant="secondary" onClick={() => play(s)} disabled={!playable(s)}>
                  {on && playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                </IconButton>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                    {s.name.trim() || "-"}
                  </div>
                  <div className="truncate text-xs text-text-secondary" dir="auto">
                    {[s.countrycode ? regionName(s.countrycode, s.country) : s.country, s.tags.split(",").slice(0, 3).join(", ")].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <span className="hidden shrink-0 gap-1 sm:flex">
                  {s.codec && <Badge>{`${s.codec}${s.bitrate ? ` ${s.bitrate}k` : ""}`}</Badge>}
                  {s.hls === 1 && <Badge variant="warning">HLS</Badge>}
                </span>
                {s.homepage && /^https?:\/\//.test(s.homepage) && (
                  <a href={s.homepage} target="_blank" rel="noopener noreferrer nofollow" aria-label={fmt(t.site, { n: s.name })} className="shrink-0 text-text-tertiary hover:text-text-primary">
                    <ExternalLink size={15} aria-hidden="true" />
                  </a>
                )}
                <IconButton label={isFav(s) ? t.unfav : t.fav} active={isFav(s)} onClick={() => toggleFav(s)}>
                  <Star size={16} aria-hidden="true" className={isFav(s) ? "fill-current text-semantic-warning" : undefined} />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-text-tertiary">{t.credit}</p>
    </div>
  );
}
