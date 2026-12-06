"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Gauge, StopCircle, Trash } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, ProgressBar, Stat, Stats, fmt, type ToolProps } from "./kit";

const BASE = "https://speed.cloudflare.com";
type Phase = "idle" | "ping" | "down" | "up" | "done";
type Meta = { ip?: string; colo?: string; city?: string; country?: string; asn?: string };

/** Server processing time from the Server-Timing header (cfRequestDuration or the speed worker), in ms. */
function serverMs(h: Headers) {
  const st = h.get("server-timing") ?? "";
  const durs = [...st.matchAll(/dur=([\d.]+)/g)].map((m) => Number(m[1])).filter(Number.isFinite);
  return durs.length ? Math.max(...durs) : 0;
}
const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))];
};
const median = (xs: number[]) => pct(xs, 0.5);

/** One saved result. Kept in this browser only. */
type Run = { at: number; down: number | null; up: number | null; ping: number | null; loaded: number | null };
const HISTORY_KEY = "nifkit:speed-history";
function loadHistory(): Run[] {
  try {
    const v = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(v) ? v.slice(0, 10) : [];
  } catch {
    return [];
  }
}
function saveHistory(runs: Run[]) {
  try {
    if (runs.length) localStorage.setItem(HISTORY_KEY, JSON.stringify(runs.slice(0, 10)));
    else localStorage.removeItem(HISTORY_KEY);
  } catch {
    /* storage blocked */
  }
}
// Rough share of the test each phase takes, for the progress bar.
const PHASE_SPAN = { ping: [0, 0.08, 3000], down: [0.08, 0.58, 12000], up: [0.58, 1, 10000] } as const;

