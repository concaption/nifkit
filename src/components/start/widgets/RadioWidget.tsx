"use client";
// Start page "Radio" widget (Dashboard mode, loaded on demand). Searches the community Radio Browser directory
// only after a click, plays a station's own HTTPS stream in a plain <audio> element (never autoplays) and keeps
// favourites, tag, country and volume in "nifkit:start-radio".
import { useEffect, useRef, useState } from "react";
import { Pause, Play, Radio, Search, Star, Square } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { COUNTRIES, DEFAULT_RADIO, RADIO_KEY, TAGS, cleanRadio, searchStations, type RadioPrefs, type Station } from "@/lib/focus/radio";
import { cn } from "@/lib/utils";
import { CARD, Label, MUTED, pick, usePhone, useStored, type Ui } from "./common";

type Play = { st: Station; state: "loading" | "playing" | "paused" | "error" };

export default function RadioWidget({ ui, locale, compact }: { ui: Ui; locale: string; compact: boolean }) {
  const s = pick(ui, "startR_");
  const [prefs, save, ready] = useStored<RadioPrefs>(RADIO_KEY, DEFAULT_RADIO, cleanRadio);
  const [view, setView] = useState<"search" | "favs">("search");
  const [list, setList] = useState<Station[] | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [more, setMore] = useState(false);
  const [opened, setOpened] = useState(false);
  const phone = usePhone();
  const [play, setPlay] = useState<Play | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const ctl = useRef<AbortController | null>(null);
  const searched = useRef(false);
  const regions = (() => {
    try {
      return new Intl.DisplayNames([locale], { type: "region" });
    } catch {
      return null;
    }
  })();

  const search = (tag = prefs.tag, country = prefs.country) => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    searched.current = true;
    setStatus("loading");
    setMore(false);
    searchStations(tag, country, c.signal)
      .then((r) => !c.signal.aborted && (setList(r), setStatus("idle")))
      .catch(() => !c.signal.aborted && setStatus("error"));
  };
  const setPrefs = (p: Partial<RadioPrefs>) => {
    const next = { ...prefs, ...p };
    save(next);
    // After the first search the user has opted in: refresh results when the filters change.
    if (searched.current && (p.tag !== undefined || p.country !== undefined)) search(next.tag, next.country);
  };

  useEffect(() => {
    if (audio.current) audio.current.volume = (prefs.volume / 100) ** 2;
  }, [prefs.volume, play]);
  useEffect(
    () => () => {
      ctl.current?.abort();
      const a = audio.current;
      if (a) {
        a.pause();
        a.removeAttribute("src");
      }
    },
    [],
  );

  const start = (st: Station) => {
    const a = audio.current;
    if (!a) return;
    if (play?.st.id === st.id && play.state !== "error") {
      if (a.paused) void a.play().catch(() => setPlay({ st, state: "error" }));
      else a.pause();
      return;
    }
    setPlay({ st, state: "loading" });
    a.src = st.url;
    a.volume = (prefs.volume / 100) ** 2;
    void a.play().catch(() => setPlay((p) => (p?.st.id === st.id ? { st, state: "error" } : p)));
  };
  const stop = () => {
    const a = audio.current;
    if (a) {
      a.pause();
      a.removeAttribute("src");
      a.load();
    }
    setPlay(null);
  };
  const isFav = (st: Station) => prefs.favs.some((x) => x.id === st.id);
  const toggleFav = (st: Station) => save({ ...prefs, favs: isFav(st) ? prefs.favs.filter((x) => x.id !== st.id) : [st, ...prefs.favs].slice(0, 50) });

  if (!ready) return null;
  const rows = view === "favs" ? prefs.favs : (list ?? []);
  const shown = rows.slice(0, more ? 40 : compact ? 5 : 7);

  const row = (st: Station) => {
    const cur = play?.st.id === st.id ? play : null;
    const playingNow = cur?.state === "playing" || cur?.state === "loading";
    return (
      <li key={st.id} className={cn("flex items-center gap-2 rounded-xl px-1 py-1", cur && "bg-surface-section")}>
        <IconButton label={(playingNow ? s.pause : s.play).replace("{name}", st.name)} size="sm" variant="secondary" onClick={() => start(st)}>
          {playingNow ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </IconButton>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-medium text-text-primary" dir="auto">
            {st.name}
          </p>
          <p className="truncate text-[11.5px] text-text-tertiary" dir="auto">
            {[st.cc && regions ? (regions.of(st.cc) ?? st.country) : st.country, st.codec, st.bitrate ? `${st.bitrate} kbps` : ""].filter(Boolean).join(" · ")}
          </p>
        </div>
        <IconButton label={(isFav(st) ? s.unfav : s.fav).replace("{name}", st.name)} size="sm" active={isFav(st)} aria-pressed={isFav(st)} onClick={() => toggleFav(st)}>
          <Star className={cn(isFav(st) && "fill-current text-amber-500")} aria-hidden="true" />
        </IconButton>
      </li>
    );
  };

  // Phones: one row (current genre + Find stations) until the user opens it, so the dashboard stays short.
  if (phone && !opened && !play && !list)
    return (
      <section>
        <Label icon={<Radio size={13} aria-hidden="true" />}>{ui.startW_radio}</Label>
        <div className={cn(CARD, "flex items-center gap-3 p-3")}>
          <button type="button" onClick={() => setOpened(true)} aria-expanded={false} className="min-w-0 flex-1 truncate rounded-lg py-2 text-start text-[13.5px] font-medium text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
            {s[`tag_${prefs.tag}`] ?? prefs.tag}
            {prefs.favs.length > 0 && <span className="text-text-tertiary"> · {s.favs} {prefs.favs.length}</span>}
          </button>
          <Button size="sm" variant="primary" className="gap-1.5" isLoading={status === "loading"} onClick={() => (setOpened(true), search())}>
            <Search size={14} aria-hidden="true" />
            {s.find}
          </Button>
        </div>
      </section>
    );

  return (
    <section>
      <Label icon={<Radio size={13} aria-hidden="true" />}>{ui.startW_radio}</Label>
      <div className={cn(CARD, compact ? "p-3" : "p-4", "space-y-3")}>
        <audio
          ref={audio}
          preload="none"
          onPlaying={() => setPlay((p) => (p ? { ...p, state: "playing" } : p))}
          onPause={() => setPlay((p) => (p && p.state !== "error" ? { ...p, state: "paused" } : p))}
          onWaiting={() => setPlay((p) => (p ? { ...p, state: "loading" } : p))}
          onError={() => setPlay((p) => (p ? { ...p, state: "error" } : p))}
        />
        {play && (
          <div className="space-y-2 rounded-xl border border-border bg-surface-section p-3">
            <div className="flex items-center gap-2">
              <span className={cn("h-2 w-2 shrink-0 rounded-full", play.state === "playing" ? "bg-semantic-success" : play.state === "error" ? "bg-semantic-error" : "bg-text-muted")} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] uppercase tracking-wider text-text-tertiary">{play.state === "error" ? s.cantPlay : play.state === "loading" ? s.connecting : s.nowPlaying}</p>
                <p className="truncate text-[14px] font-semibold text-text-primary" dir="auto">
                  {play.st.name}
                </p>
              </div>
              <IconButton label={play.state === "playing" ? s.pause.replace("{name}", play.st.name) : s.play.replace("{name}", play.st.name)} variant="secondary" onClick={() => start(play.st)}>
                {play.state === "playing" ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              </IconButton>
              <IconButton label={s.stop} variant="secondary" onClick={stop}>
                <Square aria-hidden="true" />
              </IconButton>
            </div>
            <Slider label={s.volume} value={prefs.volume} min={0} max={100} step={1} onChange={(v) => save({ ...prefs, volume: v })} thumbLabel={s.volume} formatValue={(v) => `${v}%`} />
            {play.st.homepage && (
              <a href={play.st.homepage} target="_blank" rel="noopener noreferrer" className="block truncate text-[12px] text-text-secondary hover:underline" dir="ltr">
                {play.st.homepage.replace(/^https:\/\//, "")}
              </a>
            )}
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {play ? `${play.state === "error" ? s.cantPlay : play.state === "playing" ? s.nowPlaying : ""} ${play.state === "playing" || play.state === "error" ? play.st.name : ""}` : ""}
        </p>
        <Segmented
          value={view}
          onChange={setView}
          label={ui.startW_radio}
          size="sm"
          options={[
            { value: "search", label: s.browse },
            { value: "favs", label: s.favs, count: prefs.favs.length },
          ]}
        />
        {view === "search" && (
          <>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={s.genre}>
              {TAGS.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={prefs.tag === t}
                  onClick={() => setPrefs({ tag: t })}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[12.5px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-10",
                    prefs.tag === t ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
                  )}
                >
                  {s[`tag_${t}`] ?? t}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Select
                size="sm"
                searchable
                containerClassName="min-w-0 flex-[1_1_11rem]"
                aria-label={s.country}
                value={prefs.country}
                onChange={(v) => setPrefs({ country: v })}
                options={[{ value: "", label: s.anyCountry }, ...COUNTRIES.map((c) => ({ value: c, label: regions?.of(c) ?? c })).sort((a, b) => a.label.localeCompare(b.label, locale))]}
              />
              <Button size="sm" variant="primary" className="gap-1.5" isLoading={status === "loading"} onClick={() => search()}>
                <Search size={14} aria-hidden="true" />
                {list ? s.searchAgain : s.find}
              </Button>
            </div>
            {status === "error" && (
              <p className="rounded-xl bg-semantic-error/10 px-3 py-2 text-[13px] text-text-primary" role="alert">
                {s.error}
              </p>
            )}
            {list && !list.length && status === "idle" && <p className={MUTED}>{s.noResults}</p>}
          </>
        )}
        {view === "favs" && !prefs.favs.length && <p className={MUTED}>{s.noFavs}</p>}
        {shown.length > 0 && <ul className="space-y-0.5">{shown.map(row)}</ul>}
        {rows.length > shown.length && (
          <Button size="sm" variant="ghost" onClick={() => setMore(true)}>
            {s.more}
          </Button>
        )}
        <p className="text-[11.5px] leading-4 text-text-tertiary">{s.privacy}</p>
      </div>
    </section>
  );
}
