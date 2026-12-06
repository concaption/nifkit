"use client";
// Favicon grabber: a site's icon in any size and format, on light and dark, single or a list (zip).
// Research and spec: memory/discovery/tool-research/favicon-grabber.md. icon.horse has CORS on API and images.
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { Download, ExternalLink, Search } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, ColorField, CopyButton, EmptyState, ErrorText, ProgressBar, Segmented, copyText, download, fmt, useUrlState, type ToolProps } from "./kit";
import { getJson, netKind, NetError, type NetErrorKind } from "./_tk-rc-life/net";
import { pool, toCsv } from "./_tk-rc-life/wayback";
import { BATCH, FORMATS, SIZES, apiUrl, blobToDataUri, chunks, fileName, iconUrl, linkTag, mimeOf, pageUrl, parseHit, target, type Format, type Hit, type IconOpts, type Size } from "./_tk-rc-life/favicons";

type Mode = "single" | "bulk";
type Target = NonNullable<ReturnType<typeof target>>;
type Row = { input: string; t: Target | null; hit?: Hit; err?: NetErrorKind };
const SAMPLE = "github.com";
const BULK_SAMPLE = "github.com\nhttps://www.figma.com/files\nstripe.com\nnotion\nme@linear.app\nthis-site-has-no-icon-81273.com\nnot a domain";
const MAX_BULK = 50;
const PADS = [0, 4, 8, 16, 32] as const;

const lookup = async (qs: string[], signal?: AbortSignal) => {
  const r = await getJson<{ results?: unknown[] }>(apiUrl(qs), { signal, timeout: 20_000, ttl: 60 * 60_000 });
  if (!Array.isArray(r.results)) throw new NetError("http");
  return r.results.map((x) => parseHit(x as Parameters<typeof parseHit>[0]));
};

async function fetchIcon(url: string, signal?: AbortSignal) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new NetError("offline");
  let r: Response;
  try {
    r = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  } catch {
    throw new NetError(signal?.aborted ? "abort" : "network");
  }
  if (r.status === 404) throw new NetError("notfound", 404);
  if (r.status === 429) throw new NetError("ratelimit", 429);
  if (!r.ok) throw new NetError("http", r.status);
  return r.blob();
}

