"use client";
// Connects only to the URL the user types, only when they press Connect. Nothing else is contacted.
import { useEffect, useRef, useState } from "react";
import { Plug, PlugOff, Send } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Textarea } from "@/components/ui/Textarea";
import { Check, ErrorText, Field, MoreOptions, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LiveLog, byteLen, duration, entry, pushLog, useTicker, type LogEntry } from "./_network/log";

type State = "idle" | "connecting" | "open" | "closing" | "closed";
type SendAs = "text" | "hex" | "base64";

const CLOSE_CODES = new Set([1000, 1001, 1002, 1003, 1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014, 1015]);

/** Accept ws://, wss://, http(s):// (converted) or a bare host (wss assumed). */
function normalizeWsUrl(s: string): string | null {
  let u = s.trim();
  if (!u) return null;
  if (/^https?:\/\//i.test(u)) u = u.replace(/^http/i, "ws");
  else if (!/^wss?:\/\//i.test(u)) u = "wss://" + u;
  try {
    const p = new URL(u);
    if (p.protocol !== "ws:" && p.protocol !== "wss:") return null;
    if (!p.hostname) return null;
    return p.toString();
  } catch {
    return null;
  }
}

function toBytes(s: string, as: SendAs): Uint8Array | null {
  if (as === "hex") {
    const h = s.replace(/0x/gi, "").replace(/[\s:,-]/g, "");
    if (!h || h.length % 2 || /[^0-9a-f]/i.test(h)) return null;
    return Uint8Array.from(h.match(/../g)!.map((b) => parseInt(b, 16)));
  }
  try {
    const bin = atob(s.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

function describeBinary(buf: ArrayBuffer) {
  const b = new Uint8Array(buf);
  let text: string | null = null;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(b);
    if (/[\x00-\x08\x0e-\x1f]/.test(text)) text = null;
  } catch {
    text = null;
  }
  const hex = Array.from(b.slice(0, 512), (x) => x.toString(16).padStart(2, "0")).join(" ") + (b.length > 512 ? " ..." : "");
  return text != null ? text : hex;
}

export default function WebsocketTester({ t, c }: ToolProps) {
  const [url, setUrl] = useState("");
  const [protocols, setProtocols] = useState("");
  const [state, setState] = useState<State>("idle");
  const [target, setTarget] = useState("");
  const [proto, setProto] = useState("");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [msg, setMsg] = useState("");
  const [sendAs, setSendAs] = useState<SendAs>("text");
  const [err, setErr] = useState<string | null>(null);
  const [stats, setStats] = useState({ sent: 0, recv: 0, bytesIn: 0, bytesOut: 0 });
  const [openedAt, setOpenedAt] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const [heartbeat, setHeartbeat] = useState(false);
  const [hbSec, setHbSec] = useState<number | null>(30);
  const [hbMsg, setHbMsg] = useState('{"type":"ping"}');
  const [clearOnSend, setClearOnSend] = useState(false);
  const ws = useRef<WebSocket | null>(null);
  const add = (e: LogEntry) => setLog((l) => pushLog(l, e));
  useTicker(state === "open");

  useEffect(() => () => ws.current?.close(), []);

  const doSend = (payload: string, as: SendAs, quiet = false) => {
    const s = ws.current;
    if (!s || s.readyState !== WebSocket.OPEN) return false;
    if (as === "text") {
      s.send(payload);
      const n = byteLen(payload);
      add(entry("out", payload, { size: n }));
      setStats((x) => ({ ...x, sent: x.sent + 1, bytesOut: x.bytesOut + n }));
    } else {
      const b = toBytes(payload, as);
      if (!b) {
        setErr(as === "hex" ? t.badHex : t.badBase64);
        return false;
      }
      s.send(b);
      add(entry("out", Array.from(b.slice(0, 512), (x) => x.toString(16).padStart(2, "0")).join(" "), { size: b.length, meta: t.binary }));
      setStats((x) => ({ ...x, sent: x.sent + 1, bytesOut: x.bytesOut + b.length }));
    }
    if (!quiet) setHistory((h) => [payload, ...h.filter((x) => x !== payload)].slice(0, 15));
    return true;
  };

  useEffect(() => {
    if (state !== "open" || !heartbeat || !hbSec || hbSec < 1) return;
    const id = setInterval(() => doSend(hbMsg, "text", true), hbSec * 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, heartbeat, hbSec, hbMsg]);

  const connect = () => {
    const u = normalizeWsUrl(url);
    if (!u) return setErr(t.badUrl);
    if (u.startsWith("ws:") && location.protocol === "https:" && !/^ws:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/)/i.test(u)) add(entry("sys", t.mixedWarn));
    setErr(null);
    ws.current?.close();
    const list = protocols
      .split(/[,\s]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    let s: WebSocket;
    try {
      s = list.length ? new WebSocket(u, list) : new WebSocket(u);
    } catch (e) {
      setErr(fmt(t.failed, { m: (e as Error).message }));
      return;
    }
    s.binaryType = "arraybuffer";
    ws.current = s;
    setTarget(u);
    setProto("");
    setState("connecting");
    setStats({ sent: 0, recv: 0, bytesIn: 0, bytesOut: 0 });
    add(entry("sys", fmt(t.connecting, { u })));
    s.onopen = () => {
      if (ws.current !== s) return;
      setState("open");
      setOpenedAt(Date.now());
      setProto(s.protocol);
      add(entry("sys", fmt(t.opened, { u }) + (s.protocol ? " " + fmt(t.protoChosen, { p: s.protocol }) : "") + (s.extensions ? " " + fmt(t.extensions, { e: s.extensions }) : "")));
    };
    s.onmessage = (ev) => {
      if (ws.current !== s) return;
      if (typeof ev.data === "string") {
        const n = byteLen(ev.data);
        add(entry("in", ev.data, { size: n }));
        setStats((x) => ({ ...x, recv: x.recv + 1, bytesIn: x.bytesIn + n }));
      } else {
        const buf = ev.data as ArrayBuffer;
        add(entry("in", describeBinary(buf), { size: buf.byteLength, meta: t.binary }));
        setStats((x) => ({ ...x, recv: x.recv + 1, bytesIn: x.bytesIn + buf.byteLength }));
      }
    };
    s.onerror = () => {
      if (ws.current !== s) return;
      add(entry("err", t.errorEvent));
    };
    s.onclose = (ev) => {
      if (ws.current !== s) return;
      setState("closed");
      const name = CLOSE_CODES.has(ev.code) ? ` (${t[`cc${ev.code}`]})` : "";
      add(entry(ev.code === 1000 || ev.code === 1005 ? "sys" : "err", fmt(t.closed, { code: ev.code, name }) + (ev.reason ? " " + fmt(t.reason, { r: ev.reason }) : "") + (ev.wasClean ? "" : " " + t.unclean)));
      ws.current = null;
    };
  };

  const disconnect = () => {
    if (!ws.current) return;
    setState("closing");
    ws.current.close(1000, "");
  };

  const send = () => {
    if (!msg) return;
    setErr(null);
    if (doSend(msg, sendAs) && clearOnSend) setMsg("");
  };

  const live = state === "open" || state === "connecting" || state === "closing";
  const badge = state === "open" ? "success" : state === "connecting" || state === "closing" ? "warning" : state === "closed" ? "error" : "default";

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
            <Input label={t.url} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="wss://echo.websocket.org" dir="ltr" spellCheck={false} autoCapitalize="off" autoCorrect="off" inputMode="url" disabled={live} />
          </div>
          <div className="min-w-0 flex-1 basis-40">
            <Input label={t.protocols} value={protocols} onChange={(e) => setProtocols(e.target.value)} placeholder="graphql-ws, mqtt" dir="ltr" spellCheck={false} disabled={live} />
          </div>
          <Button type="submit" variant={live ? "secondary" : "primary"} isLoading={state === "connecting" || state === "closing"} disabled={!live && !url.trim()} className="gap-1.5">
            {live ? <PlugOff size={16} aria-hidden="true" /> : <Plug size={16} aria-hidden="true" />}
            {live ? t.disconnect : t.connect}
          </Button>
        </div>
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </form>
      <ErrorText msg={err} />
      {state !== "idle" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={badge}>{t[`s_${state}`]}</Badge>
            <code dir="ltr" className="min-w-0 break-all font-mono text-text-primary">{target}</code>
            {proto && <Badge variant="brand">{proto}</Badge>}
          </div>
          <Stats>
            <Stat label={t.sent} value={stats.sent} hint={fmt(t.bytesN, { n: stats.bytesOut })} />
            <Stat label={t.received} value={stats.recv} hint={fmt(t.bytesN, { n: stats.bytesIn })} />
            <Stat label={t.uptime} value={state === "open" ? duration(Date.now() - openedAt) : "-"} />
          </Stats>
        </div>
      )}
      {state === "open" && (
        <div className="panel space-y-3">
          <Textarea
            label={t.message}
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            rows={4}
            dir="ltr"
            spellCheck={false}
            className="font-mono text-[13px]"
            placeholder={sendAs === "text" ? '{"type":"hello"}' : sendAs === "hex" ? "48 65 6c 6c 6f" : "SGVsbG8="}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                send();
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Field label={t.sendAs}>
              <Segmented label={t.sendAs} value={sendAs} onChange={setSendAs} options={[{ value: "text", label: t.text }, { value: "hex", label: t.hex }, { value: "base64", label: "Base64" }]} />
            </Field>
            <Check label={t.clearOnSend} v={clearOnSend} set={setClearOnSend} />
            <Button variant="primary" onClick={send} disabled={!msg} className="ms-auto gap-1.5">
              <Send size={16} aria-hidden="true" />
              {t.send}
            </Button>
          </div>
          <p className="text-xs text-text-tertiary">{t.shortcut}</p>
          {history.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-text-secondary">{t.history}</p>
              <div className="flex flex-wrap gap-2">
                {history.map((h) => (
                  <button key={h} type="button" onClick={() => setMsg(h)} className="max-w-[16rem] truncate rounded-lg border border-border bg-surface-section px-2 py-1 text-start font-mono text-xs text-text-secondary hover:border-border-hover hover:text-text-primary" dir="ltr" title={h}>
                    {h}
                  </button>
                ))}
              </div>
            </div>
          )}
          <MoreOptions c={c}>
            <div className="flex flex-wrap items-end gap-3">
              <Check label={t.heartbeat} v={heartbeat} set={setHeartbeat} />
              <div className="w-32">
                <NumberField label={t.every} value={hbSec} onChange={setHbSec} min={1} max={3600} suffix="s" />
              </div>
              <div className="min-w-0 flex-1 basis-48">
                <Input label={t.heartbeatMsg} value={hbMsg} onChange={(e) => setHbMsg(e.target.value)} dir="ltr" spellCheck={false} />
              </div>
            </div>
          </MoreOptions>
        </div>
      )}
      <LiveLog t={t} c={c} log={log} setLog={setLog} filename="websocket-log.json" />
      <p className="text-xs text-text-tertiary">{t.limits}</p>
    </div>
  );
}
