"use client";
import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, Controls, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { findDeadlocks, lockTable, parseThreadDump, poolName, type Thread } from "./_debug/threads";
import { THREAD_DUMP } from "./_debug/samples";

const STATES = ["RUNNABLE", "BLOCKED", "WAITING", "TIMED_WAITING", "NEW", "TERMINATED", "OTHER"];
const STATE_BG: Record<string, string> = { RUNNABLE: "bg-semantic-success", BLOCKED: "bg-semantic-error", WAITING: "bg-semantic-warning", TIMED_WAITING: "bg-semantic-info", NEW: "bg-text-tertiary", TERMINATED: "bg-text-tertiary", OTHER: "bg-border" };
const STATE_BADGE: Record<string, "success" | "error" | "warning" | "info" | "default"> = { RUNNABLE: "success", BLOCKED: "error", WAITING: "warning", TIMED_WAITING: "info" };

function StackBlock({ th, empty }: { th: Thread; empty: string }) {
  return (
    <pre dir="ltr" className="max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-5 text-text-primary">
      {th.frames.length ? th.frames.map((f) => `at ${f}`).join("\n") : empty}
      {th.locks.length > 0 && `\n\n${th.locks.map((l) => `- ${l.kind} <${l.id}>${l.cls ? ` (a ${l.cls})` : ""}`).join("\n")}`}
    </pre>
  );
}

