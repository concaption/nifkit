"use client";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, Controls, fmt, formatBytes, Panel, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { fmtTs, parseLine } from "./_debug/logs";
import { ACCESS_LOG } from "./_debug/samples";

type Req = { ip: string; ts?: number; method: string; path: string; status: number; bytes: number; ref: string; ua: string; rt?: number };

const BOT = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|curl|wget|python-requests|go-http-client|okhttp|java\/|httpclient|axios|node-fetch|scrapy|headless|phantom|semrush|ahrefs|mj12|dotbot|petalbot|yandex|baidu/i;
const SCAN = /wp-login|wp-admin|xmlrpc\.php|\.env\b|\.git\/|phpmyadmin|\/admin(?:\/|$)|\.aws|config\.(?:php|json|yml)|\/cgi-bin|\/shell|\.\.\/|etc\/passwd|\/vendor\/phpunit|\/actuator|\/boaform|\/HNAP1/i;

function uaShort(ua: string) {
  if (!ua || ua === "-") return "-";
  const b = /(Googlebot|bingbot|YandexBot|Baiduspider|DuckDuckBot|AhrefsBot|SemrushBot|python-requests|curl|Wget|okhttp|Go-http-client|axios|PostmanRuntime)\/?[\d.]*/i.exec(ua);
  if (b) return b[0];
  const br = /(Edg|OPR|Chrome|Firefox|Version)\/(\d+)/.exec(ua);
  const os = /Windows|Mac OS X|iPhone|iPad|Android|Linux/.exec(ua)?.[0];
  const name = br ? (br[1] === "Version" ? "Safari" : br[1] === "Edg" ? "Edge" : br[1] === "OPR" ? "Opera" : br[1]) : ua.split(/[ /]/)[0];
  return `${name}${br ? ` ${br[2]}` : ""}${os ? ` (${os === "Mac OS X" ? "macOS" : os})` : ""}`;
}

