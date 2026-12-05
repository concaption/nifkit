"use client";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, Controls, DownloadButton, fmt, Panel, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { fmtTs, LEVEL_CLASS, LEVELS, parseLog, parseTs, type Entry, type Format, type Level } from "./_debug/logs";
import { APP_LOG } from "./_debug/samples";

const PAGE = 500;
const BAR: Record<Level, string> = { TRACE: "fill-text-tertiary", DEBUG: "fill-text-secondary", INFO: "fill-semantic-info", WARN: "fill-semantic-warning", ERROR: "fill-semantic-error", FATAL: "fill-semantic-error" };

function Timeline({ entries, onPick, t }: { entries: Entry[]; onPick: (from: number, to: number) => void; t: Record<string, string> }) {
  const ts = entries.filter((e) => e.ts !== undefined);
  if (ts.length < 2) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const e of ts) {
    if (e.ts! < min) min = e.ts!;
    if (e.ts! > max) max = e.ts!;
  }
  if (max <= min) return null;
  const N = 60;
  const step = (max - min) / N;
  const buckets = Array.from({ length: N }, () => ({ total: 0, by: {} as Partial<Record<Level, number>> }));
  for (const e of ts) {
    const b = Math.min(N - 1, Math.floor((e.ts! - min) / step));
    buckets[b].total++;
    const l = e.level ?? "INFO";
    buckets[b].by[l] = (buckets[b].by[l] ?? 0) + 1;
  }
  const peak = Math.max(...buckets.map((b) => b.total));
  return (
    <div className="space-y-1">
      <svg viewBox={`0 0 ${N * 10} 60`} className="h-16 w-full" preserveAspectRatio="none" role="img" aria-label={t.timeline}>
        {buckets.map((b, i) => {
          let y = 60;
          return (
            <g key={i} className="cursor-pointer" onClick={() => onPick(min + i * step, min + (i + 1) * step)}>
              <title>{`${fmtTs(min + i * step)}: ${b.total}`}</title>
              <rect x={i * 10} y={0} width={10} height={60} className="fill-transparent hover:fill-surface-section" />
              {(["TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL"] as Level[]).map((l) => {
                const v = b.by[l] ?? 0;
                if (!v) return null;
                const h = (v / peak) * 58;
                y -= h;
                return <rect key={l} x={i * 10 + 1} y={y} width={8} height={h} className={BAR[l]} />;
              })}
            </g>
          );
        })}
      </svg>
      <div className="flex justify-between text-[11px] text-text-tertiary" dir="ltr">
        <span>{fmtTs(min)}</span>
        <span>{fmtTs(max)}</span>
      </div>
    </div>
  );
}

