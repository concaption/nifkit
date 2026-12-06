"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { toCurl } from "./_explain/curl";
import { SourceInput } from "./_explain/SourceInput";

type NV = { name: string; value: string };
type Entry = {
  startedDateTime: string;
  time: number;
  request: { method: string; url: string; httpVersion?: string; headers: NV[]; queryString?: NV[]; postData?: { mimeType?: string; text?: string; params?: NV[] }; cookies?: NV[] };
  response: { status: number; statusText?: string; headers: NV[]; content?: { size?: number; mimeType?: string; text?: string; encoding?: string }; bodySize?: number; _transferSize?: number; redirectURL?: string };
  timings?: Record<string, number>;
  serverIPAddress?: string;
  _resourceType?: string;
};

const TYPES = ["all", "xhr", "doc", "js", "css", "img", "font", "media", "other"] as const;
function typeOf(e: Entry): (typeof TYPES)[number] {
  const rt = e._resourceType;
  if (rt === "xhr" || rt === "fetch") return "xhr";
  if (rt === "document") return "doc";
  if (rt === "script") return "js";
  if (rt === "stylesheet") return "css";
  if (rt === "image") return "img";
  if (rt === "font") return "font";
  if (rt === "media") return "media";
  const m = (e.response.content?.mimeType ?? "").toLowerCase();
  if (m.includes("html")) return "doc";
  if (m.includes("javascript") || m.includes("ecmascript")) return "js";
  if (m.includes("css")) return "css";
  if (m.startsWith("image/")) return "img";
  if (m.includes("font") || /\.(woff2?|ttf|otf)(\?|$)/.test(e.request.url)) return "font";
  if (m.startsWith("video/") || m.startsWith("audio/")) return "media";
  if (m.includes("json") || m.includes("xml")) return "xhr";
  return "other";
}
const PHASES: [string, string][] = [
  ["blocked", "bg-text-muted"],
  ["dns", "bg-semantic-info"],
  ["connect", "bg-semantic-warning"],
  ["ssl", "bg-brand-primary/60"],
  ["send", "bg-text-tertiary"],
  ["wait", "bg-semantic-success"],
  ["receive", "bg-brand-primary"],
];

const SAMPLE = JSON.stringify({
  log: {
    version: "1.2",
    creator: { name: "sample", version: "1" },
    entries: [
      { startedDateTime: "2026-12-05T10:00:00.000Z", time: 182, _resourceType: "document", request: { method: "GET", url: "https://shop.example.com/", httpVersion: "HTTP/2", headers: [{ name: "accept", value: "text/html" }], queryString: [] }, response: { status: 200, statusText: "OK", headers: [{ name: "content-type", value: "text/html" }], content: { size: 18432, mimeType: "text/html", text: "<!doctype html><title>Shop</title>" }, _transferSize: 6120 }, timings: { blocked: 2, dns: 18, connect: 35, ssl: 22, send: 1, wait: 92, receive: 12 } },
      { startedDateTime: "2026-12-05T10:00:00.190Z", time: 64, _resourceType: "script", request: { method: "GET", url: "https://shop.example.com/app.js", headers: [], queryString: [] }, response: { status: 200, headers: [{ name: "content-type", value: "application/javascript" }], content: { size: 120400, mimeType: "application/javascript" }, _transferSize: 38211 }, timings: { blocked: 1, dns: -1, connect: -1, ssl: -1, send: 0, wait: 40, receive: 23 } },
      { startedDateTime: "2026-12-05T10:00:00.260Z", time: 141, _resourceType: "fetch", request: { method: "POST", url: "https://api.example.com/v1/cart?currency=usd", headers: [{ name: "content-type", value: "application/json" }, { name: "authorization", value: "Bearer eyJhbGciOi..." }], queryString: [{ name: "currency", value: "usd" }], postData: { mimeType: "application/json", text: '{"sku":"A1","qty":2}' } }, response: { status: 201, statusText: "Created", headers: [{ name: "content-type", value: "application/json" }], content: { size: 88, mimeType: "application/json", text: '{"cartId":"c_91","items":2,"total":49.98}' }, _transferSize: 402 }, timings: { blocked: 3, dns: 12, connect: 30, ssl: 20, send: 1, wait: 70, receive: 5 } },
      { startedDateTime: "2026-12-05T10:00:00.300Z", time: 33, _resourceType: "image", request: { method: "GET", url: "https://cdn.example.com/img/lamp.webp", headers: [], queryString: [] }, response: { status: 304, statusText: "Not Modified", headers: [], content: { size: 0, mimeType: "image/webp" }, _transferSize: 180 }, timings: { blocked: 1, send: 0, wait: 30, receive: 2 } },
      { startedDateTime: "2026-12-05T10:00:00.420Z", time: 210, _resourceType: "fetch", request: { method: "GET", url: "https://api.example.com/v1/recommendations", headers: [], queryString: [] }, response: { status: 500, statusText: "Internal Server Error", headers: [{ name: "content-type", value: "application/json" }], content: { size: 41, mimeType: "application/json", text: '{"error":"upstream timeout"}' }, _transferSize: 320 }, timings: { blocked: 2, send: 0, wait: 200, receive: 8 } },
    ],
  },
});