function top<T>(xs: T[], key: (x: T) => string, n: number) {
  const m = new Map<string, number>();
  for (const x of xs) {
    const k = key(x);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

function pct(sorted: number[], p: number) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

function TopTable({ title, rows, total, mono = true, render }: { title: string; rows: [string, number][]; total: number; mono?: boolean; render?: (k: string) => ReactNode }) {
  return (
    <Panel className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      <ul className="space-y-1">
        {rows.map(([k, v]) => (
          <li key={k} className="relative overflow-hidden rounded-md px-2 py-1 text-[12px]">
            <div className="absolute inset-y-0 start-0 bg-brand-primary-light" style={{ width: `${(v / (rows[0]?.[1] || 1)) * 100}%` }} />
            <div className="relative flex items-center justify-between gap-2">
              <span dir="ltr" className={cn("min-w-0 truncate text-text-primary", mono && "font-mono")} title={k}>
                {render ? render(k) : k}
              </span>
              <span className="shrink-0 tabular-nums text-text-secondary">
                {v.toLocaleString()} <span className="text-text-tertiary">({((v / total) * 100).toFixed(1)}%)</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export default function AccessLogAnalyzer({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [n, setN] = useState("10");
  const [stripQuery, setStripQuery] = useState(true);
  const [hideBots, setHideBots] = useState(false);
  const [hideStatic, setHideStatic] = useState(false);
  const text = useDeferredValue(log.text);

  const parsed = useMemo(() => {
    const reqs: Req[] = [];
    let bad = 0;
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const e = parseLine(line, "access") ?? parseLine(line, "json");
      if (!e) {
        bad++;
        continue;
      }
      const f = e.fields;
      if (e.format === "json") {
        const req = f.request ?? "";
        const rm = /^(\S+) (\S+)/.exec(req);
        const status = Number(f.status ?? f.status_code ?? f.response_code ?? NaN);
        if (Number.isNaN(status)) {
          bad++;
          continue;
        }
        reqs.push({ ip: f.remote_addr ?? f.client_ip ?? f.ip ?? "-", ts: e.ts, method: f.method ?? f.request_method ?? rm?.[1] ?? "-", path: f.uri ?? f.path ?? f.request_uri ?? rm?.[2] ?? "-", status, bytes: Number(f.body_bytes_sent ?? f.bytes ?? 0) || 0, ref: f.http_referer ?? f.referer ?? "-", ua: f.http_user_agent ?? f.user_agent ?? "-", rt: f.request_time ? Number(f.request_time) : f.duration ? Number(f.duration) : undefined });
        continue;
      }
      reqs.push({ ip: f.ip, ts: e.ts, method: f.method, path: f.path, status: Number(f.status), bytes: Number(f.bytes) || 0, ref: f.referer || "-", ua: f.user_agent || "-", rt: f.request_time ? Number(f.request_time) : undefined });
    }
    return { reqs, bad };
  }, [text]);

  const reqs = useMemo(
    () => parsed.reqs.filter((r) => (!hideBots || !BOT.test(r.ua)) && (!hideStatic || !/\.(?:js|css|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|map)(?:\?|$)/i.test(r.path))),
    [parsed, hideBots, hideStatic],
  );
  const N = Number(n);
  const pathKey = (r: Req) => (stripQuery ? r.path.split("?")[0] : r.path);
  const total = reqs.length || 1;
  const stats = useMemo(() => {
    const times = reqs.map((r) => r.ts).filter((x): x is number => x !== undefined);
    let min = Infinity;
    let max = -Infinity;
    for (const x of times) {
      if (x < min) min = x;
      if (x > max) max = x;
    }
    const rts = reqs.map((r) => r.rt).filter((x): x is number => x !== undefined && !Number.isNaN(x)).sort((a, b) => a - b);
    const classes = [1, 2, 3, 4, 5].map((k) => reqs.filter((r) => Math.floor(r.status / 100) === k).length);
    return { min, max, rts, classes, bytes: reqs.reduce((s, r) => s + r.bytes, 0), errors: classes[3] + classes[4], ips: new Set(reqs.map((r) => r.ip)).size };
  }, [reqs]);
  const slow = useMemo(() => [...reqs].filter((r) => r.rt !== undefined).sort((a, b) => b.rt! - a.rt!).slice(0, N), [reqs, N]);
  const scans = useMemo(() => reqs.filter((r) => SCAN.test(r.path)), [reqs]);
  const span = stats.max > stats.min ? (stats.max - stats.min) / 1000 : 0;

  // requests per time bucket, stacked by status class
  const timeline = useMemo(() => {
    if (!(stats.max > stats.min)) return null;
    const B = 48;
    const step = (stats.max - stats.min) / B;
    const b = Array.from({ length: B }, () => [0, 0, 0, 0, 0]);
    for (const r of reqs) if (r.ts !== undefined) b[Math.min(B - 1, Math.floor((r.ts - stats.min) / step))][Math.max(0, Math.min(4, Math.floor(r.status / 100) - 1))]++;
    return { b, step, peak: Math.max(...b.map((x) => x.reduce((s, v) => s + v, 0))) };
  }, [reqs, stats]);
  const CLS = ["fill-text-tertiary", "fill-semantic-success", "fill-semantic-info", "fill-semantic-warning", "fill-semantic-error"];

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".log,.txt,.gz,.json,.jsonl,text/plain" placeholder={t.placeholder} sample={ACCESS_LOG} sampleLabel={t.sample} hint={t.dropHint} />
      <Controls>
        <Select label={t.topN} value={n} onChange={setN} containerClassName="w-32" options={["5", "10", "20", "50"].map((x) => ({ value: x, label: x }))} />
        <Check label={t.stripQuery} v={stripQuery} set={setStripQuery} />
        <Check label={t.hideBots} v={hideBots} set={setHideBots} />
        <Check label={t.hideStatic} v={hideStatic} set={setHideStatic} />
      </Controls>
      {text.trim() && !parsed.reqs.length && <p className="text-sm text-semantic-warning">{t.none}</p>}
      {reqs.length > 0 && (
        <>
          <Stats>
            <Stat label={t.requests} value={reqs.length.toLocaleString()} />
            <Stat label={t.uniqueIps} value={stats.ips.toLocaleString()} />
            <Stat label={t.errorRate} value={`${((stats.errors / total) * 100).toFixed(1)}%`} />
            <Stat label={t.transferred} value={formatBytes(stats.bytes)} />
            {span > 0 && <Stat label={t.rate} value={(reqs.length / span).toFixed(2)} hint={t.perSec} />}
            {stats.rts.length > 0 && <Stat label={t.p95} value={`${(pct(stats.rts, 95) * 1000).toFixed(0)} ms`} hint={fmt(t.p50p99, { p50: (pct(stats.rts, 50) * 1000).toFixed(0), p99: (pct(stats.rts, 99) * 1000).toFixed(0) })} />}
          </Stats>
          {parsed.bad > 0 && <p className="text-xs text-text-tertiary">{fmt(t.skipped, { n: parsed.bad })}</p>}
          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.statusClasses}</h3>
            <div className="flex h-3 overflow-hidden rounded-full bg-surface-section">
              {stats.classes.map((v, i) => (v ? <div key={i} className={CLS[i].replace("fill-", "bg-")} style={{ width: `${(v / total) * 100}%` }} title={`${i + 1}xx: ${v}`} /> : null))}
            </div>
            <div className="flex flex-wrap gap-3 text-[12px] text-text-secondary">
              {stats.classes.map((v, i) =>
                v ? (
                  <span key={i} className="flex items-center gap-1">
                    <span className={cn("inline-block size-2.5 rounded-sm", CLS[i].replace("fill-", "bg-"))} />
                    {i + 1}xx {v.toLocaleString()}
                  </span>
                ) : null,
              )}
            </div>
            {timeline && (
              <>
                <svg viewBox={`0 0 ${timeline.b.length * 10} 60`} preserveAspectRatio="none" className="h-16 w-full" role="img" aria-label={t.overTime}>
                  {timeline.b.map((col, i) => {
                    let y = 60;
                    return (
                      <g key={i}>
                        <title>{`${fmtTs(stats.min + i * timeline.step)}: ${col.reduce((s, v) => s + v, 0)}`}</title>
                        {col.map((v, k) => {
                          if (!v) return null;
                          const h = (v / timeline.peak) * 58;
                          y -= h;
                          return <rect key={k} x={i * 10 + 1} y={y} width={8} height={h} className={CLS[k]} />;
                        })}
                      </g>
                    );
                  })}
                </svg>
                <div className="flex justify-between text-[11px] text-text-tertiary" dir="ltr">
                  <span>{fmtTs(stats.min)}</span>
                  <span>{fmtTs(stats.max)}</span>
                </div>
              </>
            )}
          </Panel>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <TopTable title={t.topUrls} rows={top(reqs, pathKey, N)} total={total} />
            <TopTable title={t.topStatus} rows={top(reqs, (r) => String(r.status), N)} total={total} />
            <TopTable title={t.topIps} rows={top(reqs, (r) => r.ip, N)} total={total} />
            <TopTable title={t.topUa} rows={top(reqs, (r) => uaShort(r.ua), N)} total={total} mono={false} render={(k) => (BOT.test(k) ? <>{k} <Badge>{t.bot}</Badge></> : k)} />
            <TopTable title={t.topErrors} rows={top(reqs.filter((r) => r.status >= 400), (r) => `${r.status} ${pathKey(r)}`, N)} total={total} />
            <TopTable title={t.topRefs} rows={top(reqs.filter((r) => r.ref && r.ref !== "-"), (r) => r.ref, N)} total={total} />
          </div>
          {slow.length > 0 && (
            <Panel className="overflow-x-auto p-0">
              <h3 className="px-3 pt-3 text-sm font-semibold text-text-primary">{t.slowest}</h3>
              <table className="mt-2 w-full min-w-[36rem] text-[12px]">
                <thead className="bg-surface-section text-text-secondary">
                  <tr>
                    <th className="px-3 py-1.5 text-end font-medium">{t.time}</th>
                    <th className="px-3 py-1.5 text-start font-medium">{t.request}</th>
                    <th className="px-3 py-1.5 text-start font-medium">{t.status}</th>
                    <th className="px-3 py-1.5 text-start font-medium">{t.when}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono" dir="ltr">
                  {slow.map((r, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1 text-end tabular-nums text-semantic-warning">{(r.rt! * 1000).toFixed(0)} ms</td>
                      <td className="max-w-[24rem] truncate px-3 py-1 text-text-primary">
                        {r.method} {r.path}
                      </td>
                      <td className="px-3 py-1">{r.status}</td>
                      <td className="px-3 py-1 text-text-secondary">{fmtTs(r.ts)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}
          {!stats.rts.length && <p className="text-xs text-text-tertiary">{t.noTiming}</p>}
          {scans.length > 0 && (
            <Panel className="space-y-2 border-semantic-warning/40">
              <h3 className="text-sm font-semibold text-text-primary">{fmt(t.scans, { n: scans.length })}</h3>
              <p className="text-xs text-text-secondary">{t.scansHint}</p>
              <ul dir="ltr" className="space-y-0.5 font-mono text-[12px] text-text-primary">
                {top(scans, (r) => `${r.ip}  ${r.method} ${r.path}  ${r.status}`, 15).map(([k, v]) => (
                  <li key={k}>
                    {k} {v > 1 && <span className="text-text-tertiary">x{v}</span>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
