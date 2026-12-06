"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AlertCircle, Check as CheckIcon, Copy, ExternalLink, RotateCcw } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Spinner } from "@/components/ui/Spinner";
import { Check, ChipGroup, CopyButton, Disclosure, EmptyState, ErrorText, MiniStats, Segmented, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { HttpError, MANAGERS, bundleSize, bytes, compact, installCmd, isValidName, loadDetail, npmLatestDate, npmTrend, searchRegistry, type Detail, type Hit, type Registry, type Size } from "./_tk-rc-dev/packages";
import { isTyping } from "./_tk-rc-dev/print";

const START: Record<Registry, string> = { npm: "react", pypi: "requests", crates: "serde" };
const MGR_KEY = "package-search:mgr";
const MGR_LABEL: Record<string, string> = { npm: "npm", pnpm: "pnpm", yarn: "yarn", bun: "bun", deno: "deno", pip: "pip", uv: "uv", poetry: "poetry", pipx: "pipx", cargo: "cargo add", toml: "Cargo.toml" };

type Load<T> = { s: "idle" | "loading" | "ok" | "error"; v?: T; err?: string };

function Sparkline({ data, label }: { data: number[]; label: string }) {
  if (data.length < 2) return null;
  const max = Math.max(...data) || 1;
  const w = 260;
  const h = 44;
  const pts = data.map((d, i) => `${((i / (data.length - 1)) * w).toFixed(1)},${(h - 2 - (d / max) * (h - 6)).toFixed(1)}`).join(" ");
  return (
    <figure className="space-y-1">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-11 w-full max-w-[420px] text-brand-primary" role="img" aria-label={label} preserveAspectRatio="none">
        <polygon points={`0,${h} ${pts} ${w},${h}`} className="fill-current opacity-10" />
        <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="text-xs text-text-tertiary">{label}</figcaption>
    </figure>
  );
}

function CmdLine({ text, c, primary }: { text: string; c: ToolProps["c"]; primary?: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-section p-1.5 ps-3">
      <code dir="ltr" className="min-w-0 flex-1 break-all font-mono text-[13px] text-text-primary">
        {text}
      </code>
      <CopyButton text={text} c={c} variant={primary ? "primary" : "secondary"} />
    </div>
  );
}

function VersionRow({ v, date, yanked, tag, cmd, copyLabel, copiedLabel, yankedLabel }: { v: string; date?: string; yanked?: boolean; tag?: string; cmd: string; copyLabel: string; copiedLabel: string; yankedLabel: string }) {
  const [done, setDone] = useState(false);
  return (
    <li className="flex items-center gap-3 py-1.5">
      <code dir="ltr" className={`min-w-0 flex-1 truncate font-mono text-[13px] ${yanked ? "text-text-muted line-through" : "text-text-primary"}`}>
        {v}
      </code>
      {tag && <Badge size="xs">{tag}</Badge>}
      {yanked && (
        <Badge size="xs" variant="error">
          {yankedLabel}
        </Badge>
      )}
      {date && (
        <span className="shrink-0 text-xs tabular-nums text-text-tertiary" dir="ltr">
          {date.slice(0, 10)}
        </span>
      )}
      <IconButton
        size="sm"
        label={done ? copiedLabel : `${copyLabel}: ${cmd}`}
        onClick={() => {
          void copyText(cmd);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }}
      >
        {done ? <CheckIcon size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      </IconButton>
    </li>
  );
}

export default function PackageSearch({ t, c }: ToolProps) {
  const [reg, setReg] = useState<Registry>("npm");
  const [pkg, setPkg] = useState(START.npm);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Load<Hit[]>>({ s: "idle" });
  const [active, setActive] = useState(0);
  const [detail, setDetail] = useState<Load<Detail>>({ s: "idle" });
  const [trend, setTrend] = useState<number[]>([]);
  const [size, setSize] = useState<Load<Size>>({ s: "idle" });
  const [date, setDate] = useState<string | undefined>();
  const [mgr, setMgr] = useState<Record<Registry, string>>({ npm: "npm", pypi: "pip", crates: "cargo" });
  const [dev, setDev] = useState(false);
  const [pre, setPre] = useState(false);
  const [retry, setRetry] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  useUrlState({
    r: {
      value: reg,
      set: (v) => {
        if (!(["npm", "pypi", "crates"] as string[]).includes(v)) return;
        setReg(v as Registry);
        setPkg(START[v as Registry]); // a pkg parameter, read next, overrides this
      },
      default: "npm",
    },
    pkg: { value: pkg, set: setPkg, default: START.npm, maxLen: 214, sticky: true },
  });

  useEffect(() => {
    try {
      const m = JSON.parse(localStorage.getItem(MGR_KEY) ?? "{}");
      setMgr((x) => ({ ...x, ...Object.fromEntries(Object.entries(m).filter(([r, v]) => MANAGERS[r as Registry]?.includes(v as string))) }));
    } catch {}
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !isTyping(e) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const pickMgr = (m: string) =>
    setMgr((x) => {
      const next = { ...x, [reg]: m };
      try {
        localStorage.setItem(MGR_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

  // Search as you type (debounced; crates.io asks for at most one request a second).
  useEffect(() => {
    const query = q.trim();
    if (!query) return setHits({ s: "idle" });
    const ac = new AbortController();
    const id = setTimeout(
      () => {
        setHits((h) => ({ s: "loading", v: h.v }));
        searchRegistry(reg, query, ac.signal).then(
          (v) => {
            setHits({ s: "ok", v });
            setActive(0);
          },
          (e) => !ac.signal.aborted && setHits({ s: "error", err: e instanceof HttpError && e.status === 429 ? t.rateLimited : t.searchError }),
        );
      },
      reg === "crates" ? 600 : 350,
    );
    return () => {
      clearTimeout(id);
      ac.abort();
    };
  }, [q, reg, t.rateLimited, t.searchError]);

  // Package detail, plus npm extras (trend, bundle size, publish date).
  useEffect(() => {
    if (!pkg) return;
    const ac = new AbortController();
    setDetail({ s: "loading" });
    setTrend([]);
    setSize({ s: "idle" });
    setDate(undefined);
    loadDetail(reg, pkg, ac.signal).then(
      (d) => {
        setDetail({ s: "ok", v: d });
        if (reg !== "npm") return;
        npmTrend(d.name, ac.signal).then(setTrend, () => {});
        npmLatestDate(d.name, ac.signal).then(setDate, () => {});
        setSize({ s: "loading" });
        bundleSize(d.name, d.version, ac.signal).then(
          (v) => setSize({ s: "ok", v }),
          () => !ac.signal.aborted && setSize({ s: "error" }),
        );
      },
      (e) => !ac.signal.aborted && setDetail({ s: "error", err: e instanceof HttpError ? (e.status === 404 ? fmt(t.notFound, { name: pkg }) : e.status === 429 ? t.rateLimited : fmt(t.httpError, { n: e.status })) : t.netError }),
    );
    return () => ac.abort();
  }, [reg, pkg, retry, t.notFound, t.rateLimited, t.httpError, t.netError]);

  const open = (name: string) => {
    setPkg(name.trim());
    setQ("");
  };
  const switchReg = (r: Registry) => {
    setReg(r);
    setPkg(START[r]);
    setHits({ s: "idle" });
  };
  const list = hits.v ?? [];
  const onSearchKey = (e: ReactKeyboardEvent) => {
    if (e.key === "ArrowDown" && list.length) {
      e.preventDefault();
      setActive((a) => Math.min(list.length - 1, a + 1));
    } else if (e.key === "ArrowUp" && list.length) {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (list[active] && hits.s === "ok") open(list[active].name);
      else if (isValidName(reg, q)) open(q);
    }
  };
  useEffect(() => {
    document.getElementById(`pkg-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const d = detail.v;
  const dlLabel = (l?: string) => (l === "week" ? t.perWeek : l === "month" ? t.perMonth : t.per90);
  const versions = useMemo(() => (d ? d.versions.filter((v) => pre || !v.pre || v.v === d.version).slice(0, 40) : []), [d, pre]);
  const tagOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const [k, v] of Object.entries(d?.tags ?? {})) if (!m.has(v)) m.set(v, k);
    return m;
  }, [d]);
  const curMgr = mgr[reg];
  const published = d?.published ?? date;

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <Segmented
          label={t.registry}
          value={reg}
          onChange={switchReg}
          options={[
            { value: "npm", label: "npm" },
            { value: "pypi", label: "PyPI" },
            { value: "crates", label: "crates.io" },
          ]}
        />
        <div onKeyDown={onSearchKey}>
          <SearchInput inputRef={searchRef} value={q} onChange={setQ} placeholder={t[`ph_${reg}`]} ariaLabel={t.search} />
        </div>
        {reg === "pypi" && <p className="text-xs text-text-tertiary">{t.pypiSearchNote}</p>}
        {q.trim() && (
          <div role="listbox" aria-label={t.results} aria-busy={hits.s === "loading"} className="max-h-80 overflow-auto rounded-xl border border-border">
            {hits.s === "loading" && !list.length && (
              <p className="flex items-center gap-2 p-3 text-sm text-text-secondary">
                <Spinner size="sm" /> {t.searching}
              </p>
            )}
            {hits.s === "error" && <p className="p-3 text-sm text-semantic-error">{hits.err}</p>}
            {hits.s === "ok" && !list.length && <p className="p-3 text-sm text-text-secondary">{isValidName(reg, q) ? fmt(t.noHitsOpen, { name: q.trim() }) : t.noHits}</p>}
            {list.map((h, i) => (
              <button
                key={h.name}
                id={`pkg-opt-${i}`}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => open(h.name)}
                className={`flex w-full items-start gap-3 border-b border-border px-3 py-2 text-start last:border-b-0 ${i === active ? "bg-brand-primary/10" : "hover:bg-surface-section"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <code dir="ltr" className="truncate font-mono text-[13px] font-semibold text-text-primary">
                      {h.name}
                    </code>
                    {h.version && (
                      <span className="shrink-0 font-mono text-xs text-text-tertiary" dir="ltr">
                        {h.version}
                      </span>
                    )}
                  </span>
                  {h.desc && <span className="block truncate text-[13px] text-text-secondary">{h.desc}</span>}
                </span>
                {h.downloads != null && (
                  <span className="shrink-0 text-xs tabular-nums text-text-tertiary" dir="ltr">
                    {compact(h.downloads)}
                    {dlLabel(h.downloadsLabel)}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {detail.s === "loading" && (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Spinner size="sm" /> {fmt(t.loading, { name: pkg })}
        </p>
      )}
      {detail.s === "error" && (
        <ErrorText
          variant="panel"
          title={detail.err}
          msg={
            <span className="flex flex-wrap items-center gap-2">
              {t.errorHint}
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRetry((r) => r + 1)}>
                <RotateCcw size={15} aria-hidden="true" />
                {t.retry}
              </Button>
            </span>
          }
        />
      )}
      {!pkg && <EmptyState title={t.empty} />}

      {d && detail.s === "ok" && (
        <article className="space-y-4" aria-live="polite">
          <div className="space-y-1">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="break-all font-mono text-xl font-semibold text-text-primary" dir="ltr">
                {d.name}
              </h2>
              <Badge size="md" variant="brand">
                <span dir="ltr">{d.version}</span>
              </Badge>
            </div>
            {d.desc && <p className="text-sm text-text-secondary">{d.desc}</p>}
            {d.deprecated && (
              <p className="flex items-start gap-1.5 text-sm text-semantic-warning">
                <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                {fmt(t.deprecated, { why: d.deprecated })}
              </p>
            )}
          </div>

          <MiniStats
            items={[
              [t.published, published ? <span dir="ltr">{published.slice(0, 10)}</span> : "-"],
              [t.license, d.license || t.noLicense],
              [d.registry === "crates" ? t.recentDl : d.registry === "pypi" ? t.monthDl : t.weekDl, <span key="dl" dir="ltr">{compact(d.downloads)}</span>, d.registry === "crates" ? fmt(t.totalDl, { n: compact(d.totalDownloads) }) : d.registry === "pypi" && d.downloads == null ? t.pypiNoDl : undefined],
              d.registry === "npm" ? [t.deps, String(d.deps ?? 0)] : [t.requires, d.requires ?? "-"],
            ]}
          />

          {d.registry === "npm" && (
            <div className="panel grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="mb-1 text-sm font-medium text-text-primary">{t.bundle}</h3>
                {size.s === "loading" && (
                  <p className="flex items-center gap-2 text-sm text-text-secondary">
                    <Spinner size="sm" /> {t.sizing}
                  </p>
                )}
                {size.s === "error" && <p className="text-sm text-text-secondary">{t.sizeError}</p>}
                {size.s === "ok" && size.v && (
                  <div className="space-y-1">
                    <p className="text-2xl font-semibold tabular-nums text-text-primary" dir="ltr">
                      {bytes(size.v.gzip)} <span className="text-sm font-normal text-text-secondary">gzip</span>
                    </p>
                    <p className="text-[13px] text-text-secondary">{fmt(t.sizeLine, { min: bytes(size.v.size), deps: size.v.deps })}</p>
                    {size.v.treeShakeable && (
                      <Badge size="xs" variant="success">
                        {t.treeShake}
                      </Badge>
                    )}
                  </div>
                )}
                <a href={`https://bundlephobia.com/package/${d.name}@${d.version}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-brand-primary hover:underline">
                  bundlephobia <ExternalLink size={12} aria-hidden="true" />
                </a>
              </div>
              <div className="min-w-0">
                <h3 className="mb-1 text-sm font-medium text-text-primary">{t.trend}</h3>
                {trend.length ? <Sparkline data={trend} label={fmt(t.trendCaption, { min: compact(Math.min(...trend)), max: compact(Math.max(...trend)) })} /> : <p className="text-sm text-text-tertiary">-</p>}
              </div>
            </div>
          )}

          <div className="panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ChipGroup label={t.install} showLabel="inline" size="sm" value={curMgr} onChange={(v: string) => pickMgr(v)} options={MANAGERS[reg].map((m) => ({ value: m, label: MGR_LABEL[m], dir: "ltr" as const }))} />
              {curMgr !== "pipx" && curMgr !== "pip" && curMgr !== "toml" && <Check label={t.dev} v={dev} set={setDev} />}
            </div>
            <CmdLine text={installCmd(reg, curMgr, d.name, curMgr === "toml" ? d.version : undefined, dev && curMgr !== "pip")} c={c} primary />
          </div>

          <Disclosure summary={fmt(t.versions, { n: d.versions.length })}>
            <div className="space-y-2">
              <Check label={t.showPre} v={pre} set={setPre} />
              <ul className="max-h-96 divide-y divide-border overflow-auto pe-1">
                {versions.map((v) => (
                  <VersionRow key={v.v} v={v.v} date={v.date} yanked={v.yanked} tag={tagOf.get(v.v)} cmd={installCmd(reg, curMgr, d.name, v.v, dev && curMgr !== "pip")} copyLabel={c.copy} copiedLabel={c.copied} yankedLabel={t.yanked} />
                ))}
              </ul>
              {d.versions.length > versions.length && <p className="text-xs text-text-tertiary">{fmt(t.moreVersions, { n: d.versions.length - versions.length })}</p>}
            </div>
          </Disclosure>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            {d.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                {t[`link_${l.label}`] ?? l.label} <ExternalLink size={13} aria-hidden="true" />
              </a>
            ))}
          </div>
        </article>
      )}
      <p className="text-xs text-text-tertiary">{t[`privacy_${reg}`]}</p>
    </div>
  );
}