export default function FaviconGrabber({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("single");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState<Target | null>(null);
  const [hit, setHit] = useState<Hit | null>(null);
  const [err, setErr] = useState<NetErrorKind | null>(null);
  const [size, setSize] = useState<Size>(64);
  const [format, setFormat] = useState<Format>("png");
  const [trim, setTrim] = useState(false);
  const [pad, setPad] = useState(0);
  const [useBg, setUseBg] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [imgFailed, setImgFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const [flash, setFlash] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [zipDone, setZipDone] = useState<number | null>(null);
  const bulkCtl = useRef<AbortController | null>(null);

  useUrlState({
    q: { value: query?.q ?? "", default: "", maxLen: 300, set: (v: string) => { const tg = target(v); setInput(v); if (tg) setQuery(tg); } },
    mode: { value: mode, default: "single", set: (v: string) => { if (v === "single" || v === "bulk") setMode(v); } },
    size: { value: String(size), default: "64", set: (v: string) => { const n = Number(v) as Size; if (SIZES.includes(n)) setSize(n); } },
    fmt: { value: format, default: "png", set: (v: string) => { if ((FORMATS as readonly string[]).includes(v)) setFormat(v as Format); } },
  });

  const opts: IconOpts = { size, format, trim, pad, bg: useBg ? bg : null };
  const raster = format === "png" || format === "webp";
  const parsed = target(input);

  useEffect(() => {
    if (!query) return;
    const ctl = new AbortController();
    setHit(null);
    setErr(null);
    lookup([query.q], ctl.signal).then(
      (r) => setHit(r[0] ?? null),
      (e: unknown) => netKind(e) !== "abort" && setErr(netKind(e)),
    );
    return () => ctl.abort();
  }, [query]);
  useEffect(() => setImgFailed(false), [query, size, format, trim, pad, useBg, bg]);
  useEffect(() => () => bulkCtl.current?.abort(), []);

  const done = (id: string) => {
    setFlash(id);
    window.setTimeout(() => setFlash((f) => (f === id ? "" : f)), 1300);
  };
  const errMsg = (k: NetErrorKind) => (k === "offline" ? t.offline : k === "ratelimit" ? t.rateLimited : k === "timeout" ? t.timeout : t.failed);

  const grab = async (kind: "file" | "data") => {
    if (!query) return;
    setBusy(kind);
    setErr(null);
    try {
      const blob = await fetchIcon(iconUrl(query, opts));
      if (kind === "file") download(blob, fileName(query.q, opts), mimeOf(format));
      else {
        await copyText(await blobToDataUri(blob));
        done("data");
      }
    } catch (e) {
      setErr(netKind(e) === "notfound" ? null : netKind(e));
      if (netKind(e) === "notfound") setImgFailed(true);
    } finally {
      setBusy("");
    }
  };

  const runBulk = async () => {
    bulkCtl.current?.abort();
    const ctl = new AbortController();
    bulkCtl.current = ctl;
    setZipDone(null);
    const lines = [...new Set(bulkText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))].slice(0, MAX_BULK);
    const out: Row[] = lines.map((l) => ({ input: l, t: target(l) }));
    setRows([...out]);
    setBulkBusy(true);
    const idx = out.map((r, i) => (r.t ? i : -1)).filter((i) => i >= 0);
    for (const part of chunks(idx, BATCH)) {
      if (ctl.signal.aborted) return;
      try {
        const res = await lookup(part.map((i) => out[i].t!.q), ctl.signal);
        part.forEach((i, k) => (out[i] = { ...out[i], hit: res[k] ?? parseHit({ query: out[i].t!.q, fallback: true }) }));
      } catch (e) {
        if (netKind(e) === "abort") return;
        part.forEach((i) => (out[i] = { ...out[i], err: netKind(e) }));
      }
      setRows([...out]);
    }
    if (!ctl.signal.aborted) setBulkBusy(false);
  };

  const found = rows.filter((r) => r.hit?.found);
  const zip = async () => {
    bulkCtl.current?.abort();
    const ctl = new AbortController();
    bulkCtl.current = ctl;
    setBulkBusy(true);
    setZipDone(0);
    try {
      const JSZip = (await import("jszip")).default;
      const z = new JSZip();
      let n = 0;
      await pool(
        found,
        4,
        (r) => fetchIcon(iconUrl(r.t!, opts), ctl.signal).catch(() => null),
        (i, b) => {
          if (b) z.file(fileName(found[i].t!.q, opts), b);
          setZipDone(++n);
        },
        ctl.signal,
      );
      if (ctl.signal.aborted) return;
      download(await z.generateAsync({ type: "blob" }), `favicons-${raster ? size : format}.zip`, "application/zip");
    } finally {
      if (!ctl.signal.aborted) setBulkBusy(false);
      setZipDone(null);
    }
  };
  const csv = () =>
    toCsv([
      ["input", "hostname", "name", "status", "confidence", "icon_url"],
      ...rows.map((r) => [r.input, r.hit?.hostname ?? r.t?.q ?? "", r.hit?.name ?? "", !r.t ? "invalid" : r.err ? "error" : !r.hit ? "pending" : r.hit.found ? "found" : "no icon", r.hit?.found ? r.hit.confidence.toFixed(2) : "", r.hit?.found && r.t ? iconUrl(r.t, opts, false) : ""]),
    ]);

  const conf = (h: Hit) => (h.confidence >= 0.8 ? { v: "success" as const, l: t.confHigh } : h.confidence >= 0.5 ? { v: "warning" as const, l: t.confMedium } : { v: "error" as const, l: t.confLow });
  const via = (v: string | null) => (v === "website" ? t.viaWebsite : v && /wikidata|wikipedia/.test(v) ? t.viaWikidata : v && /app/.test(v) ? t.viaApp : v ?? "");
  const textFavicon = `/${typeof document !== "undefined" ? document.documentElement.lang || "en" : "en"}/text-favicon/`;
  const imgUrl = query ? iconUrl(query, opts) : "";
  const shownName = hit?.name || hit?.hostname || query?.q || "";

  const options = (
    <div className="panel space-y-3">
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <ChipGroup label={t.format} showLabel value={format} onChange={setFormat} size="sm" options={FORMATS.map((f) => ({ value: f, label: f.toUpperCase() }))} />
        {raster && <ChipGroup label={t.size} showLabel value={size} onChange={setSize} size="sm" options={SIZES.map((s) => ({ value: s, label: `${s}`, dir: "ltr" as const }))} />}
      </div>
      {raster ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Switch checked={trim} onChange={setTrim} label={t.trim} size="sm" />
          <ChipGroup label={t.padding} showLabel="inline" value={pad} onChange={setPad} size="sm" options={PADS.map((p) => ({ value: p, label: `${p}`, dir: "ltr" as const }))} />
          <div className="flex items-center gap-2">
            <Switch checked={useBg} onChange={setUseBg} label={t.background} size="sm" />
            {useBg && <ColorField label={t.background} hideLabel value={bg} onChange={setBg} size="compact" />}
          </div>
        </div>
      ) : (
        <p className="text-xs text-text-tertiary">{format === "svg" ? t.svgNote : t.icoNote}</p>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "single", label: t.modeSingle }, { value: "bulk", label: t.modeBulk }]} />

      {mode === "single" ? (
        <>
          <form
            className="panel grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (parsed) setQuery(parsed);
            }}
          >
            <Input label={t.siteLabel} value={input} onChange={(e) => setInput(e.target.value)} placeholder="github.com" dir="ltr" inputMode="url" autoComplete="url" spellCheck={false} error={input.trim() && !parsed ? t.badSite : undefined} />
            <Button type="submit" variant="primary" className="gap-1.5" disabled={!parsed}>
              <Search size={15} aria-hidden="true" />
              {t.lookUp}
            </Button>
            {!query && (
              <div className="sm:col-span-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => { setInput(SAMPLE); setQuery(target(SAMPLE)); }}>
                  {c.trySample}
                </Button>
              </div>
            )}
          </form>

          {!query ? (
            <EmptyState title={t.startTitle}>{t.startHint}</EmptyState>
          ) : err && !hit ? (
            <ErrorText variant="panel" msg={errMsg(err)} />
          ) : !hit ? (
            <div className="panel flex justify-center py-8">
              <Spinner label={t.looking} />
            </div>
          ) : !hit.found ? (
            <div className="panel space-y-2">
              <p className="font-medium text-text-primary">{fmt(t.noIcon, { site: query.q })}</p>
              <p className="text-sm text-text-secondary">{t.noIconHint}</p>
              <a href={textFavicon} className="inline-flex items-center gap-1 text-sm text-brand-primary hover:underline">
                {t.makeOne}
              </a>
            </div>
          ) : (
            <>
              <section className="panel space-y-4" aria-labelledby="fg-result">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 id="fg-result" className="truncate text-lg font-semibold text-text-primary">
                      {shownName}
                    </h2>
                    <p className="font-mono text-xs text-text-tertiary" dir="ltr">
                      {hit.hostname ?? query.q}
                    </p>
                  </div>
                  <Badge size="xs" variant={conf(hit).v}>
                    {conf(hit).l}
                  </Badge>
                </div>
                {imgFailed ? (
                  <p className="text-sm text-semantic-error">{t.formatMissing}</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr_minmax(0,1.2fr)]">
                    {(["light", "dark"] as const).map((tone) => (
                      <div key={tone} className={cn("flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl border border-border p-4", tone === "light" ? "bg-white" : "bg-neutral-900")}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imgUrl} alt={fmt(t.iconAlt, { site: shownName })} width={raster ? size : 96} height={raster ? size : 96} className="max-h-32 max-w-full object-contain" style={{ imageRendering: raster && size <= 32 ? "pixelated" : undefined }} onError={() => setImgFailed(true)} referrerPolicy="no-referrer" />
                        <span className={cn("text-[11px]", tone === "light" ? "text-neutral-500" : "text-neutral-400")}>{tone === "light" ? t.onLight : t.onDark}</span>
                      </div>
                    ))}
                    <div className="flex flex-col justify-center gap-2 rounded-xl border border-border bg-surface-section p-3">
                      <span className="text-[11px] text-text-tertiary">{t.inTab}</span>
                      <div className="flex items-center gap-2 rounded-t-lg border border-b-0 border-border bg-surface-card px-2.5 py-1.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imgUrl} alt="" width={16} height={16} className="h-4 w-4 object-contain" referrerPolicy="no-referrer" />
                        <span className="truncate text-xs text-text-primary">{shownName}</span>
                      </div>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" className="gap-1.5" disabled={!!busy || imgFailed} onClick={() => void grab("file")}>
                    {busy === "file" ? <Spinner size="sm" label={t.looking} /> : <Download size={15} aria-hidden="true" />}
                    {fmt(t.download, { file: fileName(query.q, opts) })}
                  </Button>
                  <Button variant="secondary" disabled={!!busy || imgFailed} onClick={() => void grab("data")}>
                    {flash === "data" ? c.copied : t.copyData}
                  </Button>
                  <CopyButton text={iconUrl(query, opts, false)} c={c} label={t.copyUrl} />
                  <Button variant="ghost" size="sm" onClick={() => void copyText(linkTag(fileName(query.q, opts), opts)).then(() => done("tag"))}>
                    {flash === "tag" ? c.copied : t.copyTag}
                  </Button>
                </div>
                {err && <ErrorText msg={errMsg(err)} />}
                <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                  {hit.via && (
                    <>
                      <dt className="text-text-tertiary">{t.foundVia}</dt>
                      <dd className="text-text-secondary">{via(hit.via)}</dd>
                    </>
                  )}
                  {hit.source && (
                    <>
                      <dt className="text-text-tertiary">{t.original}</dt>
                      <dd className="min-w-0">
                        <a href={hit.source.url} target="_blank" rel="noopener noreferrer" className="break-all font-mono text-xs text-brand-primary hover:underline" dir="ltr">
                          {hit.source.url}
                        </a>
                        <span className="ms-2 text-xs text-text-tertiary">
                          {hit.source.format.toUpperCase()}
                          {hit.source.size ? ` · ${hit.source.size === "vector" ? t.vector : hit.source.size}` : ""}
                        </span>
                      </dd>
                    </>
                  )}
                </dl>
                <a href={pageUrl(query)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-brand-primary hover:underline">
                  {t.morePage}
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              </section>
              {options}
            </>
          )}
        </>
      ) : (
        <>
          <div className="panel space-y-3">
            <Textarea label={fmt(t.bulkLabel, { n: MAX_BULK })} value={bulkText} onChange={(e) => setBulkText(e.target.value)} rows={6} dir="ltr" spellCheck={false} placeholder={"github.com\nhttps://stripe.com/pricing"} />
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={!bulkText.trim() || bulkBusy} onClick={() => void runBulk()} className="gap-1.5">
                {bulkBusy && zipDone === null ? <Spinner size="sm" label={t.looking} /> : <Search size={15} aria-hidden="true" />}
                {t.lookUpAll}
              </Button>
              {bulkBusy && (
                <Button variant="secondary" onClick={() => { bulkCtl.current?.abort(); setBulkBusy(false); setZipDone(null); }}>
                  {t.stop}
                </Button>
              )}
              {!bulkText && (
                <Button variant="ghost" onClick={() => setBulkText(BULK_SAMPLE)}>
                  {c.trySample}
                </Button>
              )}
            </div>
          </div>
          {rows.length > 0 && (
            <>
              {options}
              <div className="flex flex-wrap items-center gap-2">
                <span className="me-auto text-sm text-text-secondary">{fmt(t.bulkSummary, { found: found.length, total: rows.length })}</span>
                <Button size="sm" variant="primary" className="gap-1.5" disabled={!found.length || bulkBusy} onClick={() => void zip()}>
                  <Download size={14} aria-hidden="true" />
                  {fmt(t.downloadZip, { n: found.length })}
                </Button>
                <CopyButton text={found.map((r) => iconUrl(r.t!, opts, false)).join("\n")} c={c} label={t.copyUrls} />
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), "favicons.csv", "text/csv")}>
                  <Download size={14} aria-hidden="true" />
                  CSV
                </Button>
              </div>
              {zipDone !== null && <ProgressBar value={zipDone} max={found.length} label={fmt(t.zipProgress, { done: zipDone, total: found.length })} size="sm" />}
              <div className="panel overflow-x-auto p-0">
                <table className="w-full text-sm">
                  <thead className="border-b border-border text-xs text-text-secondary">
                    <tr>
                      <th scope="col" className="w-12 px-3 py-2 text-start font-medium">
                        <span className="sr-only">{t.colIcon}</span>
                      </th>
                      <th scope="col" className="px-3 py-2 text-start font-medium">{t.colSite}</th>
                      <th scope="col" className="px-3 py-2 text-start font-medium">{t.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} className="border-b border-border last:border-0">
                        <td className="px-3 py-2">
                          {r.hit?.found ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={iconUrl(r.t!, { size: 32, format: "png" })} alt="" width={24} height={24} className="h-6 w-6 object-contain" loading="lazy" referrerPolicy="no-referrer" />
                          ) : (
                            <span className="block h-6 w-6 rounded border border-dashed border-border" aria-hidden="true" />
                          )}
                        </td>
                        <td className="max-w-[14rem] px-3 py-2">
                          <span className="block truncate font-medium text-text-primary">{r.hit?.name || r.input}</span>
                          {r.t && (
                            <span className="block truncate font-mono text-xs text-text-tertiary" dir="ltr">
                              {r.hit?.hostname ?? r.t.q}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {!r.t ? (
                            <span className="text-semantic-error">{t.invalid}</span>
                          ) : r.err ? (
                            <span className="text-semantic-error">{errMsg(r.err)}</span>
                          ) : !r.hit ? (
                            bulkBusy ? <Spinner size="sm" label={t.looking} /> : <span className="text-text-tertiary">-</span>
                          ) : r.hit.found ? (
                            <span className="flex flex-wrap items-center gap-2">
                              <Badge size="xs" variant={conf(r.hit).v}>
                                {conf(r.hit).l}
                              </Badge>
                              <button type="button" className="text-xs text-brand-primary hover:underline" onClick={() => { setMode("single"); setInput(r.t!.q); setQuery(r.t); }}>
                                {t.open}
                              </button>
                            </span>
                          ) : (
                            <span className="text-text-secondary">{t.noIconShort}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.credit}</p>
    </div>
  );
}
