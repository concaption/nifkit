"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { ArrowLeftRight, Globe, Refresh } from "@/components/icons";
import { Check, Controls, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_finance/num";
import { DataTable, Headline, Num, statFit } from "./_finance/ui";

// Currencies with ECB daily reference rates.
const CODES = ["USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "NZD", "CNY", "HKD", "SGD", "INR", "KRW", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "BGN", "ISK", "TRY", "ILS", "ZAR", "BRL", "MXN", "IDR", "MYR", "PHP", "THB"];
const API = "https://api.frankfurter.app/latest";
const CACHE = "nifkit:fx:frankfurter";
type Rates = { base: string; date: string; rates: Record<string, number> };

function readCache(): Rates | null {
  try {
    const raw = sessionStorage.getItem(CACHE);
    return raw ? (JSON.parse(raw) as Rates) : null;
  } catch {
    return null;
  }
}

export default function CurrencyConverter({ t, c }: ToolProps) {
  const [amount, setAmount] = useState("100");
  const [from, setFrom] = useState("USD");
  const [to, setTo] = useState("EUR");
  const [data, setData] = useState<Rates | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [manualRate, setManualRate] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => setData(readCache()), []);

  async function load(base = from) {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`${API}?from=${encodeURIComponent(base)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { base: string; date: string; rates: Record<string, number> };
      if (!j || typeof j.rates !== "object") throw new Error("bad response");
      const next: Rates = { base: j.base, date: j.date, rates: { ...j.rates, [j.base]: 1 } };
      setData(next);
      try {
        sessionStorage.setItem(CACHE, JSON.stringify(next));
      } catch {
        /* storage full or blocked: rates still work for this visit */
      }
    } catch {
      setErr(t.fetchError);
      setManual(true);
    } finally {
      setLoading(false);
    }
  }

  // The first time the user changes anything, fetch rates if there are none yet.
  function act() {
    if (!touched) {
      setTouched(true);
      if (!data && !loading && !manual) load();
    }
  }

  const names = useMemo(() => {
    try {
      const dn = new Intl.DisplayNames(undefined, { type: "currency" });
      return (code: string) => dn.of(code) ?? code;
    } catch {
      return (code: string) => code;
    }
  }, []);
  const codes = useMemo(() => {
    const extra = data ? Object.keys(data.rates).filter((k) => !CODES.includes(k)) : [];
    return [...CODES, ...extra];
  }, [data]);
  const options = codes.map((k) => ({ value: k, label: `${k} - ${names(k)}` }));

  const cross = (a: string, b: string) => (data && data.rates[a] && data.rates[b] ? data.rates[b] / data.rates[a] : NaN);
  const rate = manual ? parseNum(manualRate) : from === to ? 1 : cross(from, to);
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
  const ok = Number.isFinite(amt) && Number.isFinite(rate) && rate > 0;
  const dateStr = data ? new Date(data.date + "T12:00:00").toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "";

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[1fr_1fr_auto_1fr]">
        <Num label={t.amount} value={amount} onChange={(v) => { setAmount(v); act(); }} />
        <Select label={t.from} value={from} onChange={(v) => { setFrom(v); act(); }} options={options} searchable searchPlaceholder={t.search} />
        <div className="flex justify-center pb-0.5">
          <IconButton label={t.swap} variant="secondary" onClick={() => { setFrom(to); setTo(from); act(); }}>
            <ArrowLeftRight size={18} />
          </IconButton>
        </div>
        <Select label={t.to} value={to} onChange={(v) => { setTo(v); act(); }} options={options} searchable searchPlaceholder={t.search} />
      </Controls>

      <Panel className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-primary-light text-brand-primary">
          <Globe size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 basis-56 text-sm">
          {data ? (
            <p className="text-text-primary">{fmt(t.ratesFrom, { d: dateStr })}</p>
          ) : (
            <p className="text-text-primary">{t.noRates}</p>
          )}
          <p className="text-xs text-text-tertiary">{t.sourceNote}</p>
        </div>
        <Button type="button" variant={data ? "secondary" : "primary"} className="gap-1.5" isLoading={loading} onClick={() => { setTouched(true); load(); }}>
          <Refresh size={15} aria-hidden="true" />
          {data ? t.refresh : t.getRates}
        </Button>
        <div className="w-full">
          <Check label={t.useManual} v={manual} set={setManual} />
          {manual && (
            <Num
              label={fmt(t.manualRate, { a: from, b: to })}
              value={manualRate}
              onChange={setManualRate}
              suffix={to}
              hint={Number.isFinite(cross(from, to)) ? fmt(t.marketHint, { v: nf(cross(from, to), 6) }) : t.manualHint}
              className="mt-2 max-w-xs"
            />
          )}
        </div>
        <ErrorText msg={err} />
      </Panel>

      {ok ? (
        <>
          <Headline label={`${money(amt, from)} =`} value={money(out, to)} sub={fmt(t.rateLine, { a: from, b: to, r: nf(rate, 6), ir: nf(1 / rate, 6) })} copy={plain(out, 10)} c={c} />
          <Stats className={statFit}>
            <Stat label={fmt(t.oneOf, { a: from })} value={`${nf(rate, 6)} ${to}`} />
            <Stat label={fmt(t.oneOf, { a: to })} value={`${nf(1 / rate, 6)} ${from}`} />
            <Stat label={t.rateDate} value={manual ? t.manual : dateStr || "-"} hint={manual ? t.manualSource : "ECB via Frankfurter"} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <DataTable
              c={c}
              title={fmt(t.quick, { a: from, b: to })}
              head={[from, to]}
              rows={[1, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, 10000].map((v) => [money(v, from), money(v * rate, to)])}
            />
            {data && !manual && (
              <DataTable
                c={c}
                title={fmt(t.allTitle, { v: money(amt, from) })}
                head={[t.currency, t.value]}
                rows={codes.filter((k) => k !== from && data.rates[k]).map((k) => [`${k} - ${names(k)}`, money(amt * cross(from, k), k)])}
              />
            )}
          </div>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{manual ? t.enterManual : data ? t.enterAmount : t.needRates}</p>
      )}
    </div>
  );
}
