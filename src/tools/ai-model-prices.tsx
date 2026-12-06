"use client";
// AI model catalogue and price compare: every OpenRouter model, filtered and sorted locally, with a workload cost
// calculator (cache share, long-context tiers), side-by-side compare and per-provider prices.
// Research and spec: memory/discovery/tool-research/ai-model-prices.md.
import { Fragment, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { ArrowDown, ArrowUp, ChevronRight, Close, Download, ExternalLink, RotateCw, Search } from "@/components/icons";
import { pageIntlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ChipGroup, CopyButton, ErrorText, MoreOptions, Presets, download, fmt, usePresets, useUrlState, type ToolProps } from "./kit";
import { getJson, loadLocal, netKind, saveLocal, type NetErrorKind } from "./_tk-rc-life/net";
import { toCsv } from "./_tk-rc-life/wayback";
import { MODELS_URL, compare, cost, endpointsUrl, estimateTokens, matches, modelPage, slim, supports, tokens, usd, type Model, type RawModel, type SortKey, type Usage } from "./_tk-rc-life/models";

const CACHE_KEY = "nifkit:models:v1";
const FRESH = 60 * 60_000;
const PAGE = 100;
const MAX_CMP = 4;
const CACHE_CHIPS = [0, 25, 50, 75, 90] as const;
const IN_MODS = ["image", "audio", "video", "file"] as const;
const OUT_MODS = ["text", "image", "audio", "speech", "transcription", "embeddings", "rerank"] as const;
const SORTS: SortKey[] = ["name", "provider", "in", "out", "context", "created", "cost"];
type Caps = "tools" | "reasoning" | "structured";
type Endpoint = { provider_name?: string; quantization?: string; context_length?: number; uptime_last_1d?: number | null; pricing?: { prompt?: string; completion?: string } };

export default function AiModelPrices({ t, c }: ToolProps) {
  const [models, setModels] = useState<Model[] | null>(null);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [err, setErr] = useState<NetErrorKind | null>(null);
  const [nonce, setNonce] = useState(0);
  const [q, setQ] = useState("");
  const [prov, setProv] = useState("");
  const [inMod, setInMod] = useState("");
  const [outMod, setOutMod] = useState("text");
  const [caps, setCaps] = useState<Caps[]>([]);
  const [open, setOpen] = useState(false);
  const [free, setFree] = useState(false);
  const [routers, setRouters] = useState(false);
  const [sort, setSort] = useState<SortKey>("created");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [inTok, setInTok] = useState(1500);
  const [outTok, setOutTok] = useState(400);
  const [cache, setCache] = useState(0);
  const [req, setReq] = useState(30000);
  const [cmp, setCmp] = useState<string[]>([]);
  const [limit, setLimit] = useState(PAGE);
  const [expanded, setExpanded] = useState("");
  const [eps, setEps] = useState<Record<string, Endpoint[] | NetErrorKind | "loading">>({});
  const [sampleText, setSampleText] = useState("");

  useUrlState({
    q: { value: q, default: "", maxLen: 100, set: setQ },
    prov: { value: prov, default: "", maxLen: 60, set: setProv },
    out: { value: outMod, default: "text", set: (v: string) => (OUT_MODS as readonly string[]).includes(v) || v === "" ? setOutMod(v) : undefined },
    sort: { value: sort, default: "created", set: (v: string) => SORTS.includes(v as SortKey) && setSort(v as SortKey) },
    dir: { value: dir, default: "desc", set: (v: string) => (v === "asc" || v === "desc") && setDir(v) },
    tin: { value: String(inTok), default: "1500", set: (v: string) => Number(v) >= 0 && setInTok(Math.round(Number(v))) },
    tout: { value: String(outTok), default: "400", set: (v: string) => Number(v) >= 0 && setOutTok(Math.round(Number(v))) },
    cache: { value: String(cache), default: "0", set: (v: string) => Number(v) >= 0 && Number(v) <= 100 && setCache(Number(v)) },
    req: { value: String(req), default: "30000", set: (v: string) => Number(v) >= 0 && setReq(Math.round(Number(v))) },
    cmp: { value: cmp.join(","), default: "", maxLen: 400, set: (v: string) => setCmp(v.split(",").filter(Boolean).slice(0, MAX_CMP)) },
  });

  const presets = usePresets<{ inTok: number; outTok: number; cache: number; req: number }>(
    [
      { id: "chat", label: t.pChat, hint: t.pChatHint, values: { inTok: 1500, outTok: 400, cache: 0, req: 30000 } },
      { id: "rag", label: t.pRag, hint: t.pRagHint, values: { inTok: 6000, outTok: 500, cache: 0, req: 10000 } },
      { id: "summary", label: t.pSummary, hint: t.pSummaryHint, values: { inTok: 60000, outTok: 1500, cache: 0, req: 1000 } },
      { id: "agent", label: t.pAgent, hint: t.pAgentHint, values: { inTok: 25000, outTok: 1500, cache: 75, req: 50000 } },
      { id: "classify", label: t.pClassify, hint: t.pClassifyHint, values: { inTok: 400, outTok: 5, cache: 0, req: 1000000 } },
      { id: "long", label: t.pLong, hint: t.pLongHint, values: { inTok: 300000, outTok: 2000, cache: 0, req: 300 } },
    ],
    { inTok: [inTok, setInTok], outTok: [outTok, setOutTok], cache: [cache, setCache], req: [req, setReq] },
  );

  useEffect(() => {
    const hit = loadLocal<{ at: number; list: Model[] } | null>(CACHE_KEY, null);
    if (hit?.list?.length && !nonce) {
      setModels(hit.list);
      setFetchedAt(hit.at);
      if (Date.now() - hit.at < FRESH) return;
    }
    const ctl = new AbortController();
    setErr(null);
    getJson<{ data?: RawModel[] }>(MODELS_URL, { signal: ctl.signal, timeout: 30_000, ttl: nonce ? 0 : FRESH }).then(
      (r) => {
        const list = (r.data ?? []).map(slim).filter((m): m is Model => !!m).map((m) => ({ ...m, description: m.description.slice(0, 600) }));
        if (!list.length) return setErr("http");
        const at = Date.now();
        setModels(list);
        setFetchedAt(at);
        saveLocal(CACHE_KEY, { at, list });
      },
      (e: unknown) => netKind(e) !== "abort" && setErr(netKind(e)),
    );
    return () => ctl.abort();
  }, [nonce]);

  const usage: Usage = { inTok, outTok, cachedPct: cache, requests: req };
  const loc = pageIntlLocale();
  const n0 = (n: number) => new Intl.NumberFormat(loc).format(n);
  const m$ = (v: number | null) => (v === null ? "-" : v === 0 ? t.free : usd(v, loc));

  const providers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of models ?? []) counts.set(m.provider, (counts.get(m.provider) ?? 0) + 1);
    return [...counts].sort((a, b) => a[0].localeCompare(b[0]));
  }, [models]);

  const rows = useMemo(() => {
    if (!models) return [];
    const list = models.filter(
      (m) =>
        (routers || !m.varies) &&
        (!prov || m.provider === prov) &&
        (!inMod || m.inMod.includes(inMod)) &&
        (!outMod || m.outMod.includes(outMod)) &&
        caps.every((k) => supports(m, k)) &&
        (!open || m.open) &&
        (!free || m.free) &&
        matches(m, q),
    );
    const s = dir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      const v = compare(a, b, sort, usage);
      if (Number.isNaN(v) || v === 0) return a.name.localeCompare(b.name);
      if (!Number.isFinite(v)) return v > 0 ? 1 : -1; // unknown prices stay last both ways
      return v * s;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [models, routers, prov, inMod, outMod, caps, open, free, q, sort, dir, inTok, outTok, cache, req]);

  useEffect(() => setLimit(PAGE), [rows.length, sort, dir]);

  const toggleSort = (k: SortKey) => {
    if (k === sort) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSort(k);
      setDir(k === "name" || k === "provider" || k === "in" || k === "out" || k === "cost" ? "asc" : "desc");
    }
  };
  const toggleCmp = (id: string) => setCmp((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length >= MAX_CMP ? l : [...l, id]));

  const loadEndpoints = (id: string) => {
    if (eps[id] && eps[id] !== "network" && eps[id] !== "timeout") return;
    setEps((e) => ({ ...e, [id]: "loading" }));
    getJson<{ data?: { endpoints?: Endpoint[] } }>(endpointsUrl(id), { timeout: 20_000 }).then(
      (r) => setEps((e) => ({ ...e, [id]: r.data?.endpoints ?? [] })),
      (x: unknown) => setEps((e) => ({ ...e, [id]: netKind(x) })),
    );
  };

  const errMsg = (k: NetErrorKind) => (k === "offline" ? t.offline : k === "ratelimit" ? t.rateLimited : k === "timeout" ? t.timeout : t.failed);
  const date = (s: number) => (s ? new Intl.DateTimeFormat(loc, { dateStyle: "medium" }).format(new Date(s * 1000)) : "-");
  const picked = (models ?? []).filter((m) => cmp.includes(m.id));
  const pickedCosts = picked.map((m) => cost(m, usage)?.one ?? null);
  const cheapest = Math.min(...pickedCosts.filter((v): v is number => v !== null && v > 0));

  const csv = () =>
    toCsv([
      ["id", "name", "provider", "context", "max_output", "input_usd_per_m", "output_usd_per_m", "cache_read_usd_per_m", "cost_per_request_usd", "cost_per_month_usd", "added", "knowledge_cutoff"],
      ...rows.map((m) => {
        const k = cost(m, usage);
        return [m.id, m.name, m.provider, String(m.context ?? ""), String(m.maxOut ?? ""), m.varies ? "varies" : String(m.price.in ?? ""), m.varies ? "varies" : String(m.price.out ?? ""), String(m.price.cacheRead ?? ""), k ? k.one.toFixed(8) : "", k ? k.total.toFixed(4) : "", m.created ? new Date(m.created * 1000).toISOString().slice(0, 10) : "", m.cutoff ?? ""];
      }),
    ]);

  const head = (k: SortKey, label: string, cls = "") => (
    <th scope="col" className={cn("px-3 py-2 font-medium", cls)} aria-sort={sort === k ? (dir === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => toggleSort(k)} className={cn("inline-flex items-center gap-1 rounded hover:text-text-primary focus-visible:outline-2 focus-visible:outline-brand-primary", sort === k && "text-text-primary")}>
        {label}
        {sort === k && (dir === "asc" ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />)}
      </button>
    </th>
  );

  const capBadges = (m: Model) => (
    <span className="flex flex-wrap gap-1">
      {supports(m, "vision") && <Badge size="xs">{t.capVision}</Badge>}
      {supports(m, "tools") && <Badge size="xs">{t.capTools}</Badge>}
      {supports(m, "reasoning") && <Badge size="xs">{t.capReasoning}</Badge>}
      {supports(m, "structured") && <Badge size="xs">{t.capStructured}</Badge>}
      {m.open && <Badge size="xs" variant="info">{t.capOpen}</Badge>}
      {m.free && <Badge size="xs" variant="success">{t.free}</Badge>}
      {m.expires && <Badge size="xs" variant="warning">{fmt(t.expires, { date: m.expires })}</Badge>}
    </span>
  );

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-labelledby="amp-work">
        <h2 id="amp-work" className="font-semibold text-text-primary">
          {t.workload}
        </h2>
        <Presets ctl={presets} c={c} />
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label={t.inTokens} value={inTok} onChange={(v) => setInTok(Math.max(0, Math.round(v ?? 0)))} min={0} step={100} />
          <NumberField label={t.outTokens} value={outTok} onChange={(v) => setOutTok(Math.max(0, Math.round(v ?? 0)))} min={0} step={100} />
          <NumberField label={t.requests} value={req} onChange={(v) => setReq(Math.max(0, Math.round(v ?? 0)))} min={0} step={1000} />
        </div>
        <ChipGroup label={t.cached} showLabel="inline" value={cache} onChange={setCache} size="sm" options={CACHE_CHIPS.map((p) => ({ value: p, label: `${p}%`, dir: "ltr" as const }))} />
        <MoreOptions c={c} more={t.estimate} fewer={t.estimateHide}>
          <div className="space-y-2">
            <Textarea label={t.estimateLabel} value={sampleText} onChange={(e) => setSampleText(e.target.value)} rows={4} />
            {sampleText && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="me-auto text-text-secondary">{fmt(t.estimateResult, { n: n0(estimateTokens(sampleText)) })}</span>
                <Button size="sm" variant="secondary" onClick={() => setInTok(estimateTokens(sampleText))}>
                  {t.useAsInput}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setOutTok(estimateTokens(sampleText))}>
                  {t.useAsOutput}
                </Button>
              </div>
            )}
          </div>
        </MoreOptions>
      </section>

      {picked.length > 0 && (
        <section className="panel space-y-3" aria-labelledby="amp-cmp">
          <div className="flex items-center gap-2">
            <h2 id="amp-cmp" className="me-auto font-semibold text-text-primary">
              {fmt(t.compareTitle, { n: picked.length, max: MAX_CMP })}
            </h2>
            <Button size="sm" variant="ghost" onClick={() => setCmp([])}>
              {t.clear}
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {picked.map((m, i) => {
              const k = cost(m, usage);
              return (
                <div key={m.id} className="space-y-2 rounded-xl border border-border bg-surface-section p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-text-primary">{m.name}</p>
                      <p className="truncate font-mono text-[11px] text-text-tertiary" dir="ltr">
                        {m.id}
                      </p>
                    </div>
                    <IconButton label={fmt(t.removeCmp, { name: m.name })} size="sm" onClick={() => toggleCmp(m.id)}>
                      <Close size={14} />
                    </IconButton>
                  </div>
                  <p className="text-2xl font-semibold tabular-nums text-text-primary">{k ? usd(k.total, loc) : t.varies}</p>
                  <p className="text-xs text-text-secondary">
                    {k ? fmt(t.perMonthLine, { one: usd(k.one, loc), n: n0(req) }) : t.noTokenPrice}
                    {k?.long ? ` · ${t.longTier}` : ""}
                  </p>
                  {pickedCosts[i] !== null && Number.isFinite(cheapest) && (
                    <Badge size="xs" variant={pickedCosts[i] === cheapest ? "success" : "default"}>
                      {pickedCosts[i] === cheapest ? t.cheapest : fmt(t.times, { x: (pickedCosts[i]! / cheapest).toFixed(1) })}
                    </Badge>
                  )}
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                    <dt className="text-text-tertiary">{t.colIn}</dt>
                    <dd className="tabular-nums">{m$(m.price.in)}</dd>
                    <dt className="text-text-tertiary">{t.colOut}</dt>
                    <dd className="tabular-nums">{m$(m.price.out)}</dd>
                    <dt className="text-text-tertiary">{t.colContext}</dt>
                    <dd className="tabular-nums" dir="ltr">{tokens(m.context) || "-"}</dd>
                    <dt className="text-text-tertiary">{t.maxOut}</dt>
                    <dd className="tabular-nums" dir="ltr">{tokens(m.maxOut) || "-"}</dd>
                    <dt className="text-text-tertiary">{t.cutoff}</dt>
                    <dd>{m.cutoff ?? "-"}</dd>
                  </dl>
                  {capBadges(m)}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="panel space-y-3" aria-label={t.filters}>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
          <Input label={t.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPlaceholder} spellCheck={false} />
          <Select label={t.provider} value={prov} onChange={setProv} searchable options={[{ value: "", label: t.allProviders }, ...providers.map(([p, n]) => ({ value: p, label: `${p} (${n})` }))]} />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <ChipGroup label={t.output} showLabel="inline" value={outMod} onChange={setOutMod} size="sm" options={[{ value: "", label: t.any }, ...OUT_MODS.map((m) => ({ value: m, label: t[`mod_${m}`] }))]} />
          <ChipGroup label={t.input} showLabel="inline" value={inMod} onChange={setInMod} size="sm" options={[{ value: "", label: t.any }, ...IN_MODS.map((m) => ({ value: m, label: t[`mod_${m}`] }))]} />
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {(["tools", "reasoning", "structured"] as const).map((k) => (
            <Switch key={k} size="sm" checked={caps.includes(k)} onChange={(on) => setCaps((l) => (on ? [...l, k] : l.filter((x) => x !== k)))} label={t[`cap_${k}`]} />
          ))}
          <Switch size="sm" checked={open} onChange={setOpen} label={t.openOnly} />
          <Switch size="sm" checked={free} onChange={setFree} label={t.freeOnly} />
          <Switch size="sm" checked={routers} onChange={setRouters} label={t.showRouters} />
        </div>
      </section>

      {!models ? (
        err ? (
          <div className="panel space-y-3">
            <ErrorText msg={errMsg(err)} />
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setNonce((n) => n + 1)}>
              <RotateCw size={14} aria-hidden="true" />
              {t.retry}
            </Button>
          </div>
        ) : (
          <div className="panel flex justify-center py-10">
            <Spinner label={t.loading} />
          </div>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="me-auto text-sm text-text-secondary" aria-live="polite">
              {fmt(t.count, { n: n0(rows.length), total: n0(models.length) })}
              {fetchedAt ? ` · ${fmt(t.updated, { time: new Intl.DateTimeFormat(loc, { timeStyle: "short", dateStyle: Date.now() - fetchedAt > 864e5 ? "short" : undefined }).format(fetchedAt) })}` : ""}
            </span>
            {err && <span className="text-xs text-semantic-error">{t.staleNote}</span>}
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setNonce((n) => n + 1)}>
              <RotateCw size={14} aria-hidden="true" />
              {t.refresh}
            </Button>
            <Button size="sm" variant="secondary" className="gap-1.5" disabled={!rows.length} onClick={() => download(csv(), "ai-model-prices.csv", "text/csv")}>
              <Download size={14} aria-hidden="true" />
              CSV
            </Button>
          </div>

          {!rows.length ? (
            <div className="panel space-y-2 text-center">
              <Search size={20} className="mx-auto text-text-tertiary" aria-hidden="true" />
              <p className="text-sm text-text-secondary">{t.noMatch}</p>
            </div>
          ) : (
            <div className="panel overflow-x-auto p-0">
              <table className="w-full min-w-[46rem] text-sm">
                <thead className="border-b border-border text-start text-xs text-text-secondary">
                  <tr>
                    <th scope="col" className="w-10 px-3 py-2">
                      <span className="sr-only">{t.compare}</span>
                    </th>
                    {head("name", t.colModel, "text-start")}
                    {head("context", t.colContext, "text-end")}
                    {head("in", t.colIn, "text-end")}
                    {head("out", t.colOut, "text-end")}
                    <th scope="col" className="px-3 py-2 text-end font-medium">
                      {t.colCache}
                    </th>
                    {head("cost", t.colCost, "text-end")}
                    {head("created", t.colAdded, "text-end")}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, limit).map((m) => {
                    const k = cost(m, usage);
                    const isOpen = expanded === m.id;
                    const ep = eps[m.id];
                    return (
                      <Fragment key={m.id}>
                        <tr className={cn("border-b border-border", cmp.includes(m.id) && "bg-brand-primary/5")}>
                          <td className="px-3 py-2 align-top">
                            <Checkbox checked={cmp.includes(m.id)} onChange={() => toggleCmp(m.id)} disabled={!cmp.includes(m.id) && cmp.length >= MAX_CMP} aria-label={fmt(t.addCmp, { name: m.name })} />
                          </td>
                          <td className="max-w-[18rem] px-3 py-2 align-top">
                            <button type="button" className="flex w-full items-start gap-1 text-start" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? "" : m.id)}>
                              <ChevronRight size={14} className={cn("mt-1 shrink-0 text-text-tertiary transition-transform rtl:-scale-x-100", isOpen && "rotate-90 rtl:scale-x-100")} aria-hidden="true" />
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-text-primary">{m.name}</span>
                                <span className="block truncate font-mono text-[11px] text-text-tertiary" dir="ltr">
                                  {m.id}
                                </span>
                              </span>
                            </button>
                          </td>
                          <td className="px-3 py-2 text-end align-top tabular-nums" dir="ltr">
                            {tokens(m.context) || "-"}
                          </td>
                          <td className="px-3 py-2 text-end align-top tabular-nums">{m.varies ? t.varies : m$(m.price.in)}</td>
                          <td className="px-3 py-2 text-end align-top tabular-nums">{m.varies ? t.varies : m$(m.price.out)}</td>
                          <td className="px-3 py-2 text-end align-top tabular-nums text-text-secondary">{m.price.cacheRead === null ? "-" : m$(m.price.cacheRead)}</td>
                          <td className="px-3 py-2 text-end align-top tabular-nums">
                            {k ? (
                              <>
                                <span className="block font-semibold text-text-primary">{usd(k.total, loc)}</span>
                                <span className="block text-[11px] text-text-tertiary">
                                  {fmt(t.perReq, { v: usd(k.one, loc) })}
                                  {k.long ? " *" : ""}
                                </span>
                              </>
                            ) : (
                              <span className="text-text-tertiary">-</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-end align-top text-xs text-text-secondary">{date(m.created)}</td>
                        </tr>
                        {isOpen && (
                          <tr className="border-b border-border bg-surface-section">
                            <td />
                            <td colSpan={7} className="space-y-3 px-3 py-3">
                              {capBadges(m)}
                              {m.description && <p className="max-w-prose text-sm text-text-secondary">{m.description}</p>}
                              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_1fr_auto_1fr]">
                                <dt className="text-text-tertiary">{t.maxOut}</dt>
                                <dd dir="ltr">{tokens(m.maxOut) || "-"}</dd>
                                <dt className="text-text-tertiary">{t.cutoff}</dt>
                                <dd>{m.cutoff ?? "-"}</dd>
                                <dt className="text-text-tertiary">{t.modalities}</dt>
                                <dd>
                                  {m.inMod.join(", ")} → {m.outMod.join(", ")}
                                </dd>
                                <dt className="text-text-tertiary">{t.cacheWrite}</dt>
                                <dd>{m$(m.price.cacheWrite)}</dd>
                                {m.price.image !== null && m.price.image > 0 && (
                                  <>
                                    <dt className="text-text-tertiary">{t.imagePrice}</dt>
                                    <dd>{usd(m.price.image, loc)}</dd>
                                  </>
                                )}
                                {m.price.webSearch !== null && m.price.webSearch > 0 && (
                                  <>
                                    <dt className="text-text-tertiary">{t.webSearch}</dt>
                                    <dd>{usd(m.price.webSearch, loc)}</dd>
                                  </>
                                )}
                              </dl>
                              {m.tiers.map((tier) => (
                                <p key={tier.minPrompt} className="text-xs text-text-secondary">
                                  {fmt(t.tierNote, { n: tokens(tier.minPrompt), in: m$(tier.price.in), out: m$(tier.price.out) })}
                                </p>
                              ))}
                              <div className="flex flex-wrap items-center gap-2">
                                <CopyButton text={m.id} c={c} label={t.copyId} />
                                <Button size="sm" variant="secondary" onClick={() => loadEndpoints(m.id)} disabled={ep === "loading"}>
                                  {ep === "loading" ? <Spinner size="sm" label={t.loading} /> : t.providers}
                                </Button>
                                <a href={modelPage(m.id)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-brand-primary hover:underline">
                                  {t.onOpenRouter}
                                  <ExternalLink size={12} aria-hidden="true" />
                                </a>
                              </div>
                              {Array.isArray(ep) &&
                                (ep.length ? (
                                  <table className="w-full max-w-2xl text-xs">
                                    <thead className="text-text-tertiary">
                                      <tr>
                                        <th scope="col" className="py-1 pe-3 text-start font-medium">{t.provider}</th>
                                        <th scope="col" className="py-1 pe-3 text-end font-medium">{t.colIn}</th>
                                        <th scope="col" className="py-1 pe-3 text-end font-medium">{t.colOut}</th>
                                        <th scope="col" className="py-1 pe-3 text-end font-medium">{t.colContext}</th>
                                        <th scope="col" className="py-1 pe-3 text-start font-medium">{t.quant}</th>
                                        <th scope="col" className="py-1 text-end font-medium">{t.uptime}</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {ep.map((e, i) => (
                                        <tr key={i} className="border-t border-border">
                                          <td className="py-1 pe-3">{e.provider_name ?? "-"}</td>
                                          <td className="py-1 pe-3 text-end tabular-nums">{m$(e.pricing?.prompt ? Math.round(Number(e.pricing.prompt) * 1e12) / 1e6 : null)}</td>
                                          <td className="py-1 pe-3 text-end tabular-nums">{m$(e.pricing?.completion ? Math.round(Number(e.pricing.completion) * 1e12) / 1e6 : null)}</td>
                                          <td className="py-1 pe-3 text-end tabular-nums" dir="ltr">{tokens(e.context_length ?? null) || "-"}</td>
                                          <td className="py-1 pe-3">{e.quantization && e.quantization !== "unknown" ? e.quantization : "-"}</td>
                                          <td className="py-1 text-end tabular-nums">{typeof e.uptime_last_1d === "number" ? `${e.uptime_last_1d.toFixed(1)}%` : "-"}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                ) : (
                                  <p className="text-xs text-text-tertiary">{t.noProviders}</p>
                                ))}
                              {typeof ep === "string" && ep !== "loading" && <ErrorText msg={errMsg(ep)} />}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > limit && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>
                {fmt(t.showMore, { n: n0(Math.min(PAGE, rows.length - limit)) })}
              </Button>
            </div>
          )}
          <p className="text-xs text-text-tertiary">{t.notes}</p>
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.credit}</p>
    </div>
  );
}
