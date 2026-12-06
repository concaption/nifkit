"use client";
// Start page "News" widget (Dashboard mode, loaded on demand). Hacker News, dev.to, new GitHub repos and
// Wikipedia's featured feed, fetched straight from each source (no proxy, no account) and cached for 15 min.
// Settings: "nifkit:start-news" ({ on: {source: bool}, tab }).
import { intlLocale } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Globe, MessageSquare, RefreshCw, Settings2, Star, TrendingUp } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented } from "@/components/ui/Segmented";
import { Switch } from "@/components/ui/Switch";
import { SOURCES, TTL, cached, loadSource, wikiLang, type NewsItem, type SourceId } from "@/lib/focus/news";
import { cn } from "@/lib/utils";
import { CARD, Label, MUTED, pick, usePhone, useStored, type Ui } from "./common";

type Prefs = { on: Record<SourceId, boolean>; tab: SourceId };
const DEF: Prefs = { on: { hn: true, devto: true, github: true, wiki: true }, tab: "hn" };
const clean = (v: unknown): Prefs => {
  const r = v as Partial<Prefs>;
  const on = { ...DEF.on };
  for (const s of SOURCES) if (typeof r?.on?.[s] === "boolean") on[s] = r.on[s];
  return { on, tab: SOURCES.includes(r?.tab as SourceId) ? (r!.tab as SourceId) : DEF.tab };
};
type Slot = { status: "loading" | "ok" | "error"; items: NewsItem[]; at: number };

const RTF = new Map<string, Intl.RelativeTimeFormat>();
export function timeAgo(t: number, locale: string, now = Date.now()) {
  // One formatter per locale (it used to be built for every item on every render).
  const tag = intlLocale(locale);
  let rtf = RTF.get(tag);
  if (!rtf) RTF.set(tag, (rtf = new Intl.RelativeTimeFormat(tag, { numeric: "auto", style: "short" })));
  const s = Math.round((t - now) / 1000);
  const a = Math.abs(s);
  if (a < 60) return rtf.format(0, "minute");
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (a < 30 * 86400) return rtf.format(Math.round(s / 86400), "day");
  return rtf.format(Math.round(s / (30 * 86400)), "month");
}

