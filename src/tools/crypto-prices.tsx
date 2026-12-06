"use client";
// Crypto prices from the CoinGecko public API. Research and spec: memory/discovery/tool-research/crypto-prices.md.
// One markets call per refresh, cached 60 s in memory and on the device; watchlist and amounts never leave the device.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { ArrowDown, ArrowUp, Close, ExternalLink, RotateCw, Search, Star } from "@/components/icons";
import { pageIntlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ChipGroup, CopyButton, EmptyState, ErrorText, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { getJson, loadLocal, netKind, saveLocal, type NetErrorKind } from "./_tk-rc-life/net";

const API = "https://api.coingecko.com/api/v3";
const VS = ["usd", "eur", "gbp", "jpy", "inr", "pkr", "cad", "aud", "chf", "cny", "brl", "try", "ngn", "aed", "sar", "btc", "eth"] as const;
type Vs = (typeof VS)[number];
type SortKey = "rank" | "name" | "price" | "h1" | "h24" | "d7" | "cap" | "vol";
const WATCH_KEY = "nifkit:crypto:watch";
const CACHE_KEY = "nifkit:crypto:cache";

type Coin = {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number | null;
  market_cap: number | null;
  market_cap_rank: number | null;
  total_volume: number | null;
  high_24h: number | null;
  low_24h: number | null;
  circulating_supply: number | null;
  max_supply: number | null;
  ath: number | null;
  ath_date: string | null;
  ath_change_percentage: number | null;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_24h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  sparkline_in_7d?: { price: number[] } | null;
};
type Snapshot = { vs: Vs; n: number; at: number; coins: Coin[] };
type Range = "1" | "7" | "30" | "365";

function localeVs(): Vs {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region ?? "";
    const map: Record<string, Vs> = { GB: "gbp", JP: "jpy", IN: "inr", PK: "pkr", CA: "cad", AU: "aud", CH: "chf", CN: "cny", BR: "brl", TR: "try", NG: "ngn", AE: "aed", SA: "sar" };
    const euro = ["DE", "FR", "ES", "IT", "NL", "BE", "AT", "IE", "PT", "FI", "GR", "SK", "SI", "LT", "LV", "EE", "LU", "MT", "CY", "HR"];
    return map[region] ?? (euro.includes(region) ? "eur" : "usd");
  } catch {
    return "usd";
  }
}

function money(v: number | null | undefined, vs: Vs, compact = false): string {
  if (v == null || !Number.isFinite(v)) return "-";
  const loc = pageIntlLocale();
  const abs = Math.abs(v);
  const digits = abs >= 1000 || compact ? { maximumFractionDigits: compact ? 2 : 0 } : abs >= 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumSignificantDigits: 4 };
  if (vs === "btc" || vs === "eth") return `${new Intl.NumberFormat(loc, { notation: compact ? "compact" : "standard", ...(abs >= 1 ? { maximumFractionDigits: 4 } : { maximumSignificantDigits: 4 }) }).format(v)} ${vs.toUpperCase()}`;
  return new Intl.NumberFormat(loc, { style: "currency", currency: vs.toUpperCase(), notation: compact ? "compact" : "standard", ...digits }).format(v);
}
const num = (v: number | null | undefined, compact = true) => (v == null ? "-" : new Intl.NumberFormat(pageIntlLocale(), { notation: compact ? "compact" : "standard", maximumFractionDigits: 2 }).format(v));

function Pct({ v }: { v: number | null | undefined }) {
  if (v == null || !Number.isFinite(v)) return <span className="text-text-tertiary">-</span>;
  const up = v >= 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 tabular-nums", up ? "text-semantic-success" : "text-semantic-error")} dir="ltr">
      {up ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />}
      {up ? "+" : "-"}
      {Math.abs(v).toFixed(2)}%
    </span>
  );
}

