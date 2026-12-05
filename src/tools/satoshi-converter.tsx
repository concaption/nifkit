"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { RefreshCw } from "@/components/icons";
import { CopyButton, ErrorText, fmt, type ToolProps } from "./kit";
import { parseNum } from "./_finance/num";
import { getJson } from "./_life-sc/store";

// Everything is held as an exact BigInt count of millisatoshi (1 BTC = 10^11 msat).
const UNITS = [
  { k: "btc", label: "BTC", scale: 11 },
  { k: "mbtc", label: "mBTC", scale: 8 },
  { k: "bits", label: "bits (μBTC)", scale: 5 },
  { k: "sat", label: "sat", scale: 3 },
  { k: "msat", label: "msat", scale: 0 },
] as const;
type Unit = (typeof UNITS)[number]["k"];
const FIATS = ["usd", "eur", "gbp", "jpy", "cny", "inr", "pkr", "cad", "aud", "chf", "brl", "aed", "sar", "try", "ngn", "zar", "krw", "mxn"];

/** "0.0012" in a unit with 10^scale msat per unit -> msat. null if not a number. */
function toMsat(raw: string, scale: number): bigint | null {
  const s = raw.trim().replace(/[\s_,]/g, "");
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!s || !m || (!m[1] && !m[2])) return null;
  const frac = (m[2] ?? "").slice(0, scale).padEnd(scale, "0");
  return BigInt((m[1] || "0") + frac);
}

/** msat -> exact decimal string in a unit, without trailing zeros. */
function fromMsat(v: bigint, scale: number): string {
  const s = v.toString().padStart(scale + 1, "0");
  const int = s.slice(0, s.length - scale) || "0";
  const frac = scale ? s.slice(s.length - scale).replace(/0+$/, "") : "";
  return (int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? `.${frac}` : ""));
}

export default function SatoshiConverter({ t, c }: ToolProps) {
  const [msat, setMsat] = useState<bigint | null>(100_000_000_000n);
  const [edit, setEdit] = useState<{ k: string; v: string } | null>(null);
  const [fiat, setFiat] = useState("usd");
  const [price, setPrice] = useState<{ cur: string; v: number; ch: number | null; at: Date } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const valOf = (k: Unit, scale: number) => (edit?.k === k ? edit.v : msat == null ? "" : fromMsat(msat, scale));
  const onUnit = (k: Unit, scale: number, v: string) => {
    setEdit({ k, v });
    setMsat(toMsat(v, scale));
  };
  const priceNow = price && price.cur === fiat ? price : null;
  const fiatVal = edit?.k === "fiat" ? edit.v : priceNow && msat != null ? (Number(msat) / 1e11 * priceNow.v).toLocaleString(undefined, { maximumFractionDigits: 2 }) : "";
  const onFiat = (v: string) => {
    setEdit({ k: "fiat", v });
    const n = parseNum(v);
    if (priceNow && n >= 0) setMsat(BigInt(Math.round((n / priceNow.v) * 1e11)));
    else setMsat(null);
  };

  const getPrice = async (cur = fiat) => {
    setBusy(true);
    setErr("");
    try {
      const j = await getJson<{ bitcoin: Record<string, number> }>(`https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=${cur}&include_24hr_change=true`);
      const v = j.bitcoin?.[cur];
      if (!(v > 0)) throw new Error(t.noPrice);
      setPrice({ cur, v, ch: j.bitcoin[`${cur}_24h_change`] ?? null, at: new Date() });
      setEdit(null);
    } catch (e) {
      setErr(fmt(t.priceErr, { e: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  };
  const money = (v: number) => {
    try {
      return v.toLocaleString(undefined, { style: "currency", currency: fiat.toUpperCase(), maximumFractionDigits: v < 1 ? 6 : 2 });
    } catch {
      return `${v.toFixed(2)} ${fiat.toUpperCase()}`;
    }
  };

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        {UNITS.map((u) => {
          const v = valOf(u.k, u.scale);
          return (
            <div key={u.k} className="grid items-center gap-2 sm:grid-cols-[9rem_1fr_auto]">
              <label htmlFor={`sat-${u.k}`} className="text-sm font-medium text-text-primary" dir="ltr">
                {u.label}
              </label>
              <input
                id={`sat-${u.k}`}
                className="field font-mono tabular-nums"
                inputMode="decimal"
                dir="ltr"
                spellCheck={false}
                value={v}
                onChange={(e) => onUnit(u.k, u.scale, e.target.value)}
                onBlur={() => setEdit(null)}
                aria-describedby="sat-hint"
              />
              <CopyButton text={v.replace(/,/g, "")} c={c} />
            </div>
          );
        })}
        <p id="sat-hint" className="text-xs text-text-tertiary">
          {t.unitsHint}
        </p>
        {edit && edit.k !== "fiat" && msat == null && edit.v.trim() && <ErrorText msg={t.invalid} />}
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label={t.currency}
            value={fiat}
            onChange={(v) => {
              setFiat(v);
              if (price) getPrice(v);
            }}
            searchable
            containerClassName="w-full sm:w-40"
            options={FIATS.map((f) => ({ value: f, label: f.toUpperCase() }))}
          />
          <div className="min-w-0 flex-1 basis-48">
            <label htmlFor="sat-fiat" className="label">
              {fmt(t.fiatValue, { c: fiat.toUpperCase() })}
            </label>
            <input id="sat-fiat" className="field font-mono tabular-nums" inputMode="decimal" dir="ltr" value={fiatVal} disabled={!priceNow} placeholder={priceNow ? "" : t.needPrice} onChange={(e) => onFiat(e.target.value)} onBlur={() => setEdit(null)} />
          </div>
          <Button variant={priceNow ? "secondary" : "primary"} className="gap-1.5" isLoading={busy} onClick={() => getPrice()}>
            <RefreshCw size={15} aria-hidden="true" />
            {priceNow ? t.refresh : t.getPrice}
          </Button>
        </div>
        <ErrorText msg={err} />
        {priceNow && (
          <p className="text-sm text-text-secondary" aria-live="polite">
            {fmt(t.priceLine, { p: money(priceNow.v), s: money(priceNow.v / 1e8), t: priceNow.at.toLocaleTimeString() })}
            {priceNow.ch != null && <span className={priceNow.ch >= 0 ? "ms-2 text-semantic-success" : "ms-2 text-semantic-error"} dir="ltr">{`${priceNow.ch >= 0 ? "+" : ""}${priceNow.ch.toFixed(2)}% 24h`}</span>}
          </p>
        )}
        <p className="text-xs text-text-tertiary">{t.service}</p>
      </div>
    </div>
  );
}
