"use client";
// Stock quotes and a watchlist on the user's own free Finnhub or Twelve Data key. Research and spec:
// memory/discovery/tool-research/stock-quotes.md. Keys: src/lib/key-vault.ts (sent only to the provider's API host).
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, TrendingDown, TrendingUp, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Check, ChipGroup, CopyButton, download, fmt, type ToolProps, useUrlState } from "./kit";
import { history, parseSymbols, profile, quote, search, sparkPath, toCsv, type Bar, type Match, type Quote, type QuoteProvider } from "./_tk-byok/quotes";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";

const PROVIDERS: QuoteProvider[] = ["finnhub", "twelvedata"];
const NAME: Record<QuoteProvider, string> = { finnhub: "Finnhub", twelvedata: "Twelve Data" };
/** Free-plan pacing: Finnhub 60 calls/min, Twelve Data 8 calls/min. */
const GAP: Record<QuoteProvider, number> = { finnhub: 120, twelvedata: 7600 };
const DEFAULT = "AAPL,MSFT,NVDA,GOOGL";
type Row = { q?: Quote; err?: string; loading?: boolean };
/** Search only runs for something that looks like a name or symbol. */
const SYMBOL_ONLY = /^[\p{L}\p{N} .&:^=/-]{1,40}$/u;

export default function StockQuotes({ t, c }: ToolProps) {
  const [provider, setProvider] = useState<QuoteProvider>("finnhub");
  const [list, setList] = useState(DEFAULT);
  useUrlState({
    p: { value: provider, set: (v) => PROVIDERS.includes(v as QuoteProvider) && setProvider(v as QuoteProvider), default: "finnhub" },
    s: { value: list, set: (v) => setList(parseSymbols(v).join(",")), default: DEFAULT },
  });
  const symbols = parseSymbols(list);
  const key = useKeyReady(provider);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [updated, setUpdated] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [bars, setBars] = useState<Bar[] | null>(null);
  const names = useRef(new Map<string, Partial<Quote>>());
  const run = useRef(0);
  const locale = typeof document !== "undefined" ? document.documentElement.lang || "en" : "en";

  const refresh = useCallback(
    async (only?: string[]) => {
      if (!key.ready) return;
      const id = ++run.current;
      const todo = only ?? symbols;
      setBusy(true);
      setErr(null);
      setRows((r) => ({ ...r, ...Object.fromEntries(todo.map((s) => [s, { ...r[s], loading: true }])) }));
      for (let i = 0; i < todo.length; i++) {
        if (run.current !== id) return;
        const s = todo[i];
        try {
          let qq = await quote(provider, s);
          if (provider === "finnhub") {
            if (!names.current.has(s)) names.current.set(s, (await profile(s)) ?? {});
            qq = { ...names.current.get(s), ...qq };
          }
          setRows((r) => ({ ...r, [s]: { q: qq } }));
        } catch (e) {
          const kind = (e as { kind?: string }).kind;
          const msg = byokErrorText(e, c, provider, { quota: fmt(t.errLimit, { name: NAME[provider] }), other: /unknown symbol|invalid symbol/i.test((e as Error).message) ? t.errSymbol : /access/i.test((e as Error).message) ? t.errPaid : undefined });
          setRows((r) => ({ ...r, [s]: { err: msg ?? t.errSymbol } }));
          if (kind === "badKey" || kind === "locked" || kind === "missing") {
            setErr(msg);
            break;
          }
          if (kind === "quota") {
            setErr(msg);
            break;
          }
        }
        if (i < todo.length - 1) await new Promise((res) => setTimeout(res, GAP[provider]));
      }
      if (run.current === id) {
        setBusy(false);
        setUpdated(Date.now());
        setRows((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...v, loading: false }])));
      }
    },
    [key.ready, provider, list, c, t], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    refresh();
    return () => void run.current++;
  }, [provider, key.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!auto || !key.ready) return;
    const every = provider === "twelvedata" ? Math.max(60_000, symbols.length * GAP.twelvedata + 5_000) : 60_000;
    const iv = setInterval(() => document.visibilityState === "visible" && refresh(), every);
    return () => clearInterval(iv);
  }, [auto, key.ready, provider, symbols.length, refresh]);

  useEffect(() => {
    const s = q.trim();
    if (!key.ready || !s || !SYMBOL_ONLY.test(s)) {
      setMatches([]);
      return;
    }
    const ac = new AbortController();
    search(provider, s, ac.signal)
      .then(setMatches)
      .catch(() => setMatches([]));
    return () => ac.abort();
  }, [q, provider, key.ready]);

  useEffect(() => {
    setBars(null);
    if (!sel || provider !== "twelvedata" || !key.ready) return;
    const ac = new AbortController();
    history(sel, 90, ac.signal)
      .then(setBars)
      .catch(() => setBars([]));
    return () => ac.abort();
  }, [sel, provider, key.ready]);

  function add(s: string) {
    const sym = parseSymbols(s)[0];
    if (!sym || symbols.includes(sym)) return;
    setList([...symbols, sym].join(","));
    setQ("");
    setMatches([]);
    refresh([sym]);
  }
  function drop(s: string) {
    setList(symbols.filter((x) => x !== s).join(","));
    if (sel === s) setSel(null);
  }

  const money = (v: number | undefined, cur?: string) => (v == null ? "" : cur ? new Intl.NumberFormat(locale, { style: "currency", currency: cur, maximumFractionDigits: v < 1 ? 4 : 2 }).format(v) : new Intl.NumberFormat(locale, { maximumFractionDigits: v < 1 ? 4 : 2 }).format(v));
  const pct = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
  const done = symbols.map((s) => rows[s]?.q).filter((x): x is Quote => !!x);
  const selQ = sel ? rows[sel]?.q : undefined;

  return (
    <div className="space-y-4">
      <ChipGroup label={t.provider} showLabel="inline" value={provider} onChange={setProvider} options={PROVIDERS.map((p) => ({ value: p, label: NAME[p] }))} />
      <KeyGate c={c} providers={[provider]} value={provider} />

      <div className="panel space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add(q);
          }}
        >
          <SearchInput value={q} onChange={setQ} placeholder={t.addPh} ariaLabel={t.add} debounceMs={350} clearLabel={c.clear} />
        </form>
        {matches.length > 0 && (
          <ul className="max-h-60 divide-y divide-border overflow-auto rounded-xl border border-border">
            {matches.map((m) => (
              <li key={m.symbol + (m.exchange ?? "")}>
                <button type="button" onClick={() => add(m.symbol)} className="flex w-full items-center gap-3 px-3 py-2 text-start text-sm hover:bg-surface-section focus-visible:bg-surface-section">
                  <span className="w-24 shrink-0 font-mono font-semibold" dir="ltr">
                    {m.symbol}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-text-secondary">{m.name}</span>
                  <span className="shrink-0 text-xs text-text-tertiary">{[m.exchange, m.type].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" isLoading={busy} disabled={!key.ready || busy || !symbols.length} onClick={() => refresh()}>
            <RefreshCw size={14} aria-hidden="true" />
            {t.refresh}
          </Button>
          <Check label={t.auto} v={auto} set={setAuto} />
          {updated && <span className="text-xs text-text-tertiary">{fmt(t.updated, { time: new Date(updated).toLocaleTimeString(locale) })}</span>}
        </div>
        {provider === "twelvedata" && symbols.length > 8 && <p className="text-xs text-text-tertiary">{t.slowTd}</p>}
        {err && (
          <p role="alert" className="text-sm text-semantic-error">
            {err}
          </p>
        )}
      </div>

      {selQ && (
        <section className="panel space-y-3" aria-label={selQ.symbol}>
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {selQ.logo && <img src={selQ.logo} alt="" className="h-10 w-10 rounded-lg bg-white object-contain p-1" referrerPolicy="no-referrer" />}
            <div className="min-w-0 flex-1">
              <p className="font-mono text-lg font-semibold" dir="ltr">
                {selQ.symbol}
              </p>
              <p className="text-sm text-text-secondary">{[selQ.name, selQ.exchange].filter(Boolean).join(" · ")}</p>
            </div>
            <IconButton size="sm" label={c.close ?? t.close} onClick={() => setSel(null)}>
              <X size={14} aria-hidden="true" />
            </IconButton>
          </div>
          {provider === "twelvedata" ? (
            bars == null ? (
              <p className="text-xs text-text-tertiary">{t.loadingChart}</p>
            ) : bars.length > 1 ? (
              <figure>
                <svg viewBox="0 0 300 80" className="h-28 w-full" preserveAspectRatio="none" role="img" aria-label={fmt(t.chartLabel, { sym: selQ.symbol, from: bars[0].t, to: bars[bars.length - 1].t })}>
                  <path d={sparkPath(bars, 300, 80)} fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" className={bars[bars.length - 1].c >= bars[0].c ? "stroke-semantic-success" : "stroke-semantic-error"} />
                </svg>
                <figcaption className="flex justify-between text-xs text-text-tertiary" dir="ltr">
                  <span>{bars[0].t}</span>
                  <span>{pct(((bars[bars.length - 1].c - bars[0].c) / bars[0].c) * 100)} · 90d</span>
                  <span>{bars[bars.length - 1].t}</span>
                </figcaption>
              </figure>
            ) : (
              <p className="text-xs text-text-tertiary">{t.noChart}</p>
            )
          ) : (
            <p className="text-xs text-text-tertiary">{t.chartTdOnly}</p>
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
            {(
              [
                [t.open, money(selQ.open, selQ.currency)],
                [t.prevClose, money(selQ.prevClose, selQ.currency)],
                [t.dayRange, selQ.low != null && selQ.high != null ? `${money(selQ.low, selQ.currency)} - ${money(selQ.high, selQ.currency)}` : ""],
                [t.range52, selQ.low52 != null && selQ.high52 != null ? `${money(selQ.low52, selQ.currency)} - ${money(selQ.high52, selQ.currency)}` : ""],
                [t.volume, selQ.volume != null ? new Intl.NumberFormat(locale, { notation: "compact" }).format(selQ.volume) : ""],
              ] as const
            )
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-text-tertiary">{k}</dt>
                  <dd className="tabular-nums" dir="ltr">
                    {v}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      )}

      <section aria-live="polite" aria-busy={busy} className="panel">
        {!symbols.length && <p className="py-4 text-center text-sm text-text-tertiary">{t.empty}</p>}
        <ul className="divide-y divide-border">
          {symbols.map((s) => {
            const r = rows[s];
            const qq = r?.q;
            const up = (qq?.change ?? 0) >= 0;
            const pos = qq && qq.high != null && qq.low != null && qq.high > qq.low ? ((qq.price - qq.low) / (qq.high - qq.low)) * 100 : null;
            return (
              <li key={s} className="flex items-center gap-3 py-2.5">
                <button type="button" onClick={() => setSel(sel === s ? null : s)} className="flex min-w-0 flex-1 items-center gap-3 text-start" aria-expanded={sel === s}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-sm font-semibold" dir="ltr">
                      {s}
                    </span>
                    <span className="block truncate text-xs text-text-tertiary">{r?.err ?? qq?.name ?? (r?.loading ? t.loading : "")}</span>
                  </span>
                  {pos != null && (
                    <span className="hidden h-1.5 w-20 rounded-full bg-surface-section sm:block" title={t.dayRange} aria-hidden="true">
                      <span className="block h-1.5 w-1.5 rounded-full bg-text-secondary" style={{ marginInlineStart: `calc(${pos.toFixed(0)}% - 3px)` }} />
                    </span>
                  )}
                  {qq && (
                    <span className="text-end tabular-nums" dir="ltr">
                      <span className="block text-sm font-semibold">{money(qq.price, qq.currency)}</span>
                      <span className={`inline-flex items-center gap-1 text-xs ${up ? "text-semantic-success" : "text-semantic-error"}`}>
                        {up ? <TrendingUp size={12} aria-hidden="true" /> : <TrendingDown size={12} aria-hidden="true" />}
                        {qq.change > 0 ? "+" : ""}
                        {money(qq.change)} ({pct(qq.changePct)})
                      </span>
                    </span>
                  )}
                </button>
                <IconButton size="sm" label={fmt(t.remove, { sym: s })} onClick={() => drop(s)}>
                  <X size={13} aria-hidden="true" />
                </IconButton>
              </li>
            );
          })}
        </ul>
        {done.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            <CopyButton text={done.map((x) => `${x.symbol}\t${x.price}\t${pct(x.changePct)}`).join("\n")} c={c} label={t.copy} />
            <Button type="button" size="sm" variant="ghost" onClick={() => download(toCsv(done), "quotes.csv", "text/csv;charset=utf-8")}>
              {t.csv}
            </Button>
          </div>
        )}
      </section>
      <p className="text-xs text-text-tertiary">{fmt(t.privacy, { name: NAME[provider] })}</p>
    </div>
  );
}