function Spark({ data, up, w = 110, h = 32, label }: { data: number[]; up: boolean; w?: number; h?: number; label?: string }) {
  if (data.length < 2) return null;
  const mn = Math.min(...data);
  const mx = Math.max(...data);
  const pts = data.map((v, i) => `${((i / (data.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - mn) / (mx - mn || 1)) * (h - 4)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="block">
      <polyline points={pts} fill="none" strokeWidth={1.6} className={up ? "stroke-semantic-success" : "stroke-semantic-error"} strokeLinejoin="round" />
    </svg>
  );
}

export default function CryptoPrices({ t, c }: ToolProps) {
  const [vs, setVs] = useState<Vs>("usd");
  const [n, setN] = useState(100);
  const [view, setView] = useState<"all" | "watch">("all");
  const [sort, setSort] = useState<SortKey>("rank");
  const [desc, setDesc] = useState(false);
  const [filter, setFilter] = useState("");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<NetErrorKind | null>(null);
  const [watch, setWatch] = useState<string[]>([]);
  const [sel, setSel] = useState("");
  const [extra, setExtra] = useState<Coin | null>(null);
  const [auto, setAuto] = useState(false);
  const [cool, setCool] = useState(0);
  const [nowTick, setNowTick] = useState(0);
  const [range, setRange] = useState<Range>("7");
  const [chart, setChart] = useState<number[] | null>(null);
  const [chartErr, setChartErr] = useState<NetErrorKind | null>(null);
  const [amount, setAmount] = useState<number | null>(1);
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [remoteMiss, setRemoteMiss] = useState("");
  const vsPicked = useRef(false);
  const [ready, setReady] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useUrlState({
    vs: { value: vs, default: "usd", set: (v: string) => { if ((VS as readonly string[]).includes(v)) { setVs(v as Vs); vsPicked.current = true; } } },
    coin: { value: sel, default: "", maxLen: 80, set: setSel },
    view: { value: view, default: "all", set: (v: string) => { if (v === "watch" || v === "all") setView(v); } },
    sort: { value: sort, default: "rank", set: (v: string) => { if (["rank", "name", "price", "h1", "h24", "d7", "cap", "vol"].includes(v)) setSort(v as SortKey); } },
    n: { value: String(n), default: "100", set: (v: string) => { if (v === "250" || v === "100") setN(Number(v)); } },
  });

  useEffect(() => {
    setWatch(loadLocal<string[]>(WATCH_KEY, []));
    if (!vsPicked.current) setVs(localeVs());
    const cached = loadLocal<Snapshot | null>(CACHE_KEY, null);
    if (cached?.coins?.length) setSnap(cached);
    setReady(true);
    const id = window.setInterval(() => setNowTick((x) => x + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const load = useCallback(
    async (force = false) => {
      setBusy(true);
      setErr(null);
      try {
        const coins = await getJson<Coin[]>(`${API}/coins/markets?vs_currency=${vs}&order=market_cap_desc&per_page=${n}&page=1&sparkline=true&price_change_percentage=1h%2C24h%2C7d`, { ttl: force ? 0 : 60_000, timeout: 20_000 });
        const s: Snapshot = { vs, n, at: Date.now(), coins };
        setSnap(s);
        saveLocal(CACHE_KEY, s);
        setCool(Date.now() + 30_000);
      } catch (e) {
        setErr(netKind(e));
      } finally {
        setBusy(false);
      }
    },
    [vs, n],
  );
  useEffect(() => {
    if (ready) void load();
  }, [load, ready]);
  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => document.visibilityState === "visible" && void load(true), 60_000);
    return () => window.clearInterval(id);
  }, [auto, load]);

  const fresh = snap && snap.vs === vs ? snap : null;
  const coins = fresh?.coins ?? [];
  const toggleWatch = (id: string) =>
    setWatch((w) => {
      const next = w.includes(id) ? w.filter((x) => x !== id) : [...w, id];
      saveLocal(WATCH_KEY, next);
      return next;
    });

  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    let list = coins.filter((x) => (view === "watch" ? watch.includes(x.id) : true) && (!f || x.name.toLowerCase().includes(f) || x.symbol.toLowerCase().includes(f) || x.id.includes(f)));
    if (extra && extra.id && !list.some((x) => x.id === extra.id) && (view === "all" ? !f || extra.name.toLowerCase().includes(f) || extra.symbol.toLowerCase().includes(f) : watch.includes(extra.id))) list = [extra, ...list];
    const val = (x: Coin): number | string => {
      switch (sort) {
        case "name": return x.name.toLowerCase();
        case "price": return x.current_price ?? -Infinity;
        case "h1": return x.price_change_percentage_1h_in_currency ?? -Infinity;
        case "h24": return x.price_change_percentage_24h_in_currency ?? -Infinity;
        case "d7": return x.price_change_percentage_7d_in_currency ?? -Infinity;
        case "cap": return x.market_cap ?? -Infinity;
        case "vol": return x.total_volume ?? -Infinity;
        default: return x.market_cap_rank ?? Infinity;
      }
    };
    return [...list].sort((a, b) => {
      const A = val(a), B = val(b);
      const r = typeof A === "string" ? A.localeCompare(B as string) : (A as number) - (B as number);
      return desc ? -r : r;
    });
  }, [coins, filter, view, watch, sort, desc, extra]);

  const coin = coins.find((x) => x.id === sel) ?? (extra?.id === sel ? extra : null);

  // Remote search for coins outside the loaded list.
  const remote = async () => {
    const q = filter.trim();
    if (!q || rows.length) return;
    setRemoteBusy(true);
    setRemoteMiss("");
    try {
      const r = await getJson<{ coins: { id: string }[] }>(`${API}/search?query=${encodeURIComponent(q)}`, { ttl: 600_000 });
      const id = r.coins?.[0]?.id;
      if (!id) return setRemoteMiss(q);
      const [m] = await getJson<Coin[]>(`${API}/coins/markets?vs_currency=${vs}&ids=${encodeURIComponent(id)}&sparkline=true&price_change_percentage=1h%2C24h%2C7d`, { ttl: 60_000 });
      if (!m) return setRemoteMiss(q);
      setExtra(m);
      setSel(m.id);
    } catch (e) {
      setErr(netKind(e));
    } finally {
      setRemoteBusy(false);
    }
  };

  // Chart for the selected coin: 7D comes from the sparkline, other ranges are fetched on demand.
  useEffect(() => {
    setChartErr(null);
    if (!coin) return setChart(null);
    if (range === "7") return setChart(coin.sparkline_in_7d?.price ?? null);
    const ctl = new AbortController();
    setChart(null);
    getJson<{ prices: [number, number][] }>(`${API}/coins/${coin.id}/market_chart?vs_currency=${vs}&days=${range}`, { signal: ctl.signal, ttl: 300_000 })
      .then((r) => {
        const p = r.prices.map((x) => x[1]);
        const step = Math.max(1, Math.floor(p.length / 200));
        setChart(p.filter((_, i) => i % step === 0 || i === p.length - 1));
      })
      .catch((e) => netKind(e) !== "abort" && setChartErr(netKind(e)));
    return () => ctl.abort();
  }, [coin?.id, range, vs]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (id: string) => {
    setSel(id);
    setRange("7");
    requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 1023px)").matches) panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const head = (k: SortKey, label: string, cls = "") => (
    <th scope="col" className={cn("px-2 py-2 font-medium", cls)} aria-sort={sort === k ? (desc ? "descending" : "ascending") : undefined}>
      <button
        type="button"
        className="inline-flex items-center gap-1 hover:text-text-primary"
        onClick={() => {
          if (sort === k) setDesc((d) => !d);
          else {
            setSort(k);
            setDesc(k !== "rank" && k !== "name");
          }
        }}
      >
        {label}
        {sort === k && (desc ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />)}
      </button>
    </th>
  );

  void nowTick;
  const ago = fresh ? Math.max(0, Math.round((Date.now() - fresh.at) / 1000)) : 0;
  const stamp = fresh ? new Intl.DateTimeFormat(pageIntlLocale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(fresh.at) : "";
  const coolLeft = Math.max(0, Math.ceil((cool - Date.now()) / 1000));
  const errMsg = err === "ratelimit" ? t.rateLimited : err === "offline" ? t.offline : err ? t.loadFailed : "";

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <div className="relative">
            <label htmlFor="cp-q" className="sr-only">
              {t.filterLabel}
            </label>
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
            <input
              id="cp-q"
              type="search"
              className="field ps-9"
              placeholder={t.filterPlaceholder}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setRemoteMiss("");
              }}
              onKeyDown={(e) => e.key === "Enter" && void remote()}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
            />
          </div>
          <Select label={t.currency} value={vs} onChange={(v) => { setVs(v as Vs); vsPicked.current = true; }} options={VS.map((v) => ({ value: v, label: v.toUpperCase() }))} searchable={false} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented value={view} onChange={setView} label={t.view} options={[{ value: "all", label: t.viewAll }, { value: "watch", label: fmt(t.viewWatch, { n: watch.length }) }]} />
          <ChipGroup label={t.howMany} showLabel="inline" size="sm" value={n} onChange={setN} options={[{ value: 100, label: t.top100 }, { value: 250, label: t.top250 }]} />
          <Switch checked={auto} onChange={setAuto} label={t.autoRefresh} size="sm" />
          <Button size="sm" variant="secondary" className="ms-auto gap-1.5" disabled={busy || coolLeft > 0} onClick={() => void load(true)}>
            {busy ? <Spinner size="sm" label={t.loading} /> : <RotateCw size={14} aria-hidden="true" />}
            {coolLeft > 0 ? fmt(t.refreshIn, { n: coolLeft }) : t.refresh}
          </Button>
        </div>
        {fresh && (
          <p className="text-xs text-text-tertiary" aria-live="polite">
            {fmt(t.stamp, { time: stamp, ago: ago < 60 ? fmt(t.secondsAgo, { n: ago }) : fmt(t.minutesAgo, { n: Math.round(ago / 60) }) })}{" "}
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
              {t.attribution}
            </a>
          </p>
        )}
        {errMsg && <ErrorText msg={fresh ? `${errMsg} ${t.showingCached}` : errMsg} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          {!fresh ? (
            busy ? (
              <div className="grid min-h-48 place-items-center">
                <Spinner label={t.loading} />
              </div>
            ) : (
              <div className="space-y-3">
                <EmptyState title={t.noData}>{errMsg || t.loadFailed}</EmptyState>
                <Button variant="secondary" onClick={() => void load(true)}>
                  {c.tryAgain}
                </Button>
              </div>
            )
          ) : !rows.length ? (
            view === "watch" && !filter ? (
              <EmptyState title={t.watchEmpty}>{t.watchEmptyHint}</EmptyState>
            ) : (
              <div className="space-y-3">
                <EmptyState title={fmt(t.noMatch, { q: filter.trim() })}>{remoteMiss ? fmt(t.remoteMiss, { q: remoteMiss }) : t.noMatchHint}</EmptyState>
                <Button variant="secondary" disabled={remoteBusy} onClick={() => void remote()} className="gap-1.5">
                  {remoteBusy ? <Spinner size="sm" label={t.loading} /> : <Search size={14} aria-hidden="true" />}
                  {fmt(t.searchAll, { q: filter.trim() })}
                </Button>
              </div>
            )
          ) : (
            <div className="panel overflow-x-auto p-0">
              <table className="w-full text-sm">
                <caption className="sr-only">{t.tableCaption}</caption>
                <thead className="border-b border-border text-start text-xs text-text-secondary">
                  <tr className="text-start">
                    <th scope="col" className="w-8 px-2 py-2">
                      <span className="sr-only">{t.watch}</span>
                    </th>
                    {head("rank", "#", "hidden text-end sm:table-cell")}
                    {head("name", t.coin, "text-start")}
                    {head("price", t.price, "text-end")}
                    {head("h1", "1h", "hidden text-end md:table-cell")}
                    {head("h24", "24h", "text-end")}
                    {head("d7", "7d", "hidden text-end md:table-cell")}
                    {head("cap", t.marketCap, "hidden text-end xl:table-cell")}
                    {head("vol", t.volume, "hidden text-end xl:table-cell")}
                    <th scope="col" className="hidden px-2 py-2 font-medium sm:table-cell">
                      {t.last7d}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((x) => {
                    const on = watch.includes(x.id);
                    const spark = x.sparkline_in_7d?.price ?? [];
                    return (
                      <tr key={x.id} className={cn("border-b border-border last:border-0 hover:bg-surface-section", sel === x.id && "bg-brand-primary/5")}>
                        <td className="px-2 py-1.5">
                          <IconButton label={on ? fmt(t.unwatch, { name: x.name }) : fmt(t.addWatch, { name: x.name })} size="sm" onClick={() => toggleWatch(x.id)}>
                            <Star className={on ? "fill-current text-semantic-warning" : undefined} />
                          </IconButton>
                        </td>
                        <td className="hidden px-2 py-1.5 text-end tabular-nums text-text-tertiary sm:table-cell">{x.market_cap_rank ?? "-"}</td>
                        <td className="px-2 py-1.5">
                          <button type="button" onClick={() => open(x.id)} className="flex min-w-0 items-center gap-2 text-start hover:underline">
                            <img src={x.image} alt="" width={20} height={20} loading="lazy" className="h-5 w-5 shrink-0 rounded-full" />
                            <span className="min-w-0">
                              <span className="block max-w-[9rem] truncate font-medium text-text-primary" dir="auto">
                                {x.name}
                              </span>
                              <span className="block text-xs uppercase text-text-tertiary" dir="ltr">
                                {x.symbol}
                              </span>
                            </span>
                          </button>
                        </td>
                        <td className="px-2 py-1.5 text-end font-medium tabular-nums" dir="ltr">
                          {money(x.current_price, vs)}
                        </td>
                        <td className="hidden px-2 py-1.5 text-end md:table-cell"><Pct v={x.price_change_percentage_1h_in_currency} /></td>
                        <td className="px-2 py-1.5 text-end"><Pct v={x.price_change_percentage_24h_in_currency} /></td>
                        <td className="hidden px-2 py-1.5 text-end md:table-cell"><Pct v={x.price_change_percentage_7d_in_currency} /></td>
                        <td className="hidden px-2 py-1.5 text-end tabular-nums xl:table-cell" dir="ltr">{money(x.market_cap, vs, true)}</td>
                        <td className="hidden px-2 py-1.5 text-end tabular-nums xl:table-cell" dir="ltr">{money(x.total_volume, vs, true)}</td>
                        <td className="hidden px-2 py-1.5 sm:table-cell">
                          <Spark data={spark} up={(spark[spark.length - 1] ?? 0) >= (spark[0] ?? 0)} w={90} h={28} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div ref={panel} className="scroll-mt-24 lg:sticky lg:top-20 lg:self-start">
          {!coin ? (
            <EmptyState title={t.pickTitle}>{t.pickHint}</EmptyState>
          ) : (
            <div className="panel space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <img src={coin.image} alt="" width={32} height={32} className="h-8 w-8 rounded-full" />
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-semibold text-text-primary" dir="auto">
                      {coin.name}
                    </h2>
                    <p className="text-xs uppercase text-text-tertiary" dir="ltr">
                      {coin.symbol} {coin.market_cap_rank ? `· #${coin.market_cap_rank}` : ""}
                    </p>
                  </div>
                </div>
                <IconButton label={t.close} onClick={() => setSel("")}>
                  <Close />
                </IconButton>
              </div>
              <div className="flex items-end justify-between gap-2">
                <p className="text-2xl font-bold tabular-nums text-text-primary" dir="ltr">
                  {money(coin.current_price, vs)}
                </p>
                <CopyButton text={money(coin.current_price, vs)} c={c} />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span>1h <Pct v={coin.price_change_percentage_1h_in_currency} /></span>
                <span>24h <Pct v={coin.price_change_percentage_24h_in_currency} /></span>
                <span>7d <Pct v={coin.price_change_percentage_7d_in_currency} /></span>
              </div>
              <div className="space-y-2">
                <ChipGroup label={t.chartRange} size="sm" value={range} onChange={setRange} options={[{ value: "1", label: "1D" }, { value: "7", label: "7D" }, { value: "30", label: "30D" }, { value: "365", label: "1Y" }]} />
                <div className="grid h-28 place-items-center rounded-lg bg-surface-section p-2">
                  {chart ? (
                    <Spark data={chart} up={(chart[chart.length - 1] ?? 0) >= (chart[0] ?? 0)} w={300} h={100} label={fmt(t.chartLabel, { name: coin.name, range })} />
                  ) : chartErr ? (
                    <span className="text-center text-xs text-semantic-error">{chartErr === "ratelimit" ? t.rateLimited : t.chartFailed}</span>
                  ) : (
                    <Spinner size="sm" label={t.loading} />
                  )}
                </div>
                {chart && (
                  <p className="flex justify-between text-xs text-text-tertiary" dir="ltr">
                    <span>{money(Math.min(...chart), vs)}</span>
                    <span>{money(Math.max(...chart), vs)}</span>
                  </p>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                {[
                  [t.high24, money(coin.high_24h, vs)],
                  [t.low24, money(coin.low_24h, vs)],
                  [t.marketCap, money(coin.market_cap, vs, true)],
                  [t.volume, money(coin.total_volume, vs, true)],
                  [t.supply, num(coin.circulating_supply)],
                  [t.maxSupply, coin.max_supply ? num(coin.max_supply) : t.noMax],
                  [t.ath, money(coin.ath, vs)],
                  [t.fromAth, coin.ath_change_percentage == null ? "-" : `${coin.ath_change_percentage.toFixed(1)}%`],
                ].map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="text-xs text-text-tertiary">{k}</dt>
                    <dd className="truncate tabular-nums text-text-primary" dir="ltr">
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
              {coin.ath_date && <p className="text-xs text-text-tertiary">{fmt(t.athOn, { date: new Intl.DateTimeFormat(pageIntlLocale(), { dateStyle: "medium" }).format(new Date(coin.ath_date)) })}</p>}
              <div className="space-y-2 border-t border-border pt-3">
                <NumberField label={fmt(t.convert, { sym: coin.symbol.toUpperCase() })} value={amount} onChange={setAmount} min={0} step={0.1} allowEmpty />
                <p className="text-lg font-semibold tabular-nums text-text-primary" dir="ltr">
                  {amount != null && coin.current_price != null ? money(amount * coin.current_price, vs) : "-"}
                </p>
              </div>
              <a href={`https://www.coingecko.com/en/coins/${coin.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-brand-primary hover:underline">
                {t.moreOnCg}
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.disclaimer}</p>
    </div>
  );
}