export default function NewsWidget({ ui, locale, compact }: { ui: Ui; locale: string; compact: boolean }) {
  const s = pick(ui, "startN_");
  const [prefs, save, ready] = useStored<Prefs>("nifkit:start-news", DEF, clean);
  const [slots, setSlots] = useState<Partial<Record<SourceId, Slot>>>({});
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const phone = usePhone();
  const ctl = useRef<Partial<Record<SourceId, AbortController>>>({});
  const nf = useMemo(() => new Intl.NumberFormat(intlLocale(locale), { notation: "compact" }), [locale]);
  const enabled = SOURCES.filter((x) => prefs.on[x]);
  const tab = enabled.includes(prefs.tab) ? prefs.tab : enabled[0];

  const fetchOne = (src: SourceId, force = false) => {
    ctl.current[src]?.abort();
    const c = new AbortController();
    ctl.current[src] = c;
    const hit = cached(src, src === "wiki" ? wikiLang(locale) : "");
    setSlots((x) => ({ ...x, [src]: { status: "loading", items: hit?.items ?? x[src]?.items ?? [], at: hit?.at ?? 0 } }));
    loadSource(src, locale, force, c.signal)
      .then((e) => !c.signal.aborted && setSlots((x) => ({ ...x, [src]: { status: "ok", items: e.items, at: e.at } })))
      .catch(() => !c.signal.aborted && setSlots((x) => ({ ...x, [src]: { status: "error", items: x[src]?.items ?? [], at: x[src]?.at ?? 0 } })));
  };

  // Load the visible source first; the others only when their tab is opened.
  useEffect(() => {
    if (!ready || !tab) return;
    const cur = slots[tab];
    if (!cur || (cur.status !== "loading" && Date.now() - cur.at > TTL && cur.status !== "error")) fetchOne(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, tab, locale]);
  useEffect(() => () => Object.values(ctl.current).forEach((c) => c?.abort()), []);

  if (!ready) return null;
  const slot = tab ? slots[tab] : undefined;
  const items = slot?.items ?? [];
  const shown = items.slice(0, more ? 15 : phone ? 3 : compact ? 6 : 8);

  const meta = (it: NewsItem) => {
    const bits: ReactNode[] = [];
    if (it.note === "tfa") bits.push(s.featured);
    if (it.time) bits.push(timeAgo(it.time, locale));
    if (it.points != null)
      bits.push(
        <span key="p" className="inline-flex items-center gap-0.5">
          <TrendingUp size={11} aria-hidden="true" />
          {nf.format(it.points)}
        </span>,
      );
    if (it.stars != null)
      bits.push(
        <span key="s" className="inline-flex items-center gap-0.5">
          <Star size={11} aria-hidden="true" />
          {nf.format(it.stars)}
        </span>,
      );
    if (it.views) bits.push(s.views.replace("{n}", nf.format(it.views)));
    if (it.lang) bits.push(it.lang);
    return bits;
  };

  return (
    <section>
      <Label
        icon={<Globe size={13} aria-hidden="true" />}
        action={
          <span className="flex items-center gap-0.5">
            {tab && (
              <IconButton label={s.refresh} size="sm" disabled={slot?.status === "loading"} onClick={() => fetchOne(tab, true)}>
                <RefreshCw className={cn(slot?.status === "loading" && "animate-spin")} aria-hidden="true" />
              </IconButton>
            )}
            <IconButton label={s.sources} size="sm" active={open} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              <Settings2 aria-hidden="true" />
            </IconButton>
          </span>
        }
      >
        {ui.startW_news}
      </Label>
      <div className={cn(CARD, compact ? "p-3" : "p-4", "space-y-3")}>
        {open && (
          <div className="grid gap-2 rounded-xl border border-border bg-surface-section p-3 @xl:grid-cols-2">
            {SOURCES.map((x) => (
              <Switch key={x} size="sm" checked={prefs.on[x]} onChange={(v) => save({ ...prefs, on: { ...prefs.on, [x]: v } })} label={s[`src_${x}`]} />
            ))}
          </div>
        )}
        {!enabled.length ? (
          <p className={MUTED}>{s.none}</p>
        ) : (
          <>
            {enabled.length > 1 && (
              <div className="overflow-x-auto">
                <Segmented value={tab!} onChange={(v) => (save({ ...prefs, tab: v }), setMore(false))} label={s.sources} size="sm" options={enabled.map((x) => ({ value: x, label: s[`short_${x}`] }))} />
              </div>
            )}
            {slot?.status === "error" && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-semantic-error/10 px-3 py-2 text-[13px] text-text-primary" role="alert">
                {s.error}
                <Button size="sm" variant="ghost" onClick={() => tab && fetchOne(tab, true)}>
                  {s.retry}
                </Button>
              </div>
            )}
            {!items.length && slot?.status !== "error" ? (
              <ul className="space-y-3" aria-busy="true" aria-label={s.loading}>
                {Array.from({ length: 5 }, (_, i) => (
                  <li key={i} className="space-y-1.5">
                    <div className="skeleton h-4 w-11/12 rounded" />
                    <div className="skeleton h-3 w-1/3 rounded" />
                  </li>
                ))}
              </ul>
            ) : (
              <ol className="space-y-2.5">
                {shown.map((it) => (
                  <li key={it.id} className="min-w-0">
                    <a href={it.url} target="_blank" rel="noopener noreferrer" className="line-clamp-2 text-[14px] font-medium leading-5 text-text-primary hover:text-brand-primary hover:underline" dir="auto">
                      {it.title}
                    </a>
                    {it.note && it.note !== "tfa" && (
                      <p className="line-clamp-1 text-[12.5px] text-text-secondary" dir="auto">
                        {it.note}
                      </p>
                    )}
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-text-tertiary">
                      <span>{s[`short_${tab}`]}</span>
                      {meta(it).map((b, i) => (
                        <span key={i} className="inline-flex items-center">
                          {b}
                        </span>
                      ))}
                      {it.discuss && it.discuss !== it.url && (
                        <a href={it.discuss} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 hover:text-text-primary hover:underline">
                          <MessageSquare size={11} aria-hidden="true" />
                          {nf.format(it.comments ?? 0)}
                          <span className="sr-only">{s.comments}</span>
                        </a>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
            )}
            {items.length > shown.length && (
              <Button size="sm" variant="ghost" onClick={() => setMore(true)}>
                {s.more}
              </Button>
            )}
          </>
        )}
        <p className="text-[11.5px] leading-4 text-text-tertiary">
          {s.privacy}
          {slot?.at ? ` · ${s.updated.replace("{t}", timeAgo(slot.at, locale))}` : ""}
        </p>
      </div>
    </section>
  );
}
