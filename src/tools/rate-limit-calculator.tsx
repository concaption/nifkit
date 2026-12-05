"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Stat, Stats, fmt, type ToolProps } from "./kit";

const UNITS = { s: 1, min: 60, h: 3600, d: 86400, mo: 2592000 } as const;
type Unit = keyof typeof UNITS;

function num(n: number, digits = 2) {
  if (!isFinite(n)) return "∞";
  if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString();
  return Number(n.toFixed(digits)).toLocaleString();
}

export default function RateLimitCalculator({ t }: ToolProps) {
  const dur = (sec: number) => {
    if (!isFinite(sec)) return t.never;
    if (sec < 1) return `${num(sec * 1000)} ms`;
    if (sec < 120) return `${num(sec, 1)} ${t.u_s}`;
    if (sec < 7200) return `${num(sec / 60, 1)} ${t.u_min}`;
    if (sec < 172800) return `${num(sec / 3600, 1)} ${t.u_h}`;
    return `${num(sec / 86400, 1)} ${t.u_d}`;
  };
  const unitOpts = (Object.keys(UNITS) as Unit[]).map((u) => ({ value: u, label: t["per_" + u] }));

  // 1. conversion
  const [n, setN] = useState<number | null>(100);
  const [unit, setUnit] = useState<Unit>("min");
  const rps = (n ?? 0) / UNITS[unit];

  // 2. token bucket
  const [cap, setCap] = useState<number | null>(20);
  const [refill, setRefill] = useState<number | null>(5);
  const [refillUnit, setRefillUnit] = useState<Unit>("s");
  const [send, setSend] = useState<number | null>(10);
  const [sendUnit, setSendUnit] = useState<Unit>("s");
  const [window, setWindow] = useState<number | null>(60);
  const bucket = useMemo(() => {
    const B = cap ?? 0,
      r = (refill ?? 0) / UNITS[refillUnit],
      R = (send ?? 0) / UNITS[sendUnit],
      T = window ?? 0;
    const throttleAt = R > r ? B / (R - r) : Infinity;
    const accepted = Math.min(R * T, B + r * T);
    const rejected = Math.max(0, R * T - accepted);
    return { r, R, throttleAt, accepted, rejected, refillFull: r > 0 ? B / r : Infinity, sustain: Math.min(R, r) };
  }, [cap, refill, refillUnit, send, sendUnit, window]);

  // 3. workers
  const [limit, setLimit] = useState<number | null>(600);
  const [limitUnit, setLimitUnit] = useState<Unit>("min");
  const [workers, setWorkers] = useState<number | null>(8);
  const [margin, setMargin] = useState<number | null>(10);
  const total = (limit ?? 0) / UNITS[limitUnit];
  const perWorker = workers ? (total * (1 - (margin ?? 0) / 100)) / workers : 0;

  // 4. Little's law
  const [latency, setLatency] = useState<number | null>(250);
  const concurrency = total * ((latency ?? 0) / 1000);

  // 5. batch job
  const [jobs, setJobs] = useState<number | null>(50000);
  const [retry, setRetry] = useState<number | null>(2);
  const [perItem, setPerItem] = useState<number | null>(1);
  const batchCalls = (jobs ?? 0) * (perItem ?? 1) * (1 + (retry ?? 0) / 100);
  const batchSec = total > 0 ? batchCalls / (total * (1 - (margin ?? 0) / 100)) : Infinity;

  // 6. headers
  const [hdr, setHdr] = useState("X-RateLimit-Limit: 5000\nX-RateLimit-Remaining: 1200\nX-RateLimit-Reset: " + (Math.floor(Date.now() / 1000) + 1800));
  const parsed = useMemo(() => {
    const h = new Map<string, string>();
    for (const line of hdr.split(/\r?\n/)) {
      const i = line.indexOf(":");
      if (i > 0) h.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
    }
    const get = (...ks: string[]) => ks.map((k) => h.get(k)).find((v) => v !== undefined);
    let lim = Number(get("x-ratelimit-limit", "ratelimit-limit", "x-rate-limit-limit"));
    let rem = Number(get("x-ratelimit-remaining", "ratelimit-remaining", "x-rate-limit-remaining"));
    let reset = Number(get("x-ratelimit-reset", "ratelimit-reset", "x-rate-limit-reset"));
    let windowSec: number | undefined;
    // IETF draft: RateLimit: limit=100, remaining=50, reset=30  /  RateLimit-Policy: 100;w=60
    const combo = h.get("ratelimit");
    if (combo) {
      const m = (k: string) => Number(new RegExp(`\\b${k}=(\\d+)`).exec(combo)?.[1]);
      if (!isNaN(m("limit"))) lim = m("limit");
      if (!isNaN(m("remaining")) || !isNaN(m("r"))) rem = isNaN(m("remaining")) ? m("r") : m("remaining");
      if (!isNaN(m("reset")) || !isNaN(m("t"))) reset = isNaN(m("reset")) ? m("t") : m("reset");
    }
    const pol = h.get("ratelimit-policy") ?? h.get("x-ratelimit-policy");
    if (pol) {
      const w = /\bw=(\d+)/.exec(pol)?.[1];
      if (w) windowSec = Number(w);
      const q = /\bq=(\d+)/.exec(pol)?.[1] ?? /^(\d+)/.exec(pol)?.[1];
      if (q && isNaN(lim)) lim = Number(q);
    }
    const retryAfter = h.get("retry-after");
    let retrySec: number | undefined;
    if (retryAfter) retrySec = /^\d+$/.test(retryAfter) ? Number(retryAfter) : Math.max(0, (Date.parse(retryAfter) - Date.now()) / 1000);
    // reset: epoch seconds, epoch ms, or delta seconds
    const now = Date.now() / 1000;
    let resetIn: number | undefined;
    let resetKind = "";
    if (!isNaN(reset)) {
      if (reset > 1e12) (resetIn = reset / 1000 - now), (resetKind = "epochMs");
      else if (reset > 1e9) (resetIn = reset - now), (resetKind = "epoch");
      else (resetIn = reset), (resetKind = "delta");
    }
    const any = !isNaN(lim) || !isNaN(rem) || resetIn !== undefined || retrySec !== undefined;
    return { any, lim, rem, resetIn, resetKind, retrySec, windowSec };
  }, [hdr]);

  const section = "panel space-y-3";
  return (
    <div className="space-y-4">
      <section className={section}>
        <h3 className="text-base font-semibold">{t.convertTitle}</h3>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label={t.requests} value={n} onChange={setN} min={0} step={1} className="w-40" />
          <Select label={t.per} value={unit} onChange={(v) => setUnit(v as Unit)} options={unitOpts} />
        </div>
        <Stats>
          {(Object.keys(UNITS) as Unit[]).map((u) => (
            <Stat key={u} label={t["per_" + u]} value={num(rps * UNITS[u])} />
          ))}
          <Stat label={t.interval} value={rps > 0 ? dur(1 / rps) : "-"} hint={t.intervalHint} />
        </Stats>
      </section>

      <section className={section}>
        <h3 className="text-base font-semibold">{t.bucketTitle}</h3>
        <p className="text-sm text-text-secondary">{t.bucketIntro}</p>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label={t.capacity} value={cap} onChange={setCap} min={0} className="w-36" />
          <NumberField label={t.refill} value={refill} onChange={setRefill} min={0} step={0.1} className="w-36" />
          <Select label={t.per} value={refillUnit} onChange={(v) => setRefillUnit(v as Unit)} options={unitOpts} />
          <NumberField label={t.clientRate} value={send} onChange={setSend} min={0} step={0.1} className="w-36" />
          <Select label={t.per} value={sendUnit} onChange={(v) => setSendUnit(v as Unit)} options={unitOpts} />
          <NumberField label={t.over} value={window} onChange={setWindow} min={0} suffix={t.u_s} className="w-36" />
        </div>
        <Stats>
          <Stat label={t.burst} value={num(cap ?? 0, 0)} hint={t.burstHint} />
          <Stat label={t.throttleAt} value={dur(bucket.throttleAt)} hint={isFinite(bucket.throttleAt) ? t.throttleHint : t.neverHint} />
          <Stat label={fmt(t.acceptedIn, { s: num(window ?? 0, 0) })} value={num(bucket.accepted, 0)} />
          <Stat label={t.rejected} value={<span className={bucket.rejected ? "text-semantic-error" : undefined}>{num(bucket.rejected, 0)}</span>} />
          <Stat label={t.sustained} value={`${num(bucket.sustain)}/${t.u_s}`} />
          <Stat label={t.refillFull} value={dur(bucket.refillFull)} />
        </Stats>
      </section>

      <section className={section}>
        <h3 className="text-base font-semibold">{t.workersTitle}</h3>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label={t.limit} value={limit} onChange={setLimit} min={0} className="w-40" />
          <Select label={t.per} value={limitUnit} onChange={(v) => setLimitUnit(v as Unit)} options={unitOpts} />
          <NumberField label={t.workers} value={workers} onChange={setWorkers} min={1} className="w-32" />
          <NumberField label={t.margin} value={margin} onChange={setMargin} min={0} max={90} suffix="%" className="w-32" />
          <NumberField label={t.latency} value={latency} onChange={setLatency} min={0} suffix="ms" className="w-36" />
        </div>
        <Stats>
          <Stat label={t.perWorker} value={`${num(perWorker)}/${t.u_s}`} hint={perWorker > 0 ? fmt(t.everyMs, { ms: num(1000 / perWorker, 0) }) : undefined} />
          <Stat label={t.perWorkerMin} value={num(perWorker * 60)} />
          <Stat label={t.concurrency} value={num(Math.ceil(concurrency), 0)} hint={t.littleHint} />
          <Stat label={t.perWorkerConc} value={workers ? num(Math.max(1, Math.ceil(concurrency / workers)), 0) : "-"} />
        </Stats>
      </section>

      <section className={section}>
        <h3 className="text-base font-semibold">{t.batchTitle}</h3>
        <div className="flex flex-wrap items-end gap-3">
          <NumberField label={t.items} value={jobs} onChange={setJobs} min={0} className="w-40" />
          <NumberField label={t.callsPerItem} value={perItem} onChange={setPerItem} min={1} className="w-36" />
          <NumberField label={t.retries} value={retry} onChange={setRetry} min={0} suffix="%" className="w-32" />
        </div>
        <Stats>
          <Stat label={t.totalCalls} value={num(batchCalls, 0)} />
          <Stat label={t.batchTime} value={dur(batchSec)} hint={fmt(t.batchHint, { rate: num(total * (1 - (margin ?? 0) / 100)) })} />
          <Stat label={t.finishAt} value={isFinite(batchSec) ? new Date(Date.now() + batchSec * 1000).toLocaleString() : "-"} />
        </Stats>
      </section>

      <section className={section}>
        <h3 className="text-base font-semibold">{t.headersTitle}</h3>
        <label className="label" htmlFor="rl-h">{t.headersLabel}</label>
        <textarea id="rl-h" className="code-field min-h-28" dir="ltr" spellCheck={false} value={hdr} onChange={(e) => setHdr(e.target.value)} placeholder="X-RateLimit-Remaining: 42" />
        {parsed.any ? (
          <Stats>
            {!isNaN(parsed.lim) && <Stat label={t.limit} value={num(parsed.lim, 0)} hint={parsed.windowSec ? fmt(t.perWindow, { w: dur(parsed.windowSec) }) : undefined} />}
            {!isNaN(parsed.rem) && <Stat label={t.remaining} value={num(parsed.rem, 0)} hint={!isNaN(parsed.lim) && parsed.lim > 0 ? fmt(t.usedPct, { p: num(100 - (parsed.rem / parsed.lim) * 100, 0) }) : undefined} />}
            {parsed.resetIn !== undefined && <Stat label={t.resetIn} value={dur(Math.max(0, parsed.resetIn))} hint={t["reset_" + parsed.resetKind]} />}
            {parsed.retrySec !== undefined && <Stat label={t.retryAfter} value={dur(parsed.retrySec)} />}
            {!isNaN(parsed.rem) && parsed.resetIn !== undefined && parsed.resetIn > 0 && <Stat label={t.safeRate} value={`${num(parsed.rem / parsed.resetIn)}/${t.u_s}`} hint={fmt(t.everyMs, { ms: parsed.rem > 0 ? num((parsed.resetIn / parsed.rem) * 1000, 0) : "∞" })} />}
          </Stats>
        ) : (
          hdr.trim() && <p className="text-sm text-text-tertiary">{t.noHeaders}</p>
        )}
      </section>
    </div>
  );
}
