"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { ArrowLeftRight, Globe, Refresh } from "@/components/icons";
import { Check, ChipGroup, Controls, ErrorText, Panel, Stat, Stats, fmt, useUrlState, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_finance/num";
import { covered, fetchEcb, fetchFx, isStale, quote, SOURCE_LABEL, type FxData, type Source } from "./_finance/fx";
import { DataTable, Headline, Num } from "./_finance/ui";

// Currencies shown first (ECB reference set). Others follow from the second source.
const CODES = ["USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD", "CNY", "HKD", "SGD", "INR", "KRW", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "BGN", "ISK", "TRY", "ILS", "ZAR", "BRL", "MXN", "IDR", "MYR", "PHP", "THB"];
const CACHE = "nifkit:fx:v2";
const PAIR = "nifkit:fx:pair";
const POPULAR: [string, string][] = [
  ["USD", "EUR"],
  ["EUR", "USD"],
  ["GBP", "USD"],
  ["USD", "INR"],
  ["USD", "PKR"],
  ["USD", "AED"],
  ["USD", "JPY"],
  ["USD", "CAD"],
  ["EUR", "GBP"],
  ["USD", "NGN"],
];

/** Last rates downloaded in this browser (any tab), so a return visit converts without a new request. */
function readCache(): FxData {
  try {
    const raw = localStorage.getItem(CACHE);
    const r = raw ? (JSON.parse(raw) as FxData) : {};
    return r && typeof r === "object" ? r : {};
  } catch {
    return {};
  }
}

/** Every ISO currency the browser knows (also filters crypto and metals out of the second source). */
function allCurrencies(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("currency") ?? [];
  } catch {
    return [];
  }
}