export default function LogViewer({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [format, setFormat] = useState<Format>("auto");
  const [levels, setLevels] = useState<Set<Level | "NONE">>(new Set([...LEVELS, "NONE"]));
  const [q, setQ] = useState("");
  const [regex, setRegex] = useState(false);
  const [caseSens, setCaseSens] = useState(false);
  const [invert, setInvert] = useState(false);
  const [thread, setThread] = useState("");
  const [logger, setLogger] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [wrap, setWrap] = useState(true);
  const [showExtra, setShowExtra] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const text = useDeferredValue(log.text);
  const dq = useDeferredValue(q);

  const parsed = useMemo(() => parseLog(text, format === "custom" ? "auto" : format), [text, format]);
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const e of parsed.entries) m[e.level ?? "NONE"] = (m[e.level ?? "NONE"] ?? 0) + 1;
    return m;
  }, [parsed]);
  const threads = useMemo(() => [...new Set(parsed.entries.map((e) => e.thread).filter(Boolean) as string[])].sort(), [parsed]);
  const loggers = useMemo(() => [...new Set(parsed.entries.map((e) => e.logger).filter(Boolean) as string[])].sort(), [parsed]);

  const matcher = useMemo((): { ok: boolean; test: (s: string) => boolean } => {
    if (!dq) return { ok: true, test: () => true };
    try {
      const re = regex ? new RegExp(dq, caseSens ? "" : "i") : null;
      const needle = caseSens ? dq : dq.toLowerCase();
      return { ok: true, test: (s: string): boolean => (re ? re.test(s) : (caseSens ? s : s.toLowerCase()).includes(needle)) };
    } catch {
      return { ok: false, test: () => true };
    }
  }, [dq, regex, caseSens]);

  const fromMs = useMemo(() => (from.trim() ? parseTs(from) ?? Date.parse(from) : undefined), [from]);
  const toMs = useMemo(() => (to.trim() ? parseTs(to) ?? Date.parse(to) : undefined), [to]);

  const shown = useMemo(
    () =>
      parsed.entries.filter((e) => {
        if (!levels.has(e.level ?? "NONE")) return false;
        if (thread && e.thread !== thread) return false;
        if (logger && e.logger !== logger) return false;
        if (fromMs !== undefined && !Number.isNaN(fromMs) && (e.ts === undefined || e.ts < fromMs)) return false;
        if (toMs !== undefined && !Number.isNaN(toMs) && (e.ts === undefined || e.ts > toMs)) return false;
        if (dq) return matcher.test(e.raw) !== invert;
        return true;
      }),
    [parsed, levels, thread, logger, fromMs, toMs, dq, matcher, invert],
  );

  const toggle = (l: Level | "NONE") => {
    const n = new Set(levels);
    if (n.has(l)) n.delete(l);
    else n.add(l);
    setLevels(n);
    setLimit(PAGE);
  };
  const only = (ls: Level[]) => setLevels(new Set(ls));
  const highlight = (s: string) => {
    if (!dq || invert || !matcher.ok) return s;
    try {
      const re = new RegExp(regex ? dq : dq.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), caseSens ? "g" : "gi");
      const parts: ReactNode[] = [];
      let last = 0;
      let m: RegExpExecArray | null;
      let k = 0;
      while ((m = re.exec(s)) && k < 50) {
        if (!m[0]) break;
        parts.push(s.slice(last, m.index), <mark key={k++} className="rounded bg-semantic-warning-muted text-text-primary">{m[0]}</mark>);
        last = m.index + m[0].length;
      }
      parts.push(s.slice(last));
      return parts;
    } catch {
      return s;
    }
  };

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".log,.txt,.json,.jsonl,.ndjson,.out,.gz,text/plain" placeholder={t.placeholder} sample={APP_LOG} sampleLabel={t.sample} hint={t.dropHint} />
      {parsed.entries.length > 0 && (
        <>
          <Controls>
            <Select label={t.format} value={format} onChange={(v) => setFormat(v as Format)} containerClassName="w-48" options={[{ value: "auto", label: fmt(t.formatAuto, { f: t[`fmt_${parsed.format}`] ?? parsed.format }) }, ...(["app", "json", "logfmt", "access", "syslog"] as const).map((f) => ({ value: f, label: t[`fmt_${f}`] }))]} />
            <div className="w-64 max-w-full">
              <Input label={t.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} dir="ltr" error={matcher.ok ? undefined : t.badRegex} />
            </div>
            <Check label={t.regex} v={regex} set={setRegex} />
            <Check label={t.caseSens} v={caseSens} set={setCaseSens} />
            <Check label={t.invert} v={invert} set={setInvert} />
          </Controls>
          <div className="flex flex-wrap items-center gap-2">
            {([...LEVELS, "NONE"] as const)
              .filter((l) => counts[l])
              .map((l) => (
                <button key={l} type="button" aria-pressed={levels.has(l)} onClick={() => toggle(l)} className={cn("rounded-full border px-3 py-1 text-[13px] font-medium transition-colors", levels.has(l) ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border text-text-tertiary line-through")}>
                  <span className={l !== "NONE" ? LEVEL_CLASS[l] : ""}>{l === "NONE" ? t.noLevel : l}</span> <span className="tabular-nums text-text-secondary">{counts[l]}</span>
                </button>
              ))}
            <Button size="sm" variant="ghost" onClick={() => only(["WARN", "ERROR", "FATAL"])}>
              {t.problems}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setLevels(new Set([...LEVELS, "NONE"]))}>
              {t.allLevels}
            </Button>
          </div>
          <Controls>
            {threads.length > 1 && <Select label={t.thread} value={thread} onChange={setThread} containerClassName="w-56" options={[{ value: "", label: fmt(t.any, { n: threads.length }) }, ...threads.map((x) => ({ value: x, label: x }))]} />}
            {loggers.length > 1 && <Select label={t.logger} value={logger} onChange={setLogger} containerClassName="w-56" options={[{ value: "", label: fmt(t.any, { n: loggers.length }) }, ...loggers.map((x) => ({ value: x, label: x }))]} />}
            <div className="w-52 max-w-full">
              <Input label={t.from} value={from} onChange={(e) => setFrom(e.target.value)} placeholder="2026-12-05 10:00:00" dir="ltr" />
            </div>
            <div className="w-52 max-w-full">
              <Input label={t.to} value={to} onChange={(e) => setTo(e.target.value)} placeholder="2026-12-05 10:05:00" dir="ltr" />
            </div>
            {(from || to) && (
              <Button size="sm" variant="ghost" onClick={() => (setFrom(""), setTo(""))}>
                {t.clearRange}
              </Button>
            )}
          </Controls>
          <Timeline
            entries={parsed.entries}
            t={t}
            onPick={(a, b) => {
              setFrom(fmtTs(a));
              setTo(fmtTs(b));
            }}
          />
          <Stats>
            <Stat label={t.entries} value={parsed.entries.length.toLocaleString()} />
            <Stat label={t.shown} value={shown.length.toLocaleString()} />
            <Stat label={t.errors} value={((counts.ERROR ?? 0) + (counts.FATAL ?? 0)).toLocaleString()} />
            <Stat label={t.warnings} value={(counts.WARN ?? 0).toLocaleString()} />
          </Stats>
          <Controls>
            <Check label={t.wrap} v={wrap} set={setWrap} />
            <Check label={t.showExtra} v={showExtra} set={setShowExtra} />
            <DownloadButton data={shown.map((e) => e.raw).join("\n")} filename="filtered.log" c={c} label={t.download} disabled={!shown.length} />
          </Controls>
          <Panel className="max-h-[36rem] overflow-auto p-0">
            <div dir="ltr" className="divide-y divide-border font-mono text-[12px]">
              {shown.slice(0, limit).map((e) => (
                <div key={e.n} className={cn("flex gap-2 px-2 py-0.5", (e.level === "ERROR" || e.level === "FATAL") && "bg-semantic-error-muted/50", e.level === "WARN" && "bg-semantic-warning-muted/40")}>
                  <span className="w-10 shrink-0 select-none text-end tabular-nums text-text-tertiary">{e.n}</span>
                  <div className={cn("min-w-0 flex-1", wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre")}>
                    {e.format === "plain" || e.format === "access" ? (
                      <span className={e.level ? LEVEL_CLASS[e.level] : "text-text-primary"}>{highlight(e.raw.split("\n")[0])}</span>
                    ) : (
                      <>
                        {e.tsRaw && <span className="text-text-tertiary">{e.tsRaw} </span>}
                        {e.level && <span className={cn("font-semibold", LEVEL_CLASS[e.level])}>{e.level.padEnd(5)} </span>}
                        {e.thread && <span className="text-text-secondary">[{e.thread}] </span>}
                        {e.logger && <span className="text-brand-primary">{e.logger} </span>}
                        <span className="text-text-primary">{highlight(e.msg || e.raw.split("\n")[0])}</span>
                      </>
                    )}
                    {showExtra && e.extra.length > 0 && <div className="text-text-secondary">{highlight(e.extra.join("\n"))}</div>}
                    {!showExtra && e.extra.length > 0 && <span className="text-text-tertiary"> {fmt(t.moreLines, { n: e.extra.length })}</span>}
                  </div>
                </div>
              ))}
            </div>
            {shown.length > limit && (
              <div className="p-2 text-center">
                <Button size="sm" variant="secondary" onClick={() => setLimit(limit + PAGE * 4)}>
                  {fmt(t.showMore, { n: (shown.length - limit).toLocaleString() })}
                </Button>
              </div>
            )}
            {!shown.length && <p className="p-3 text-sm text-text-tertiary">{t.nothing}</p>}
          </Panel>
        </>
      )}
    </div>
  );
}
