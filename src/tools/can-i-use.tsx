"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ExternalLink } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Spinner } from "@/components/ui/Spinner";
import { ChipGroup, CopyButton, EmptyState, ErrorText, fmt, useUrlState, type ToolProps } from "./kit";
import { baseline, cellFor, cells, detectAgent, search, strip, summaryMarkdown, verdict, type Cell, type Data, type Feature, type Verdict } from "./_tk-rc-dev/caniuse";
import { isTyping } from "./_tk-rc-dev/print";

let dataPromise: Promise<Data> | null = null;
const loadData = () => (dataPromise ??= import("./_tk-rc-dev/caniuse-data").then((m) => JSON.parse(m.CANIUSE_JSON) as Data));

const CATS = ["all", "css", "html", "js", "api", "svg", "security", "other"] as const;
const BLS = ["all", "high", "low", "limited"] as const;
const POPULAR = ["css-container-queries", "css-has", "css-nesting", "view-transitions", "css-subgrid", "wf-popover", "css-anchor-positioning", "dialog", "webp", "avif"];
const START = "css-container-queries";

const LEVEL_CLASS: Record<string, string> = {
  y: "bg-semantic-success/15 text-semantic-success border-semantic-success/30",
  a: "bg-semantic-warning/15 text-semantic-warning border-semantic-warning/30",
  x: "bg-semantic-info/15 text-semantic-info border-semantic-info/30",
  d: "bg-surface-section text-text-secondary border-dashed border-border-hover",
  n: "bg-semantic-error/10 text-semantic-error border-semantic-error/25",
  p: "bg-semantic-warning/10 text-semantic-warning border-semantic-warning/25",
  u: "bg-surface-section text-text-muted border-border",
};
const cellKey = (c: Cell) => (c.level === "y" && c.prefix ? "x" : c.level !== "y" && c.flag ? "d" : c.level);

function BaselineBadge({ b, t }: { b: string; t: Record<string, string> }) {
  const x = baseline(b);
  if (x.kind === "unknown") return <Badge size="md">{t.blUnknown}</Badge>;
  const text = x.kind === "high" ? t.blHigh : x.kind === "low" ? t.blLow : t.blLimited;
  return (
    <Badge size="md" bordered variant={x.kind === "high" ? "success" : x.kind === "low" ? "info" : "warning"}>
      {x.date ? fmt(t.blSince, { label: text, date: x.date }) : text}
    </Badge>
  );
}

function UsageBar({ y, a, t }: { y: number; a: number; t: Record<string, string> }) {
  const yy = Math.min(100, Math.max(0, y));
  const aa = Math.min(100 - yy, Math.max(0, a));
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-text-primary">{t.globalUsage}</span>
        <span className="text-sm tabular-nums text-text-secondary" dir="ltr">
          {yy.toFixed(1)}%{aa > 0 ? ` + ${aa.toFixed(1)}%` : ""}
        </span>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-section" role="img" aria-label={fmt(t.usageAria, { y: yy.toFixed(1), a: aa.toFixed(1) })}>
        <div className="bg-semantic-success" style={{ width: `${yy}%` }} />
        <div className="bg-semantic-warning" style={{ width: `${aa}%` }} />
      </div>
    </div>
  );
}

const VERDICT_TONE: Record<Verdict["kind"], string> = { full: "text-semantic-success", prefix: "text-semantic-info", partial: "text-semantic-warning", flag: "text-text-secondary", none: "text-semantic-error", unknown: "text-text-muted" };

