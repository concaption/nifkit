"use client";
// Live message log shared by the WebSocket and SSE testers. Reads keys from `t`:
// logTitle, filterPh, pretty, autoscroll, clearLog, empty, d_in, d_out, d_sys, d_err.
import { useEffect, useMemo, useRef, useState } from "react";
import { Trash } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Check, CopyButton, DownloadButton, formatBytes, type Common } from "../kit";

export type LogDir = "in" | "out" | "sys" | "err";
export type LogEntry = { id: number; dir: LogDir; at: number; data: string; size?: number; label?: string; meta?: string };

export const MAX_LOG = 2000;

let seq = 0;
export function entry(dir: LogDir, data: string, extra: Partial<LogEntry> = {}): LogEntry {
  return { id: ++seq, dir, at: Date.now(), data, ...extra };
}

/** Append and cap the log so a chatty stream cannot exhaust memory. */
export function pushLog(prev: LogEntry[], e: LogEntry | LogEntry[]) {
  const next = prev.concat(e);
  return next.length > MAX_LOG ? next.slice(next.length - MAX_LOG) : next;
}

export function byteLen(s: string) {
  return new TextEncoder().encode(s).length;
}

function prettyJson(s: string) {
  const x = s.trim();
  if (!x || (x[0] !== "{" && x[0] !== "[")) return null;
  try {
    return JSON.stringify(JSON.parse(x), null, 2);
  } catch {
    return null;
  }
}

const time = (ms: number) => {
  const d = new Date(ms);
  return d.toTimeString().slice(0, 8) + "." + String(d.getMilliseconds()).padStart(3, "0");
};

const VARIANT: Record<LogDir, "success" | "info" | "default" | "error"> = { in: "success", out: "info", sys: "default", err: "error" };

export function LiveLog({ t, c, log, setLog, filename }: { t: Record<string, string>; c: Common; log: LogEntry[]; setLog: (l: LogEntry[]) => void; filename: string }) {
  const [q, setQ] = useState("");
  const [pretty, setPretty] = useState(true);
  const [auto, setAuto] = useState(true);
  const [dirs, setDirs] = useState<Record<LogDir, boolean>>({ in: true, out: true, sys: true, err: true });
  const box = useRef<HTMLDivElement>(null);
  const needle = q.trim().toLowerCase();
  const shown = useMemo(() => log.filter((e) => dirs[e.dir] && (!needle || e.data.toLowerCase().includes(needle) || (e.label ?? "").toLowerCase().includes(needle))), [log, dirs, needle]);
  useEffect(() => {
    if (auto && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [shown, auto]);
  const text = shown.map((e) => `${new Date(e.at).toISOString()}\t${e.dir}${e.label ? "\t" + e.label : ""}\t${e.data}`).join("\n");
  const json = JSON.stringify(
    shown.map((e) => ({ time: new Date(e.at).toISOString(), direction: e.dir, ...(e.label ? { event: e.label } : {}), ...(e.meta ? { meta: e.meta } : {}), data: e.data })),
    null,
    2,
  );
  return (
    <section className="panel space-y-3" aria-label={t.logTitle}>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-semibold text-text-primary">{t.logTitle}</h3>
        <span className="text-xs text-text-tertiary tabular-nums">{shown.length === log.length ? log.length : `${shown.length} / ${log.length}`}</span>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <CopyButton text={text} c={c} />
          <DownloadButton data={json} filename={filename} type="application/json" c={c} disabled={!log.length} />
          <Button variant="ghost" size="sm" onClick={() => setLog([])} disabled={!log.length} className="gap-1.5">
            <Trash size={14} aria-hidden="true" />
            {t.clearLog}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-[10rem] flex-1">
          <SearchInput value={q} onChange={setQ} placeholder={t.filterPh} size="sm" />
        </div>
        {(["in", "out", "sys", "err"] as LogDir[]).map((d) => (
          <Check key={d} label={t[`d_${d}`]} v={dirs[d]} set={(b) => setDirs({ ...dirs, [d]: b })} />
        ))}
        <Check label={t.pretty} v={pretty} set={setPretty} />
        <Check label={t.autoscroll} v={auto} set={setAuto} />
      </div>
      <div ref={box} className="max-h-[28rem] min-h-[8rem] overflow-y-auto rounded-xl border border-border bg-surface-section" aria-live="polite" aria-relevant="additions">
        {shown.length === 0 ? (
          <p className="p-4 text-sm text-text-tertiary">{t.empty}</p>
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((e) => {
              const p = pretty ? prettyJson(e.data) : null;
              return (
                <li key={e.id} className="group space-y-1 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-text-tertiary">
                    <span dir="ltr" className="font-mono tabular-nums">{time(e.at)}</span>
                    <Badge variant={VARIANT[e.dir]}>{t[`d_${e.dir}`]}</Badge>
                    {e.label && <code dir="ltr" className="font-mono text-text-secondary">{e.label}</code>}
                    {e.meta && <span dir="ltr" className="font-mono">{e.meta}</span>}
                    {e.size != null && <span className="tabular-nums">{formatBytes(e.size)}</span>}
                    <span className="ms-auto opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <CopyButton text={e.data} c={c} variant="ghost" />
                    </span>
                  </div>
                  <pre dir="ltr" className={`whitespace-pre-wrap break-all text-start font-mono text-[12.5px] ${e.dir === "err" ? "text-semantic-error-muted-foreground" : e.dir === "sys" ? "text-text-secondary" : "text-text-primary"}`}>
                    {p ?? e.data}
                  </pre>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

export function useTicker(active: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
}

export function duration(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + ":" + String(r).padStart(2, "0");
}
