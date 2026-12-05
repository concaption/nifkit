"use client";
// Connects only to the URL the user types, only when they press Connect. Nothing else is contacted.
import { useEffect, useRef, useState } from "react";
import { Plug, PlugOff } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Check, ErrorText, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LiveLog, byteLen, duration, entry, pushLog, useTicker, type LogEntry } from "./_network/log";
import { SseParser, parseHeaderLines } from "./_network/sse";

type Mode = "eventsource" | "fetch";
type State = "idle" | "connecting" | "open" | "reconnecting" | "closed";

function normalizeHttpUrl(s: string): string | null {
  let u = s.trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  try {
    const p = new URL(u);
    return p.protocol === "http:" || p.protocol === "https:" ? p.toString() : null;
  } catch {
    return null;
  }
}

export default function SseTester({ t, c }: ToolProps) {
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<Mode>("eventsource");
  const [events, setEvents] = useState("");
  const [withCreds, setWithCreds] = useState(false);
  const [method, setMethod] = useState<"GET" | "POST">("GET");
  const [headers, setHeaders] = useState("Accept: text/event-stream");
  const [body, setBody] = useState("");
  const [reconnect, setReconnect] = useState(true);
  const [showComments, setShowComments] = useState(true);
  const [state, setState] = useState<State>("idle");
  const [target, setTarget] = useState("");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [stats, setStats] = useState({ events: 0, bytes: 0, reconnects: 0, lastId: "" });
  const [openedAt, setOpenedAt] = useState(0);
  const es = useRef<EventSource | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const run = useRef(0);
  const add = (e: LogEntry | LogEntry[]) => setLog((l) => pushLog(l, e));
  const commentsRef = useRef(showComments);
  commentsRef.current = showComments;
  useTicker(state === "open");

  const stop = () => {
    run.current++;
    es.current?.close();
    es.current = null;
    ctl.current?.abort();
    ctl.current = null;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);

  const gotEvent = (type: string, data: string, id: string) => {
    const n = byteLen(data);
    add(entry("in", data, { label: type, size: n, meta: id ? `id ${id}` : undefined }));
    setStats((s) => ({ ...s, events: s.events + 1, bytes: s.bytes + n, lastId: id || s.lastId }));
  };

  const startEventSource = (u: string) => {
    const my = run.current;
    const src = new EventSource(u, { withCredentials: withCreds });
    es.current = src;
    const names = [...new Set(["message", ...events.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean)])];
    for (const name of names) src.addEventListener(name, (ev) => run.current === my && gotEvent(name, (ev as MessageEvent).data, (ev as MessageEvent).lastEventId));
    src.onopen = () => {
      if (run.current !== my) return;
      setState("open");
      setOpenedAt(Date.now());
      add(entry("sys", fmt(t.opened, { u })));
    };
    src.onerror = () => {
      if (run.current !== my) return;
      if (src.readyState === EventSource.CONNECTING) {
        setState("reconnecting");
        setStats((s) => ({ ...s, reconnects: s.reconnects + 1 }));
        add(entry("err", t.esReconnecting));
      } else {
        setState("closed");
        add(entry("err", t.esClosed));
        es.current = null;
      }
    };
  };

  const startFetch = async (u: string, hdrs: Record<string, string>, lastId: string, retryMs: number) => {
    const my = run.current;
    const ac = new AbortController();
    ctl.current = ac;
    let retry = retryMs;
    let id = lastId;
    const h = { ...hdrs };
    if (id) h["Last-Event-ID"] = id;
    try {
      const res = await fetch(u, { method, headers: h, body: method === "POST" && body ? body : undefined, signal: ac.signal, cache: "no-store", credentials: withCreds ? "include" : "omit", referrerPolicy: "no-referrer" });
      if (run.current !== my) return;
      const ct = res.headers.get("content-type") ?? "";
      add(entry(res.ok ? "sys" : "err", fmt(t.httpStatus, { s: res.status, st: res.statusText, ct: ct || "-" })));
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      if (!/text\/event-stream/i.test(ct)) add(entry("sys", t.notSse));
      setState("open");
      setOpenedAt(Date.now());
      const parser = new SseParser();
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (run.current !== my) return;
        if (done) break;
        for (const it of parser.push(value)) {
          if (it.kind === "event") gotEvent(it.ev.type, it.ev.data, it.ev.id);
          else if (it.kind === "retry") {
            retry = it.ms;
            add(entry("sys", fmt(t.retrySet, { ms: it.ms })));
          } else if (commentsRef.current) add(entry("sys", it.text ? fmt(t.comment, { c: it.text }) : t.keepalive));
        }
        id = parser.id || id;
      }
      add(entry("sys", t.streamEnded));
    } catch (e) {
      if (run.current !== my || (e as Error).name === "AbortError") return;
      add(entry("err", fmt(t.failed, { m: (e as Error).message || t.corsHint })));
      if ((e as Error).name === "TypeError") add(entry("sys", t.corsHint));
    }
    if (run.current !== my) return;
    ctl.current = null;
    if (reconnect) {
      setState("reconnecting");
      setStats((s) => ({ ...s, reconnects: s.reconnects + 1 }));
      add(entry("sys", fmt(t.reconnectIn, { ms: retry })));
      timer.current = setTimeout(() => run.current === my && startFetch(u, hdrs, id, retry), retry);
    } else setState("closed");
  };

  const connect = () => {
    const u = normalizeHttpUrl(url);
    if (!u) return setErr(t.badUrl);
    let hdrs: Record<string, string> = {};
    if (mode === "fetch") {
      const p = parseHeaderLines(headers);
      if (p.bad) return setErr(fmt(t.badHeader, { l: p.bad }));
      hdrs = p.headers;
    }
    if (u.startsWith("http:") && location.protocol === "https:" && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/)/i.test(u)) add(entry("sys", t.mixedWarn));
    setErr(null);
    stop();
    setTarget(u);
    setState("connecting");
    setStats({ events: 0, bytes: 0, reconnects: 0, lastId: "" });
    add(entry("sys", fmt(t.connecting, { u })));
    if (mode === "eventsource") startEventSource(u);
    else startFetch(u, hdrs, "", 3000);
  };

  const disconnect = () => {
    stop();
    setState("closed");
    add(entry("sys", t.disconnected));
  };

  const live = state === "open" || state === "connecting" || state === "reconnecting";
  const badge = state === "open" ? "success" : state === "connecting" || state === "reconnecting" ? "warning" : state === "closed" ? "error" : "default";

  return (
    <div className="space-y-4">
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (live) disconnect();
          else connect();
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-[3] basis-72">
            <Input label={t.url} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/events" dir="ltr" spellCheck={false} autoCapitalize="off" autoCorrect="off" inputMode="url" disabled={live} />
          </div>
          <Button type="submit" variant={live ? "secondary" : "primary"} isLoading={state === "connecting"} disabled={!live && !url.trim()} className="gap-1.5">
            {live ? <PlugOff size={16} aria-hidden="true" /> : <Plug size={16} aria-hidden="true" />}
            {live ? t.disconnect : t.connect}
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t.mode}>
            <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "eventsource", label: "EventSource" }, { value: "fetch", label: t.fetchMode }]} />
          </Field>
          {mode === "eventsource" ? (
            <div className="min-w-0 flex-1 basis-56">
              <Input label={t.events} value={events} onChange={(e) => setEvents(e.target.value)} placeholder="update, ping" dir="ltr" spellCheck={false} disabled={live} />
            </div>
          ) : (
            <Field label={t.method}>
              <Segmented label={t.method} value={method} onChange={setMethod} options={[{ value: "GET", label: "GET" }, { value: "POST", label: "POST" }]} />
            </Field>
          )}
          <Check label={t.withCreds} v={withCreds} set={setWithCreds} disabled={live} />
          {mode === "fetch" && <Check label={t.autoReconnect} v={reconnect} set={setReconnect} />}
          {mode === "fetch" && <Check label={t.showComments} v={showComments} set={setShowComments} />}
        </div>
        <p className="text-xs text-text-tertiary">{mode === "eventsource" ? t.esNote : t.fetchNote}</p>
        {mode === "fetch" && (
          <div className="grid gap-3 md:grid-cols-2">
            <Textarea label={t.headers} value={headers} onChange={(e) => setHeaders(e.target.value)} rows={3} dir="ltr" spellCheck={false} className="font-mono text-[13px]" disabled={live} />
            {method === "POST" && <Textarea label={t.body} value={body} onChange={(e) => setBody(e.target.value)} rows={3} dir="ltr" spellCheck={false} className="font-mono text-[13px]" placeholder='{"prompt":"hello"}' disabled={live} />}
          </div>
        )}
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </form>
      <ErrorText msg={err} />
      {state !== "idle" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={badge}>{t[`s_${state}`]}</Badge>
            <code dir="ltr" className="min-w-0 break-all font-mono text-text-primary">{target}</code>
          </div>
          <Stats>
            <Stat label={t.eventsN} value={stats.events} hint={fmt(t.bytesN, { n: stats.bytes })} />
            <Stat label={t.lastId} value={<span dir="ltr" className="font-mono">{stats.lastId || "-"}</span>} />
            <Stat label={t.reconnects} value={stats.reconnects} />
            <Stat label={t.uptime} value={state === "open" ? duration(Date.now() - openedAt) : "-"} />
          </Stats>
        </div>
      )}
      <LiveLog t={t} c={c} log={log} setLog={setLog} filename="sse-log.json" />
      <p className="text-xs text-text-tertiary">{t.limits}</p>
    </div>
  );
}