export default function InternetSpeedTest({ t, c }: ToolProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [live, setLive] = useState(0);
  const [ping, setPing] = useState<number | null>(null);
  const [jitter, setJitter] = useState<number | null>(null);
  const [down, setDown] = useState<number | null>(null);
  const [up, setUp] = useState<number | null>(null);
  const [used, setUsed] = useState(0);
  const [meta, setMeta] = useState<Meta>({});
  const [err, setErr] = useState("");
  const [loaded, setLoaded] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [history, setHistory] = useState<Run[]>([]);
  const stop = useRef<AbortController | null>(null);
  const phaseAt = useRef(0);
  useEffect(() => setHistory(loadHistory()), []);

  const run = async () => {
    const ac = new AbortController();
    stop.current = ac;
    setErr("");
    setPing(null);
    setJitter(null);
    setDown(null);
    setUp(null);
    setUsed(0);
    setLive(0);
    setLoaded(null);
    setProgress(0);
    let bytes = 0;
    let doneDown: number | null = null;
    let doneUp: number | null = null;
    let donePing: number | null = null;
    // Progress: each phase fills its share of the bar by elapsed time (phases end early on fast lines).
    let cur: keyof typeof PHASE_SPAN = "ping";
    const enter = (ph: keyof typeof PHASE_SPAN) => {
      cur = ph;
      phaseAt.current = performance.now();
      setPhase(ph);
    };
    const tick = setInterval(() => {
      const [a, b, ms] = PHASE_SPAN[cur];
      setProgress(a + (b - a) * Math.min(0.97, (performance.now() - phaseAt.current) / ms));
    }, 150);
    // Latency under load (bufferbloat): small pings while the download and upload run.
    const loadedPings: number[] = [];
    let pinging = false;
    const pingWhileBusy = async () => {
      pinging = true;
      while (pinging && !ac.signal.aborted) {
        const t0 = performance.now();
        try {
          const r = await fetch(`${BASE}/__down?bytes=0&r=${Math.random()}`, { signal: ac.signal, cache: "no-store", credentials: "omit" });
          await r.arrayBuffer();
          loadedPings.push(Math.max(0.1, performance.now() - t0 - serverMs(r.headers)));
          setLoaded(median(loadedPings));
        } catch {
          return;
        }
        await new Promise((res) => setTimeout(res, 400));
      }
    };
    const deadline = (ms: number) => performance.now() + ms;
    try {
      // 1. Latency: 20 empty requests.
      enter("ping");
      const pings: number[] = [];
      for (let i = 0; i < 20 && !ac.signal.aborted; i++) {
        const t0 = performance.now();
        const r = await fetch(`${BASE}/__down?bytes=0&r=${Math.random()}`, { signal: ac.signal, cache: "no-store", credentials: "omit" });
        await r.arrayBuffer();
        const ms = Math.max(0.1, performance.now() - t0 - serverMs(r.headers));
        if (i === 0) {
          const m: Meta = { ip: r.headers.get("cf-meta-ip") ?? undefined, colo: r.headers.get("cf-meta-colo") ?? undefined, city: r.headers.get("cf-meta-city") ?? undefined, country: r.headers.get("cf-meta-country") ?? undefined, asn: r.headers.get("cf-meta-asn") ?? undefined };
          setMeta(m);
          // Cloudflare stopped exposing cf-meta-colo/country (2026); /cdn-cgi/trace still names the data centre and country.
          if (!m.colo)
            void fetch(`${BASE}/cdn-cgi/trace`, { signal: ac.signal, cache: "no-store", credentials: "omit" })
              .then((tr) => tr.text())
              .then((txt) => {
                const kv = Object.fromEntries(txt.split("\n").map((l) => l.split("=") as [string, string]));
                setMeta((old) => ({ ...old, ip: old.ip ?? kv.ip, colo: kv.colo || undefined, country: old.country ?? (kv.loc || undefined) }));
              })
              .catch(() => {});
          continue; // the first request also opens the connection
        }
        pings.push(ms);
        donePing = median(pings);
        setPing(donePing);
        if (pings.length > 1) setJitter(pings.slice(1).reduce((a, x, k) => a + Math.abs(x - pings[k]), 0) / (pings.length - 1));
      }

      // 2. Download: growing sizes until about 12 seconds have passed.
      enter("down");
      void pingWhileBusy();
      const dl: number[] = [];
      const endDown = deadline(12000);
      for (const [size, n] of [[1e5, 2], [1e6, 3], [1e7, 3], [2.5e7, 4]] as const) {
        for (let k = 0; k < n && performance.now() < endDown && !ac.signal.aborted; k++) {
          const t0 = performance.now();
          const r = await fetch(`${BASE}/__down?bytes=${size}&r=${Math.random()}`, { signal: ac.signal, cache: "no-store", credentials: "omit" });
          const reader = r.body!.getReader();
          let got = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            got += value.byteLength;
            const sec = (performance.now() - t0) / 1000;
            if (sec > 0.05) setLive((got * 8) / sec / 1e6);
          }
          bytes += got;
          setUsed(bytes);
          const sec = Math.max(0.001, (performance.now() - t0 - serverMs(r.headers)) / 1000);
          if (size >= 1e6 || dl.length === 0) dl.push((got * 8) / sec / 1e6);
          doneDown = pct(dl, 0.9);
          setDown(doneDown);
        }
      }

      // 3. Upload: the same idea with random bytes (never anything of yours).
      enter("up");
      setLive(0);
      const ul: number[] = [];
      const endUp = deadline(10000);
      for (const [size, n] of [[1e5, 2], [1e6, 3], [1e7, 3], [2.5e7, 2]] as const) {
        const body = new Uint8Array(size);
        crypto.getRandomValues(body.subarray(0, Math.min(size, 65536)));
        for (let k = 0; k < n && performance.now() < endUp && !ac.signal.aborted; k++) {
          const t0 = performance.now();
          const r = await fetch(`${BASE}/__up?r=${Math.random()}`, { method: "POST", body, signal: ac.signal, cache: "no-store", credentials: "omit" });
          await r.arrayBuffer();
          const sec = Math.max(0.001, (performance.now() - t0 - serverMs(r.headers)) / 1000);
          bytes += size;
          setUsed(bytes);
          const mbps = (size * 8) / sec / 1e6;
          if (size >= 1e6 || ul.length === 0) ul.push(mbps);
          setLive(mbps);
          doneUp = pct(ul, 0.9);
          setUp(doneUp);
        }
      }
      setPhase("done");
    } catch (e) {
      if (ac.signal.aborted) setPhase("done");
      else {
        setErr(fmt(t.netErr, { e: e instanceof Error ? e.message : String(e) }));
        setPhase("idle");
      }
    } finally {
      pinging = false;
      clearInterval(tick);
      setProgress(1);
      setLive(0);
      stop.current = null;
      if (doneDown != null) {
        const runRec: Run = { at: Date.now(), down: doneDown, up: doneUp, ping: donePing, loaded: loadedPings.length ? median(loadedPings) : null };
        setHistory((h) => {
          const next = [runRec, ...h].slice(0, 10);
          saveHistory(next);
          return next;
        });
      }
    }
  };

  const busy = phase === "ping" || phase === "down" || phase === "up";
  const mbps = (v: number | null) => (v == null ? "-" : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  const summary = [`${t.download}: ${mbps(down)} Mbps`, `${t.upload}: ${mbps(up)} Mbps`, `${t.ping}: ${ping == null ? "-" : ping.toFixed(0)} ms`, `${t.loaded ?? "Ping under load"}: ${loaded == null ? "-" : loaded.toFixed(0)} ms`, `${t.jitter}: ${jitter == null ? "-" : jitter.toFixed(1)} ms`].join("\n");
  const dateFmt = (n: number) => new Date(n).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
  const grade = down == null || phase !== "done" ? null : down >= 100 ? "g4" : down >= 25 ? "g3" : down >= 5 ? "g2" : "g1";

  return (
    <div className="space-y-4">
      <div className="panel flex flex-col items-center gap-4 py-8 text-center">
        <div aria-live="polite" className="flex flex-col items-center">
          <span className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{busy ? t[phase] : phase === "done" ? t.finished : t.ready}</span>
          <span className={cn("mt-1 text-6xl font-semibold tabular-nums text-text-primary", phase === "idle" && "opacity-60")} dir="ltr">
            {busy && phase !== "ping" ? mbps(live) : phase === "ping" ? (ping == null ? "-" : ping.toFixed(0)) : mbps(down)}
          </span>
          <span className="text-sm text-text-secondary">{phase === "ping" ? "ms" : "Mbps"}</span>
        </div>
        {busy && <ProgressBar value={progress} ariaLabel={t[phase]} size="sm" className="w-full max-w-xs" />}
        {busy ? (
          <Button variant="secondary" className="gap-1.5" onClick={() => stop.current?.abort()}>
            <StopCircle size={16} aria-hidden="true" />
            {t.stop}
          </Button>
        ) : (
          <Button variant="primary" size="lg" className="gap-2" onClick={run}>
            <Gauge size={18} aria-hidden="true" />
            {phase === "done" ? t.again : t.start}
          </Button>
        )}
      </div>
      <ErrorText msg={err} />
      <Stats className="lg:grid-cols-5">
        <Stat label={t.download} value={`${mbps(down)} Mbps`} hint={t.downHint} />
        <Stat label={t.upload} value={`${mbps(up)} Mbps`} hint={t.upHint} />
        <Stat label={t.ping} value={ping == null ? "-" : `${ping.toFixed(0)} ms`} hint={t.pingHint} />
        <Stat label={t.loaded ?? "Ping under load"} value={loaded == null ? "-" : `${loaded.toFixed(0)} ms`} hint={t.loadedHint} />
        <Stat label={t.jitter} value={jitter == null ? "-" : `${jitter.toFixed(1)} ms`} hint={t.jitterHint} />
      </Stats>
      {grade && (
        <div className="panel flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-primary">{t[grade]}</p>
          <CopyButton text={summary} c={c} />
        </div>
      )}
      {meta.ip && (
        <div className="panel grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <span className="text-text-secondary">{t.yourIp}: </span>
            <span className="font-mono text-text-primary [overflow-wrap:anywhere]" dir="ltr">
              {meta.ip}
            </span>
          </div>
          {(meta.colo || meta.city || meta.country) && (
            <div>
              <span className="text-text-secondary">{t.server}: </span>
              <span className="text-text-primary" dir="ltr">
                {[meta.colo, meta.city, meta.country].filter(Boolean).join(", ")}
              </span>
            </div>
          )}
          {meta.asn && (
            <div>
              <span className="text-text-secondary">{t.network}: </span>
              <span className="text-text-primary" dir="ltr">
                AS{meta.asn}
              </span>
            </div>
          )}
          <div>
            <span className="text-text-secondary">{t.data}: </span>
            <span className="text-text-primary tabular-nums" dir="ltr">
              {(used / 1e6).toFixed(0)} MB
            </span>
          </div>
        </div>
      )}
      {history.length > 0 && (
        <div className="panel space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-text-primary">{t.history ?? "Your recent tests"}</h2>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                setHistory([]);
                saveHistory([]);
              }}
            >
              <Trash size={14} aria-hidden="true" />
              {t.clearHistory ?? "Clear"}
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-start text-xs text-text-secondary">
                  <th className="py-1 pe-3 text-start font-medium">{t.when ?? "When"}</th>
                  <th className="py-1 pe-3 text-end font-medium">{t.download}</th>
                  <th className="py-1 pe-3 text-end font-medium">{t.upload}</th>
                  <th className="py-1 pe-3 text-end font-medium">{t.ping}</th>
                  <th className="py-1 text-end font-medium">{t.loaded ?? "Ping under load"}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((r) => (
                  <tr key={r.at} className="border-t border-border text-text-primary">
                    <td className="py-1.5 pe-3 whitespace-nowrap text-text-secondary">{dateFmt(r.at)}</td>
                    <td className="py-1.5 pe-3 text-end whitespace-nowrap" dir="ltr">{mbps(r.down)} Mbps</td>
                    <td className="py-1.5 pe-3 text-end whitespace-nowrap" dir="ltr">{mbps(r.up)} Mbps</td>
                    <td className="py-1.5 pe-3 text-end whitespace-nowrap" dir="ltr">{r.ping == null ? "-" : `${r.ping.toFixed(0)} ms`}</td>
                    <td className="py-1.5 text-end whitespace-nowrap" dir="ltr">{r.loaded == null ? "-" : `${r.loaded.toFixed(0)} ms`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-text-tertiary">{t.historyNote ?? "Saved in this browser only."}</p>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.service}</p>
    </div>
  );
}