export default function CurrencyConverter({ t, c }: ToolProps) {
  const [amount, setAmount] = useState("100");
  const [from, setFrom] = useState("USD");
  const [to, setTo] = useState("EUR");
  const [data, setData] = useState<FxData>({});
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [manualRate, setManualRate] = useState("");

  async function load(force = false) {
    const cached = readCache();
    setData(cached);
    const needEcb = force || isStale(cached.ecb);
    const needFx = force || isStale(cached.fx);
    if (!needEcb && !needFx) return;
    setLoading(true);
    setErr(null);
    const iso = new Set(allCurrencies());
    const [ecb, fx] = await Promise.allSettled([needEcb ? fetchEcb() : Promise.resolve(cached.ecb!), needFx ? fetchFx(iso) : Promise.resolve(cached.fx!)]);
    const next: FxData = { ...cached };
    if (ecb.status === "fulfilled") next.ecb = ecb.value;
    if (fx.status === "fulfilled") next.fx = fx.value;
    setData(next);
    try {
      localStorage.setItem(CACHE, JSON.stringify(next));
    } catch {
      /* storage full or blocked: rates still work for this visit */
    }
    if (ecb.status === "rejected" && fx.status === "rejected") {
      setErr(t.fetchError);
      if (!next.ecb && !next.fx) setManual(true);
    } else if (ecb.status === "rejected" || fx.status === "rejected") setErr(t.fetchPartial);
    setLoading(false);
  }

  // Rates load when the page opens (fresh cached rates are reused for 12 hours). Only the base code "EUR" is sent.
  useEffect(() => {
    load();
    if (!new URLSearchParams(location.search).has("from")) {
      try {
        const p = JSON.parse(localStorage.getItem(PAIR) || "null");
        if (Array.isArray(p) && typeof p[0] === "string" && typeof p[1] === "string") {
          setFrom(p[0]);
          setTo(p[1]);
        }
      } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(PAIR, JSON.stringify([from, to]));
    } catch {}
  }, [from, to]);
  // ?a=250&from=USD&to=JPY reopens this conversion.
  const code = (v: string) => (/^[A-Za-z]{3}$/.test(v) ? v.toUpperCase() : null);
  useUrlState({
    a: { value: amount.trim(), set: setAmount, default: "100", parse: (v) => (Number.isFinite(parseNum(v)) ? v.slice(0, 30) : null) },
    from: { value: from, set: setFrom, default: "USD", parse: code },
    to: { value: to, set: setTo, default: "EUR", parse: code },
  });

  const names = useMemo(() => {
    try {
      const dn = new Intl.DisplayNames(undefined, { type: "currency" });
      return (code: string) => dn.of(code) ?? code;
    } catch {
      return (code: string) => code;
    }
  }, []);
  const have = useMemo(() => covered(data), [data]);
  const codes = useMemo(() => {
    const extra = [...have].filter((k) => !CODES.includes(k)).sort();
    const more = manual ? allCurrencies().filter((k) => !CODES.includes(k) && !have.has(k)) : [];
    const listed = new Set([...CODES, ...extra, ...more]);
    return [...CODES, ...extra, ...more, ...[from, to].filter((k) => !listed.has(k))];
  }, [have, manual, from, to]);
  const options = codes.map((k) => ({ value: k, label: `${k} - ${names(k)}` }));

  const q = from === to ? null : quote(data, from, to);
  const rate = manual ? parseNum(manualRate) : from === to ? 1 : (q?.rate ?? NaN);
  const amt = parseNum(amount);
  const out = amt * rate;
  const money = (v: number, code: string) => {
    if (!Number.isFinite(v)) return "-";
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: code, maximumFractionDigits: Math.abs(v) < 1 ? 4 : 2 }).format(v);
    } catch {
      return `${nf(v, 2)} ${code}`;
    }
  };
  const day = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  const srcLine = (s: Source) => fmt(t.srcLine, { s: SOURCE_LABEL[s.id], d: day(s.date) });
  const ok = Number.isFinite(amt) && Number.isFinite(rate) && rate > 0;
  const any = !!(data.ecb || data.fx);
  const missing = any && !manual && from !== to && !q;

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[1fr_1fr_auto_1fr]">
        <Num label={t.amount} value={amount} onChange={setAmount} />
        <Select label={t.from} value={from} onChange={setFrom} options={options} searchable searchPlaceholder={t.search} />
        <div className="flex justify-center pb-0.5">
          <IconButton label={t.swap} variant="secondary" onClick={() => { setFrom(to); setTo(from); }}>
            <ArrowLeftRight size={18} />
          </IconButton>
        </div>
        <Select label={t.to} value={to} onChange={setTo} options={options} searchable searchPlaceholder={t.search} />
      </Controls>
      <ChipGroup
        size="sm"
        label={t.popular}
        options={POPULAR.map(([a, b]) => ({ value: `${a}-${b}`, label: `${a} → ${b}`, dir: "ltr" as const }))}
        onPick={(v) => {
          const [a, b] = v.split("-");
          setFrom(a);
          setTo(b);
        }}
      />

      {ok ? (
        <>
          <Headline label={`${money(amt, from)} =`} value={money(out, to)} sub={fmt(t.rateLine, { a: from, b: to, r: nf(rate, 6), ir: nf(1 / rate, 6) })} copy={plain(out, 10)} c={c} />
          <Stats>
            <Stat label={fmt(t.oneOf, { a: from })} value={`${nf(rate, 6)} ${to}`} />
            <Stat label={fmt(t.oneOf, { a: to })} value={`${nf(1 / rate, 6)} ${from}`} />
            <Stat label={t.rateDate} value={manual ? t.manual : q ? day(q.source.date) : "-"} hint={manual ? t.manualSource : q ? SOURCE_LABEL[q.source.id] : undefined} />
          </Stats>
        </>
      ) : (
        <p className="text-sm text-text-tertiary" aria-live="polite">
          {loading && !any ? t.loading : missing ? fmt(t.noPair, { a: from, b: to }) : manual ? t.enterManual : any ? t.enterAmount : t.needRates}
        </p>
      )}

      <Panel className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-primary-light text-brand-primary">
          <Globe size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 basis-56 space-y-0.5 text-sm">
          {any ? (
            <>
              {data.ecb && <p className="text-text-primary">{srcLine(data.ecb)}</p>}
              {data.fx && <p className="text-text-primary">{srcLine(data.fx)}</p>}
            </>
          ) : (
            <p className="text-text-primary">{loading ? t.loading : t.noRates}</p>
          )}
          <p className="text-xs text-text-tertiary">{t.sourceNote}</p>
        </div>
        <Button type="button" variant={any ? "secondary" : "primary"} className="gap-1.5" isLoading={loading} onClick={() => load(true)}>
          <Refresh size={15} aria-hidden="true" />
          {any ? t.refresh : t.getRates}
        </Button>
        <div className="w-full">
          <Check label={t.useManual} v={manual} set={setManual} />
          {!manual && <p className="mt-1 text-xs text-text-tertiary">{t.missingNote}</p>}
          {manual && (
            <Num
              label={fmt(t.manualRate, { a: from, b: to })}
              value={manualRate}
              onChange={setManualRate}
              suffix={to}
              hint={q ? fmt(t.marketHint, { v: nf(q.rate, 6), s: SOURCE_LABEL[q.source.id] }) : t.manualHint}
              className="mt-2 max-w-xs"
            />
          )}
        </div>
        <ErrorText msg={err} />
      </Panel>

      {ok && (
        <div className="grid gap-4 lg:grid-cols-2">
          <DataTable
            c={c}
            title={fmt(t.quick, { a: from, b: to })}
            head={[from, to]}
            rows={[1, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, 10000].map((v) => [money(v, from), money(v * rate, to)])}
          />
          {any && !manual && Number.isFinite(amt) && (
            <AllTable
              c={c}
              t={t}
              rows={codes
                .filter((k) => k !== from)
                .map((k) => ({ k, q: quote(data, from, k) }))
                .filter((r): r is { k: string; q: NonNullable<ReturnType<typeof quote>> } => !!r.q)
                .map(({ k, q }) => [`${k} - ${names(k)}`, money(amt * q.rate, k), q.source.id === "ecb" ? "ECB" : t.srcFx])}
              title={fmt(t.allTitle, { v: money(amt, from) })}
            />
          )}
        </div>
      )}
    </div>
  );
}

function AllTable({ rows, title, t, c }: { rows: string[][]; title: string; t: Record<string, string>; c: ToolProps["c"] }) {
  const csv = [[t.currency, t.value, t.source], ...rows].map((r) => r.map((x) => `"${x.replace(/"/g, '""')}"`).join(",")).join("\n");
  return <DataTable c={c} title={title} head={[t.currency, t.value, t.source]} rows={rows} csv={csv} filename="currency-rates.csv" />;
}