export default function CanIUse({ t, c }: ToolProps) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [bl, setBl] = useState<string>("all");
  const [fid, setFid] = useState(START);
  const [active, setActive] = useState(0);
  const [me, setMe] = useState<{ id: string; version: string } | null>(null);
  const [href, setHref] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useUrlState({
    f: { value: fid, set: setFid, default: START, maxLen: 80 },
    cat: { value: cat, set: (v) => (CATS as readonly string[]).includes(v) && setCat(v), default: "all" },
    bl: { value: bl, set: (v) => (BLS as readonly string[]).includes(v) && setBl(v), default: "all" },
  });

  useEffect(() => {
    loadData().then(setData, () => setErr(true));
    setMe(detectAgent(navigator.userAgent));
  }, []);
  useEffect(() => setHref(window.location.href), [fid]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !isTyping(e) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const byId = useMemo(() => new Map((data?.features ?? []).map((f) => [f.id, f])), [data]);
  const listing = q.trim() !== "" || cat !== "all" || bl !== "all";
  const results = useMemo(() => (data && listing ? search(data.features, q, cat, bl) : []), [data, q, cat, bl, listing]);
  useEffect(() => setActive(0), [q, cat, bl]);
  const f: Feature | undefined = byId.get(fid);

  const open = (id: string) => {
    setFid(id);
    setQ("");
  };
  const onSearchKey = (e: ReactKeyboardEvent) => {
    if (!results.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      open(results[active].id);
    }
  };
  useEffect(() => {
    document.getElementById(`ciu-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const rows = useMemo(() => (data && f ? data.agents.map((a, i) => ({ a, list: cells(f, a, i) })) : []), [data, f]);
  const mine = useMemo(() => {
    if (!me) return null;
    const r = rows.find((x) => x.a.id === me.id);
    if (!r) return null;
    const cell = cellFor(r.list, me.version);
    return cell ? { name: r.a.name, cell } : null;
  }, [rows, me]);
  const usedNotes = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) for (const cl of strip(r.list)) cl.notes.forEach((n) => s.add(n));
    return [...s].sort((a, b) => Number(a) - Number(b));
  }, [rows]);

  const verdictText = (v: Verdict) => {
    const base = { full: t.vFull, prefix: t.vPrefix, partial: t.vPartial, flag: t.vFlag, none: t.vNone, unknown: t.vUnknown }[v.kind];
    return v.since ? fmt(t.vSince, { what: base, v: v.since }) : base;
  };

  if (err) return <ErrorText variant="panel" msg={t.loadError} />;
  if (!data)
    return (
      <p className="flex items-center gap-2 text-sm text-text-secondary">
        <Spinner size="sm" /> {t.loading}
      </p>
    );

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div onKeyDown={onSearchKey}>
          <SearchInput inputRef={searchRef} value={q} onChange={setQ} placeholder={fmt(t.searchPh, { n: data.features.length.toLocaleString() })} ariaLabel={t.search} />
        </div>
        <ChipGroup label={t.category} showLabel="inline" size="sm" value={cat} onChange={(v: string) => setCat(v)} options={CATS.map((x) => ({ value: x, label: t[`cat_${x}`] }))} />
        <ChipGroup label={t.baseline} showLabel="inline" size="sm" value={bl} onChange={(v: string) => setBl(v)} options={BLS.map((x) => ({ value: x, label: x === "all" ? t.cat_all : x === "high" ? t.blHigh : x === "low" ? t.blLow : t.blLimited }))} />
        {listing ? (
          <div role="listbox" aria-label={t.results} className="max-h-80 overflow-auto rounded-xl border border-border">
            {!results.length && <p className="p-3 text-sm text-text-secondary">{t.noResults}</p>}
            {results.map((r, i) => (
              <button
                key={r.id}
                id={`ciu-opt-${i}`}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => open(r.id)}
                className={`flex w-full items-center gap-3 border-b border-border px-3 py-2 text-start last:border-b-0 ${i === active ? "bg-brand-primary/10" : "hover:bg-surface-section"}`}
              >
                <span className="min-w-0 flex-1 truncate text-sm text-text-primary">{r.t}</span>
                <span className="shrink-0 text-xs tabular-nums text-text-tertiary" dir="ltr">
                  {r.y.toFixed(0)}%
                </span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${{ high: "bg-semantic-success", low: "bg-semantic-info", limited: "bg-semantic-warning", unknown: "bg-border-hover" }[baseline(r.b).kind]}`} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : (
          <ChipGroup
            label={t.popular}
            showLabel="inline"
            size="sm"
            onPick={(v: string) => open(v)}
            options={POPULAR.filter((p) => byId.has(p)).map((p) => ({ value: p, label: byId.get(p)!.t.replace(/^CSS /, "").replace(/ \(.*\)$/, "") }))}
          />
        )}
      </div>

      {!f && <EmptyState title={t.notFound}>{t.notFoundHint}</EmptyState>}

      {f && (
        <article className="space-y-4" aria-live="polite">
          <div className="panel space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <h2 className="text-lg font-semibold text-text-primary">{f.t}</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <BaselineBadge b={f.b} t={t} />
                  {f.st && data.statuses[f.st] && <Badge size="md">{data.statuses[f.st]}</Badge>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={summaryMarkdown(f, data.agents, href)} c={c} label={t.copySummary} />
                <CopyButton text={href} c={c} label={t.copyLink} />
              </div>
            </div>
            {f.d && <p className="text-sm text-text-secondary">{f.d.replace(/`/g, "")}</p>}
            <UsageBar y={f.y} a={f.a} t={t} />
            {f.id.startsWith("wf-") && <p className="text-xs text-text-tertiary">{t.wfNote}</p>}
            {mine && (
              <p className={`text-sm font-medium ${VERDICT_TONE[verdict([mine.cell]).kind]}`}>
                {fmt(t.yourBrowser, { name: mine.name, v: mine.cell.v, what: verdictText({ ...verdict([mine.cell]), since: undefined }) })}
              </p>
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
              {f.sp && (
                <a href={f.sp} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                  {t.spec} <ExternalLink size={13} aria-hidden="true" />
                </a>
              )}
              {!f.id.startsWith("wf-") && (
                <a href={`https://caniuse.com/${f.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                  caniuse.com <ExternalLink size={13} aria-hidden="true" />
                </a>
              )}
              {f.w && (
                <a href={`https://webstatus.dev/features/${f.w}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                  webstatus.dev <ExternalLink size={13} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          <div className="panel p-0">
            <ul className="divide-y divide-border">
              {rows.map(({ a, list }) => {
                const v = verdict(list);
                const isMe = me?.id === a.id;
                return (
                  <li key={a.id} className={`flex flex-col gap-2 px-4 py-2.5 md:flex-row md:items-center ${isMe ? "bg-brand-primary/5" : ""}`}>
                    <div className="flex min-w-0 items-baseline justify-between gap-2 md:w-60 md:shrink-0 md:flex-col md:items-start md:gap-0">
                      <span className="text-sm font-medium text-text-primary">
                        {a.name}
                        {isMe && <span className="ms-1.5 text-xs font-normal text-brand-primary">{t.you}</span>}
                      </span>
                      <span className={`text-[13px] ${VERDICT_TONE[v.kind]}`}>
                        {verdictText(v)}
                        {v.notes.length > 0 && <sup dir="ltr"> {v.notes.map((n) => `[${n}]`).join("")}</sup>}
                      </span>
                    </div>
                    <div className="flex min-w-0 gap-1 overflow-x-auto pb-0.5" dir="ltr">
                      {strip(list).map((cl) => (
                        <span
                          key={cl.v}
                          title={`${a.name} ${cl.v}: ${cl.raw}`}
                          className={`relative shrink-0 rounded-md border px-1.5 py-0.5 text-center font-mono text-[11px] tabular-nums ${LEVEL_CLASS[cellKey(cl)]} ${cl.era === 0 ? "ring-2 ring-brand-primary/40" : ""} ${cl.era > 0 ? "opacity-70" : ""}`}
                        >
                          {cl.v}
                          {cl.notes.length > 0 && <sup className="ms-0.5">{cl.notes.join(",")}</sup>}
                        </span>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex flex-wrap gap-2 text-xs" aria-label={t.legend}>
            {(["y", "a", "x", "d", "n", "u"] as const).map((k) => (
              <span key={k} className={`rounded-md border px-2 py-0.5 ${LEVEL_CLASS[k]}`}>
                {t[`lg_${k}`]}
              </span>
            ))}
            <span className="rounded-md border border-border px-2 py-0.5 text-text-secondary ring-2 ring-brand-primary/40">{t.lgCurrent}</span>
          </div>

          {(usedNotes.length > 0 || f.nt) && (
            <div className="panel space-y-2 text-[13px] text-text-secondary">
              <h3 className="text-sm font-semibold text-text-primary">{t.notes}</h3>
              {f.nt && <p>{f.nt.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")}</p>}
              <ol className="space-y-1">
                {usedNotes.map((n) =>
                  f.n[n] ? (
                    <li key={n}>
                      <span className="font-mono text-text-tertiary" dir="ltr">
                        [{n}]
                      </span>{" "}
                      {f.n[n].replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")}
                    </li>
                  ) : null,
                )}
              </ol>
            </div>
          )}
        </article>
      )}

      <p className="text-xs text-text-tertiary">
        {fmt(t.attribution, { date: data.updated })}{" "}
        <a href="https://caniuse.com" target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
          caniuse.com
        </a>{" "}
        (CC BY 4.0),{" "}
        <a href="https://github.com/web-platform-dx/web-features" target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
          web-features
        </a>{" "}
        (Apache-2.0).
      </p>
    </div>
  );
}