export default function HarFileViewer({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [type, setType] = useState<(typeof TYPES)[number]>("all");
  const [status, setStatus] = useState("all");
  const [sel, setSel] = useState<number | null>(null);
  const [tab, setTab] = useState("headers");
  const dt = useDeferredValue(text);
  const har = useMemo(() => {
    if (!dt.trim()) return null;
    try {
      const j = JSON.parse(dt);
      const entries: Entry[] = j?.log?.entries;
      if (!Array.isArray(entries)) return { err: t.notHar };
      const sorted = [...entries].sort((a, b) => Date.parse(a.startedDateTime) - Date.parse(b.startedDateTime));
      const t0 = sorted.length ? Date.parse(sorted[0].startedDateTime) : 0;
      const end = Math.max(1, ...sorted.map((e) => Date.parse(e.startedDateTime) - t0 + Math.max(0, e.time)));
      return { entries: sorted, t0, end, creator: j.log.creator ? `${j.log.creator.name} ${j.log.creator.version ?? ""}` : "" };
    } catch (e) {
      return { err: fmt(t.badJson, { msg: e instanceof Error ? e.message : String(e) }) };
    }
  }, [dt, t]);
  const list = useMemo(() => {
    if (!har || "err" in har) return [];
    const needle = q.toLowerCase();
    return har.entries!.map((e, i) => ({ e, i })).filter(({ e }) => (type === "all" || typeOf(e) === type) && (status === "all" || (status === "err" ? e.response.status >= 400 || e.response.status === 0 : String(e.response.status)[0] === status)) && (!needle || e.request.url.toLowerCase().includes(needle) || e.request.method.toLowerCase() === needle));
  }, [har, q, type, status]);
  const ok = har && !("err" in har);
  const total = ok ? har.entries!.length : 0;
  const bytes = ok ? har.entries!.reduce((s, e) => s + Math.max(0, e.response._transferSize ?? e.response.bodySize ?? 0), 0) : 0;
  const errors = ok ? har.entries!.filter((e) => e.response.status >= 400 || e.response.status === 0).length : 0;
  const cur = ok && sel !== null ? har.entries![sel] : null;
  const body = (e: Entry) => {
    const ct = e.response.content;
    if (!ct?.text) return "";
    let s = ct.text;
    if (ct.encoding === "base64") {
      try {
        const bin = atob(s);
        s = /^(text|application\/(json|xml|javascript))/.test(ct.mimeType ?? "") ? new TextDecoder().decode(Uint8Array.from(bin, (x) => x.charCodeAt(0))) : fmt(t.binary, { n: bin.length });
      } catch {
        /* keep */
      }
    }
    if ((ct.mimeType ?? "").includes("json")) {
      try {
        s = JSON.stringify(JSON.parse(s), null, 2);
      } catch {
        /* keep */
      }
    }
    return s;
  };
  const kv = (rows: NV[] | undefined) =>
    rows?.length ? (
      <table className="w-full text-[13px]">
        <tbody>
          {rows.map((h, i) => (
            <tr key={i} className="border-t border-border align-top">
              <th scope="row" className="w-48 py-1 pe-3 text-start font-mono font-medium text-text-secondary" dir="ltr">{h.name}</th>
              <td className="break-all py-1 font-mono" dir="ltr">{h.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      <p className="text-sm text-text-tertiary">{t.none}</p>
    );
  return (
    <div className="space-y-4">
      <SourceInput
        id="har-paste"
        text={text}
        setText={(v) => {
          setSel(null);
          setText(v);
        }}
        name={name}
        setName={setName}
        accept=".har,.json,application/json"
        c={c}
        hint={t.dropHint}
        pasteLabel={t.paste}
        placeholder='{"log":{"entries":[...]}}'
        loaded={!!ok}
        sample={() => [new File([SAMPLE], "sample.har", { type: "application/json" })]}
      />
      {har && "err" in har && <ErrorText msg={har.err} />}
      {ok && (
        <>
          {name && <p className="text-xs text-text-tertiary" dir="auto">{name}{har.creator ? ` · ${har.creator}` : ""}</p>}
          <Stats>
            <Stat label={t.requests} value={total} />
            <Stat label={t.transferred} value={formatBytes(bytes)} />
            <Stat label={t.duration} value={`${Math.round(har.end!)} ms`} />
            <Stat label={t.errors} value={<span className={errors ? "text-semantic-error" : undefined}>{errors}</span>} />
          </Stats>
          <div className="panel flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <SearchInput value={q} onChange={setQ} placeholder={t.filterUrl} />
            </div>
            <Select label={t.type} value={type} onChange={(v) => setType(v as typeof type)} options={TYPES.map((x) => ({ value: x, label: t["t_" + x] }))} />
            <Select label={t.status} value={status} onChange={setStatus} options={[{ value: "all", label: t.t_all }, { value: "2", label: "2xx" }, { value: "3", label: "3xx" }, { value: "4", label: "4xx" }, { value: "5", label: "5xx" }, { value: "err", label: t.failed }]} />
          </div>
          <div className="max-h-[60vh] overflow-auto rounded-2xl border border-border bg-surface-card shadow-card">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="sticky top-0 z-10 bg-surface-section text-xs text-text-secondary">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t.method}</th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t.url}</th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t.status}</th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t.type}</th>
                  <th scope="col" className="px-3 py-2 text-end font-medium">{t.size}</th>
                  <th scope="col" className="px-3 py-2 text-end font-medium">{t.time}</th>
                  <th scope="col" className="w-48 px-3 py-2 text-start font-medium">{t.waterfall}</th>
                </tr>
              </thead>
              <tbody>
                {list.slice(0, 2000).map(({ e, i }) => {
                  const start = Date.parse(e.startedDateTime) - har.t0!;
                  const u = (() => {
                    try {
                      const x = new URL(e.request.url);
                      return { host: x.host, path: x.pathname + x.search };
                    } catch {
                      return { host: "", path: e.request.url };
                    }
                  })();
                  const st = e.response.status;
                  return (
                    <tr key={i} onClick={() => setSel(i)} className={cn("cursor-pointer border-t border-border hover:bg-surface-section", sel === i && "bg-brand-primary-light/40")}>
                      <td className="px-3 py-1.5 font-mono text-xs">
                        <button type="button" className="focus-visible:shadow-focus focus-visible:outline-none" onClick={() => setSel(i)}>{e.request.method}</button>
                      </td>
                      <td className="max-w-[22rem] px-3 py-1.5" dir="ltr">
                        <span className="block truncate font-mono text-xs text-text-primary" title={e.request.url}>{u.path}</span>
                        <span className="block truncate text-[11px] text-text-tertiary">{u.host}</span>
                      </td>
                      <td className={cn("px-3 py-1.5 font-mono text-xs", st >= 400 || st === 0 ? "text-semantic-error" : st >= 300 ? "text-semantic-warning" : "text-semantic-success")}>{st || t.failed}</td>
                      <td className="px-3 py-1.5 text-xs text-text-secondary">{t["t_" + typeOf(e)]}</td>
                      <td className="px-3 py-1.5 text-end text-xs tabular-nums" dir="ltr">{formatBytes(Math.max(0, e.response._transferSize ?? e.response.bodySize ?? e.response.content?.size ?? 0))}</td>
                      <td className="px-3 py-1.5 text-end text-xs tabular-nums" dir="ltr">{Math.round(e.time)} ms</td>
                      <td className="px-3 py-1.5" dir="ltr">
                        <div className="relative h-2.5 w-full rounded-sm bg-surface-section">
                          <div className="absolute top-0 flex h-full overflow-hidden rounded-sm" style={{ left: `${(start / har.end!) * 100}%`, width: `${Math.max(0.6, (Math.max(0, e.time) / har.end!) * 100)}%` }}>
                            {e.timings
                              ? PHASES.map(([p, cls]) => {
                                  const v = e.timings![p];
                                  return v > 0 ? <span key={p} className={cls} style={{ width: `${(v / Math.max(1, e.time)) * 100}%` }} /> : null;
                                })
                              : <span className="w-full bg-brand-primary" />}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-text-tertiary">{fmt(t.showing, { n: list.length, total })}</p>
          {cur && (
            <div className="panel space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="brand">{cur.request.method}</Badge>
                <code className="min-w-0 flex-1 break-all font-mono text-xs" dir="ltr">{cur.request.url}</code>
                <Badge variant={cur.response.status >= 400 ? "error" : cur.response.status >= 300 ? "warning" : "success"}>{`${cur.response.status} ${cur.response.statusText ?? ""}`}</Badge>
                <CopyButton text={toCurl({ method: cur.request.method, url: cur.request.url, headers: cur.request.headers.map((h) => [h.name, h.value]), body: cur.request.postData?.text })} c={{ ...c, copy: t.copyCurl }} />
                <Button size="sm" variant="ghost" onClick={() => setSel(null)}>{t.close}</Button>
              </div>
              <Tabs
                activeTab={tab}
                onChange={setTab}
                tabs={[
                  { id: "headers", label: t.tabHeaders },
                  { id: "payload", label: t.tabPayload },
                  { id: "response", label: t.tabResponse },
                  { id: "timing", label: t.tabTiming },
                ]}
              />
              {tab === "headers" && (
                <div className="space-y-3">
                  <p className="text-xs font-medium text-text-secondary">{t.reqHeaders}</p>
                  {kv(cur.request.headers)}
                  <p className="text-xs font-medium text-text-secondary">{t.resHeaders}</p>
                  {kv(cur.response.headers)}
                  {cur.serverIPAddress && <p className="text-xs text-text-tertiary" dir="ltr">IP {cur.serverIPAddress}</p>}
                </div>
              )}
              {tab === "payload" && (
                <div className="space-y-3">
                  <p className="text-xs font-medium text-text-secondary">{t.query}</p>
                  {kv(cur.request.queryString)}
                  <p className="text-xs font-medium text-text-secondary">{t.reqBody}</p>
                  {cur.request.postData?.params?.length ? kv(cur.request.postData.params) : cur.request.postData?.text ? <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-surface-section p-3 font-mono text-[13px]" dir="ltr">{cur.request.postData.text}</pre> : <p className="text-sm text-text-tertiary">{t.none}</p>}
                </div>
              )}
              {tab === "response" && (
                <div className="space-y-2">
                  <p className="text-xs text-text-tertiary" dir="ltr">{cur.response.content?.mimeType} · {formatBytes(Math.max(0, cur.response.content?.size ?? 0))}</p>
                  {body(cur) ? <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-surface-section p-3 font-mono text-[13px]" dir="ltr">{body(cur)}</pre> : <p className="text-sm text-text-tertiary">{t.noBody}</p>}
                </div>
              )}
              {tab === "timing" && (
                <table className="w-full max-w-md text-sm">
                  <tbody>
                    {PHASES.map(([p, cls]) => {
                      const v = cur.timings?.[p];
                      return (
                        <tr key={p} className="border-t border-border">
                          <th scope="row" className="py-1.5 pe-3 text-start font-medium text-text-secondary">
                            <span className={cn("me-2 inline-block h-2.5 w-2.5 rounded-sm align-middle", cls)} />
                            {t["p_" + p]}
                          </th>
                          <td className="py-1.5 text-end tabular-nums" dir="ltr">{v === undefined || v < 0 ? "-" : `${v.toFixed(1)} ms`}</td>
                        </tr>
                      );
                    })}
                    <tr className="border-t border-border font-semibold">
                      <th scope="row" className="py-1.5 pe-3 text-start">{t.total}</th>
                      <td className="py-1.5 text-end tabular-nums" dir="ltr">{cur.time.toFixed(1)} ms</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