export default function ThreadDumpAnalyzer({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [view, setView] = useState<"groups" | "threads" | "pools">("groups");
  const [state, setState] = useState("");
  const [q, setQ] = useState("");
  const [hideIdle, setHideIdle] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const text = useDeferredValue(log.text);
  const dump = useMemo(() => (text.trim() ? parseThreadDump(text) : null), [text]);
  const locks = useMemo(() => (dump ? lockTable(dump) : []), [dump]);
  const deadlocks = useMemo(() => (dump ? findDeadlocks(dump, locks) : []), [dump, locks]);

  const idle = (th: Thread) => /^(?:jdk\.internal\.misc\.Unsafe\.park|sun\.misc\.Unsafe\.park|java\.lang\.Object\.wait|java\.lang\.Thread\.sleep)/.test(th.frames[0] ?? "") && /(?:LinkedBlockingQueue|SynchronousQueue|ArrayBlockingQueue|DelayedWorkQueue|TaskQueue|ForkJoinPool\.awaitWork|ThreadPoolExecutor\.getTask)/.test(th.frames.join(" "));
  const threads = useMemo(() => {
    if (!dump) return [];
    const s = q.trim().toLowerCase();
    return dump.threads.filter((th) => (!state || th.state === state) && (!hideIdle || !idle(th)) && (!s || th.name.toLowerCase().includes(s) || th.frames.some((f) => f.toLowerCase().includes(s))));
  }, [dump, state, q, hideIdle]);

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const th of dump?.threads ?? []) m[th.state] = (m[th.state] ?? 0) + 1;
    return m;
  }, [dump]);
  const groups = useMemo(() => {
    const m = new Map<string, Thread[]>();
    for (const th of threads) {
      const k = `${th.state}|${th.frames.slice(0, 12).join("\n")}`;
      m.set(k, [...(m.get(k) ?? []), th]);
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [threads]);
  const pools = useMemo(() => {
    const m = new Map<string, Thread[]>();
    for (const th of threads) m.set(poolName(th.name), [...(m.get(poolName(th.name)) ?? []), th]);
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [threads]);
  const total = dump?.threads.length || 1;
  const topCpu = useMemo(() => (dump ? [...dump.threads].filter((x) => x.cpuMs !== undefined && x.frames.length).sort((a, b) => b.cpuMs! - a.cpuMs!).slice(0, 5) : []), [dump]);
  const contended = locks.filter((l) => l.waiters.length > 0 || (l.owner && l.parked.length > 0));

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".txt,.tdump,.log,.out,.jstack,text/plain" placeholder={t.placeholder} sample={THREAD_DUMP} sampleLabel={t.sample} hint={t.dropHint} />
      {dump && !dump.threads.length && <p className="text-sm text-semantic-warning">{t.none}</p>}
      {dump && dump.threads.length > 0 && (
        <>
          <Stats>
            <Stat label={t.threads} value={dump.threads.length} hint={dump.jvm} />
            <Stat label={t.blocked} value={counts.BLOCKED ?? 0} />
            <Stat label={t.deadlocks} value={deadlocks.length} />
            <Stat label={t.daemon} value={dump.threads.filter((x) => x.daemon).length} />
            <Stat label={t.contended} value={contended.length} />
          </Stats>
          <Panel className="space-y-2">
            <div className="flex h-3 overflow-hidden rounded-full bg-surface-section">
              {STATES.map((s) => (counts[s] ? <div key={s} className={STATE_BG[s]} style={{ width: `${(counts[s] / total) * 100}%` }} title={`${s}: ${counts[s]}`} /> : null))}
            </div>
            <div className="flex flex-wrap gap-2">
              {STATES.filter((s) => counts[s]).map((s) => (
                <button key={s} type="button" aria-pressed={state === s} onClick={() => setState(state === s ? "" : s)} className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px]", state === s ? "border-brand-primary bg-brand-primary-light" : "border-border")}>
                  <span className={cn("inline-block size-2.5 rounded-full", STATE_BG[s])} />
                  {s === "OTHER" ? t.vmThreads : s} <span className="tabular-nums text-text-secondary">{counts[s]}</span>
                </button>
              ))}
            </div>
          </Panel>
          {(deadlocks.length > 0 || dump.jvmDeadlocks.length > 0) && (
            <Panel className="space-y-3 border-semantic-error/50">
              <h2 className="text-base font-semibold text-semantic-error">{fmt(t.deadlockFound, { n: Math.max(deadlocks.length, dump.jvmDeadlocks.length) })}</h2>
              {deadlocks.map((d, i) => (
                <ol key={i} className="space-y-1 text-sm">
                  {d.threads.map((th, j) => (
                    <li key={th.name} dir="ltr" className="flex flex-wrap items-baseline gap-1">
                      <span className="font-mono font-semibold text-text-primary">&quot;{th.name}&quot;</span>
                      <span className="text-text-secondary">{t.waitsFor}</span>
                      <span className="font-mono text-[12px] text-brand-primary">
                        {d.locks[j].id} ({d.locks[j].cls.split(".").pop()})
                      </span>
                      <span className="text-text-secondary">{t.heldBy}</span>
                      <span className="font-mono font-semibold text-text-primary">&quot;{d.locks[j].owner?.name}&quot;</span>
                      {th.frames[0] && <span className="w-full ps-4 font-mono text-[11px] text-text-tertiary">at {th.frames[0]}</span>}
                    </li>
                  ))}
                </ol>
              ))}
              {!deadlocks.length && dump.jvmDeadlocks.map((d, i) => <pre key={i} dir="ltr" className="whitespace-pre-wrap font-mono text-[12px]">{d}</pre>)}
              <p className="text-xs text-text-secondary">{t.deadlockHint}</p>
            </Panel>
          )}
          {contended.length > 0 && (
            <Panel className="overflow-x-auto p-0">
              <h3 className="px-3 pt-3 text-sm font-semibold text-text-primary">{t.locks}</h3>
              <table className="mt-2 w-full min-w-[36rem] text-[12px]">
                <thead className="bg-surface-section text-text-secondary">
                  <tr>
                    <th className="px-3 py-1.5 text-start font-medium">{t.lock}</th>
                    <th className="px-3 py-1.5 text-start font-medium">{t.owner}</th>
                    <th className="px-3 py-1.5 text-start font-medium">{t.waiters}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border" dir="ltr">
                  {contended.slice(0, 30).map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-1 font-mono">
                        <div className="text-text-primary">{l.cls}</div>
                        <div className="text-text-tertiary">{l.id}</div>
                      </td>
                      <td className="px-3 py-1 font-mono text-text-primary">{l.owner?.name ?? "-"}</td>
                      <td className="px-3 py-1 font-mono text-text-secondary">{[...l.waiters, ...l.parked].map((w) => w.name).join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}
          {topCpu.length > 0 && (
            <Panel className="space-y-1">
              <h3 className="text-sm font-semibold text-text-primary">{t.topCpu}</h3>
              <ul className="space-y-0.5 text-[12px]" dir="ltr">
                {topCpu.map((th) => (
                  <li key={th.name} className="flex flex-wrap gap-2">
                    <span className="w-24 shrink-0 text-end tabular-nums text-text-secondary">{th.cpuMs! >= 1000 ? `${(th.cpuMs! / 1000).toFixed(1)} s` : `${th.cpuMs!.toFixed(0)} ms`}</span>
                    <span className="font-mono text-text-primary">{th.name}</span>
                    <span className="min-w-0 truncate font-mono text-text-tertiary">{th.frames[0]}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Controls>
            <Segmented label={t.view} showLabel value={view} onChange={setView} options={[{ value: "groups", label: t.vGroups }, { value: "pools", label: t.vPools }, { value: "threads", label: t.vThreads }]} />
            <Select label={t.state} value={state} onChange={setState} containerClassName="w-44" options={[{ value: "", label: t.allStates }, ...STATES.filter((s) => counts[s]).map((s) => ({ value: s, label: s === "OTHER" ? t.vmThreads : s }))]} />
            <div className="w-56 max-w-full">
              <Input label={t.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} dir="ltr" />
            </div>
            <Check label={t.hideIdle} v={hideIdle} set={setHideIdle} />
          </Controls>
          <Panel className="divide-y divide-border p-0">
            {view === "groups" &&
              groups.map(([k, ths]) => (
                <div key={k} className="px-3 py-2">
                  <button type="button" onClick={() => setOpen(open === k ? null : k)} className="flex w-full items-center gap-2 text-start">
                    {open === k ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <Badge variant={STATE_BADGE[ths[0].state] ?? "default"}>{ths[0].state}</Badge>
                    <span className="font-semibold tabular-nums text-text-primary">{fmt(t.nThreads, { n: ths.length })}</span>
                    <span dir="ltr" className="min-w-0 truncate font-mono text-[12px] text-text-secondary">
                      {ths[0].frames[0] ?? t.noFrames}
                    </span>
                  </button>
                  {open === k && (
                    <div className="mt-2 space-y-2 ps-6">
                      <p dir="ltr" className="font-mono text-[12px] text-text-tertiary">
                        {ths.map((x) => x.name).join(", ")}
                      </p>
                      <StackBlock th={ths[0]} empty={t.noFrames} />
                    </div>
                  )}
                </div>
              ))}
            {view === "pools" &&
              pools.map(([k, ths]) => {
                const st: Record<string, number> = {};
                for (const x of ths) st[x.state] = (st[x.state] ?? 0) + 1;
                return (
                  <div key={k} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span dir="ltr" className="font-mono text-[13px] text-text-primary">
                      {k}
                    </span>
                    <span className="tabular-nums text-text-secondary">{ths.length}</span>
                    <span className="ms-auto flex flex-wrap gap-1">
                      {Object.entries(st).map(([s, n]) => (
                        <Badge key={s} variant={STATE_BADGE[s] ?? "default"}>
                          {s} {n}
                        </Badge>
                      ))}
                    </span>
                  </div>
                );
              })}
            {view === "threads" &&
              threads.map((th, i) => (
                <Fragment key={`${th.name}-${i}`}>
                  <button type="button" onClick={() => setOpen(open === `t${i}` ? null : `t${i}`)} className="flex w-full items-center gap-2 px-3 py-1.5 text-start">
                    {open === `t${i}` ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <Badge variant={STATE_BADGE[th.state] ?? "default"}>{th.state}</Badge>
                    <span dir="ltr" className="font-mono text-[12px] text-text-primary">
                      {th.name}
                    </span>
                    {th.daemon && <span className="text-[11px] text-text-tertiary">{t.daemonTag}</span>}
                    <span dir="ltr" className="ms-auto hidden min-w-0 truncate font-mono text-[11px] text-text-tertiary sm:block">
                      {th.frames[0]}
                    </span>
                  </button>
                  {open === `t${i}` && (
                    <div className="px-3 pb-2 ps-9">
                      <StackBlock th={th} empty={t.noFrames} />
                    </div>
                  )}
                </Fragment>
              ))}
            {!threads.length && <p className="p-3 text-sm text-text-tertiary">{t.nothing}</p>}
          </Panel>
        </>
      )}
    </div>
  );
}
