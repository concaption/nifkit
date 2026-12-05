"use client";
// Shared execution-plan tree for the Postgres and Oracle EXPLAIN visualizers: node cards with cost, rows
// and time, a bar for each node's own share of the chosen metric, warnings and a hotspot list.
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, TriangleAlert } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Segmented, Stat, Stats, fmt } from "../kit";
import { walk, type PlanNode } from "./plan";

export type { PlanNode };

export type Metric = "time" | "cost" | "rows";

export function num(n: number | undefined, digits = 2) {
  if (n === undefined || !Number.isFinite(n)) return "-";
  if (Math.abs(n) >= 1e6) return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
  return n.toLocaleString(undefined, { maximumFractionDigits: digits });
}

function metricOf(n: PlanNode, m: Metric) {
  if (m === "time") return n.selfTime ?? 0;
  if (m === "cost") return n.selfCost ?? 0;
  return (n.actualRows ?? n.rows ?? 0) * (n.loops && n.actualRows !== undefined ? n.loops : 1);
}

function heat(p: number) {
  if (p >= 0.5) return "bg-semantic-error";
  if (p >= 0.2) return "bg-semantic-warning";
  return "bg-brand-primary";
}

export function PlanView({ roots, t, summary, hasTime }: { roots: PlanNode[]; t: Record<string, string>; summary?: [string, string][]; hasTime: boolean }) {
  const [metric, setMetric] = useState<Metric>(hasTime ? "time" : "cost");
  const m = !hasTime && metric === "time" ? "cost" : metric;
  const all = useMemo(() => {
    const list: PlanNode[] = [];
    roots.forEach((r) => walk(r, (n) => list.push(n)));
    return list;
  }, [roots]);
  const total = all.reduce((s, n) => s + metricOf(n, m), 0) || 1;
  const maxMetric = Math.max(...all.map((n) => metricOf(n, m)), 0) || 1;
  const hot = [...all].sort((a, b) => metricOf(b, m) - metricOf(a, m)).slice(0, 5).filter((n) => metricOf(n, m) > 0);
  const warnCount = all.reduce((s, n) => s + n.warnings.length, 0);

  return (
    <div className="space-y-4">
      <Stats>
        {summary?.map(([k, v]) => <Stat key={k} label={k} value={<span dir="ltr">{v}</span>} />)}
        <Stat label={t.nodes} value={all.length} />
        <Stat label={t.warnings} value={warnCount} />
      </Stats>

      {hot.length > 0 && (
        <div className="panel space-y-2">
          <p className="text-sm font-semibold text-text-primary">{t.hotspots}</p>
          <ol className="space-y-1.5">
            {hot.map((n) => {
              const p = metricOf(n, m) / total;
              return (
                <li key={n.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <a href={`#plan-node-${n.id}`} className="font-medium text-brand-primary hover:underline">
                    #{n.id} {n.op}
                  </a>
                  {n.detail && <span className="font-mono text-xs text-text-secondary" dir="ltr">{n.detail}</span>}
                  <span className="ms-auto font-mono text-xs tabular-nums text-text-primary" dir="ltr">
                    {(p * 100).toFixed(1)}%
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label={t.colorBy}
          showLabel
          value={m}
          onChange={setMetric}
          options={[...(hasTime ? [{ value: "time" as Metric, label: t.metricTime }] : []), { value: "cost" as Metric, label: t.metricCost }, { value: "rows" as Metric, label: t.metricRows }]}
        />
        <p className="text-xs text-text-tertiary">{t.barHint}</p>
      </div>

      <div className="panel overflow-x-auto p-3">
        <ul className="min-w-[520px]">
          {roots.map((r) => (
            <NodeRow key={r.id} n={r} t={t} m={m} total={total} max={maxMetric} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function NodeRow({ n, t, m, total, max }: { n: PlanNode; t: Record<string, string>; m: Metric; total: number; max: number }) {
  const [open, setOpen] = useState(true);
  const [details, setDetails] = useState(false);
  const v = metricOf(n, m);
  const share = v / total;
  return (
    <li className="relative">
      <div id={`plan-node-${n.id}`} className={cn("my-1 rounded-xl border bg-surface-card p-2.5", n.warnings.length ? "border-semantic-warning/60" : "border-border", n.neverExecuted && "opacity-60")}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {n.children.length > 0 ? (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={n.op} className="grid h-5 w-5 place-items-center rounded text-text-tertiary hover:bg-surface-section">
              {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
            </button>
          ) : (
            <span className="w-5" />
          )}
          <span className="text-xs text-text-muted">#{n.id}</span>
          <span className="text-sm font-semibold text-text-primary">{n.op}</span>
          {n.detail && (
            <span className="font-mono text-xs text-text-secondary" dir="ltr">
              {n.detail}
            </span>
          )}
          {n.neverExecuted && <span className="text-xs italic text-text-tertiary">{t.neverExecuted}</span>}
          <span className="ms-auto font-mono text-xs tabular-nums text-text-primary" dir="ltr">
            {(share * 100).toFixed(1)}%
          </span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-section">
          <div className={cn("h-full rounded-full", heat(share))} style={{ width: `${Math.max(v > 0 ? 2 : 0, (v / max) * 100)}%` }} />
        </div>
        <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-text-secondary" dir="ltr">
          {n.cost !== undefined && (
            <div>
              <dt className="inline text-text-muted">{t.cost} </dt>
              <dd className="inline font-mono">{num(n.cost)}</dd>
              {n.selfCost !== undefined && <dd className="inline font-mono text-text-muted"> ({fmt(t.self, { v: num(n.selfCost) })})</dd>}
            </div>
          )}
          {n.rows !== undefined && (
            <div>
              <dt className="inline text-text-muted">{t.estRows} </dt>
              <dd className="inline font-mono">{num(n.rows, 0)}</dd>
            </div>
          )}
          {n.actualRows !== undefined && (
            <div>
              <dt className="inline text-text-muted">{t.actRows} </dt>
              <dd className="inline font-mono">{num(n.actualRows, 0)}</dd>
            </div>
          )}
          {n.loops !== undefined && n.loops !== 1 && (
            <div>
              <dt className="inline text-text-muted">{t.loops} </dt>
              <dd className="inline font-mono">{num(n.loops, 0)}</dd>
            </div>
          )}
          {n.time !== undefined && (
            <div>
              <dt className="inline text-text-muted">{t.time} </dt>
              <dd className="inline font-mono">{num(n.time, 3)} ms</dd>
              {n.selfTime !== undefined && <dd className="inline font-mono text-text-muted"> ({fmt(t.self, { v: num(n.selfTime, 3) + " ms" })})</dd>}
            </div>
          )}
        </dl>
        {n.warnings.map((w, i) => (
          <p key={i} className="mt-1.5 flex items-start gap-1.5 text-xs text-semantic-warning">
            <TriangleAlert size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>{w}</span>
          </p>
        ))}
        {n.extra.length > 0 && (
          <div className="mt-1">
            <button type="button" className="text-xs font-medium text-text-tertiary hover:text-text-primary" onClick={() => setDetails(!details)} aria-expanded={details}>
              {details ? t.hideDetails : fmt(t.showDetails, { n: n.extra.length })}
            </button>
            {details && (
              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-lg bg-surface-section p-2 font-mono text-[11px] text-text-secondary" dir="ltr">
                {n.extra.join("\n")}
              </pre>
            )}
          </div>
        )}
      </div>
      {open && n.children.length > 0 && (
        <ul className="ms-4 border-s border-border ps-3">
          {n.children.map((c) => (
            <NodeRow key={c.id} n={c} t={t} m={m} total={total} max={max} />
          ))}
        </ul>
      )}
    </li>
  );
}
