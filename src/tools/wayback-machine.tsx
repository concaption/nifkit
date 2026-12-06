"use client";
// Wayback Machine lookup: latest, first and closest-to-date captures, a year-by-year probe, and a bulk link check.
// Research and spec: memory/discovery/tool-research/wayback-machine.md. Only the availability API has CORS.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { Textarea } from "@/components/ui/Textarea";
import { Copy, Download, ExternalLink, Search } from "@/components/icons";
import { pageIntlLocale } from "@/lib/i18n";
import type { IsoDate } from "@/lib/date-picker";
import { cn } from "@/lib/utils";
import { CopyButton, EmptyState, ErrorText, ProgressBar, Segmented, copyText, download, fmt, useUrlState, type ToolProps } from "./kit";
import { getJson, netKind, type NetErrorKind } from "./_tk-rc-life/net";
import { ageParts, apiTs, calendarUrl, cleanUrl, lookupUrl, parse, pool, probeYears, saveUrl, toCsv, type Snapshot } from "./_tk-rc-life/wayback";

type Mode = "single" | "bulk";
type Found = Snapshot | null;
type BulkRow = { input: string; url: string | null; snap?: Found; err?: NetErrorKind };
const SAMPLE = "example.com";
const BULK_SAMPLE = "example.com\nhttps://www.w3.org/Protocols/\nhttp://info.cern.ch/hypertext/WWW/TheProject.html\nnot a url\nhttps://nifkit.com/this-page-never-existed";
const MAX_BULK = 50;

const fetchSnap = (url: string, ts?: string, signal?: AbortSignal) => getJson<Parameters<typeof parse>[0]>(lookupUrl(url, ts), { signal, timeout: 20_000, ttl: 30 * 60_000 }).then(parse);

export default function WaybackMachine({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("single");
  const [input, setInput] = useState("");
  const [date, setDate] = useState("");
  const [query, setQuery] = useState<{ url: string; date: string } | null>(null);
  const [latest, setLatest] = useState<Found | undefined>();
  const [first, setFirst] = useState<Found | undefined>();
  const [closest, setClosest] = useState<Found | undefined>();
  const [err, setErr] = useState<NetErrorKind | null>(null);
  const [years, setYears] = useState<{ year: number; snap: Found }[] | null>(null);
  const [yearsDone, setYearsDone] = useState(0);
  const [yearsTotal, setYearsTotal] = useState(0);
  const [bulkText, setBulkText] = useState("");
  const [bulk, setBulk] = useState<BulkRow[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const yearCtl = useRef<AbortController | null>(null);
  const bulkCtl = useRef<AbortController | null>(null);
  const [flash, setFlash] = useState("");

  useUrlState({
    url: { value: query?.url ?? "", default: "", maxLen: 500, set: (v: string) => { setInput(v); if (cleanUrl(v)) setQuery((q) => ({ url: cleanUrl(v)!, date: q?.date ?? "" })); } },
    date: { value: query?.date ?? "", default: "", set: (v: string) => { if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { setDate(v); setQuery((q) => (q ? { ...q, date: v } : q)); } } },
    mode: { value: mode, default: "single", set: (v: string) => { if (v === "bulk" || v === "single") setMode(v); } },
  });

  const cleaned = cleanUrl(input);
  const go = () => cleaned && setQuery({ url: cleaned, date });

  useEffect(() => {
    yearCtl.current?.abort();
    setYears(null);
    if (!query) return;
    const ctl = new AbortController();
    setErr(null);
    setLatest(undefined);
    setFirst(undefined);
    setClosest(undefined);
    const fail = (e: unknown) => netKind(e) !== "abort" && setErr(netKind(e));
    fetchSnap(query.url, undefined, ctl.signal).then(setLatest, fail);
    fetchSnap(query.url, "19960101", ctl.signal).then(setFirst, fail);
    if (query.date) fetchSnap(query.url, query.date.replace(/-/g, ""), ctl.signal).then(setClosest, fail);
    return () => ctl.abort();
  }, [query]);

  const runYears = async () => {
    if (!query || !first) return;
    yearCtl.current?.abort();
    const ctl = new AbortController();
    yearCtl.current = ctl;
    const list = probeYears(first.date);
    setYearsTotal(list.length);
    setYearsDone(0);
    const out: { year: number; snap: Found }[] = list.map((year) => ({ year, snap: null }));
    setYears([...out]);
    await pool(
      list,
      3,
      (y) => fetchSnap(query.url, `${y}0701`, ctl.signal),
      (i, r) => {
        out[i] = { year: list[i], snap: r };
        setYears([...out]);
        setYearsDone((d) => d + 1);
      },
      ctl.signal,
    );
  };

  const runBulk = async () => {
    bulkCtl.current?.abort();
    const ctl = new AbortController();
    bulkCtl.current = ctl;
    const lines = [...new Set(bulkText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))].slice(0, MAX_BULK);
    const rows: BulkRow[] = lines.map((l) => ({ input: l, url: cleanUrl(l) }));
    setBulk([...rows]);
    setBulkBusy(true);
    const todo = rows.map((r, i) => [r, i] as const).filter(([r]) => r.url);
    await pool(
      todo,
      3,
      ([r]) => fetchSnap(r.url!, undefined, ctl.signal).then((snap) => ({ snap }), (e: unknown) => ({ err: netKind(e) })),
      (k, res) => {
        const i = todo[k][1];
        if (!res || ("err" in res && res.err === "abort")) return;
        rows[i] = "err" in res ? { ...rows[i], err: res.err } : { ...rows[i], snap: res.snap };
        setBulk([...rows]);
      },
      ctl.signal,
    );
    if (!ctl.signal.aborted) setBulkBusy(false);
  };
  useEffect(() => () => {
    yearCtl.current?.abort();
    bulkCtl.current?.abort();
  }, []);

  const loc = pageIntlLocale();
  const when = (d: Date) => new Intl.DateTimeFormat(loc, { dateStyle: "medium", timeStyle: "short" }).format(d);
  const ago = (d: Date) => {
    const a = ageParts(d);
    return a.years ? fmt(t.yearsAgo, { y: a.years, m: a.months }) : a.days >= 31 ? fmt(t.monthsAgo, { m: a.months }) : fmt(t.daysAgo, { d: a.days });
  };
  const done = (id: string) => {
    setFlash(id);
    window.setTimeout(() => setFlash((f) => (f === id ? "" : f)), 1300);
  };

  const card = (id: string, title: string, s: Found | undefined, note?: string) => (
    <div className="panel space-y-2">
      <h3 className="text-sm font-medium text-text-secondary">{title}</h3>
      {s === undefined ? (
        err ? <p className="text-sm text-text-tertiary">-</p> : <Spinner size="sm" label={t.looking} />
      ) : s === null ? (
        <p className="text-sm text-text-secondary">{t.noCapture}</p>
      ) : (
        <>
          <p className="text-lg font-semibold text-text-primary">{when(s.date)}</p>
          <p className="text-sm text-text-secondary">
            {ago(s.date)}
            {note ? ` · ${note}` : ""}
          </p>
          <p className="break-all font-mono text-xs text-text-tertiary" dir="ltr">
            {s.url}
          </p>
          <div className="flex flex-wrap gap-2">
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-primary px-3 text-sm font-medium text-white hover:opacity-90">
              {t.open}
              <ExternalLink size={13} aria-hidden="true" />
            </a>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => void copyText(s.url).then(() => done(id))}>
              <Copy size={14} aria-hidden="true" />
              {flash === id ? c.copied : t.copyLink}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void copyText(s.raw).then(() => done(`${id}-raw`))} title={t.rawHint}>
              {flash === `${id}-raw` ? c.copied : t.copyRaw}
            </Button>
          </div>
        </>
      )}
    </div>
  );

  const closestNote = closest && query?.date ? (() => {
    const asked = new Date(`${query.date}T00:00:00Z`).getTime();
    const days = Math.round((closest.date.getTime() - asked) / 86400000);
    return days === 0 ? t.sameDay : days > 0 ? fmt(t.daysAfter, { n: days }) : fmt(t.daysBefore, { n: -days });
  })() : undefined;

  const archived = latest || first;
  const notArchived = latest === null && first === null;

  const csv = () =>
    toCsv([["url", "latest_capture_utc", "snapshot", "status"], ...bulk.map((r) => [r.input, r.snap ? r.snap.date.toISOString() : "", r.snap?.url ?? "", !r.url ? "invalid" : r.err ? "error" : r.snap === undefined ? "pending" : r.snap ? "archived" : "not archived"])]);

  return (
    <div className="space-y-4">
      <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "single", label: t.modeSingle }, { value: "bulk", label: t.modeBulk }]} />

      {mode === "single" ? (
        <>
          <form
            className="panel grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              go();
            }}
          >
            <Input label={t.urlLabel} value={input} onChange={(e) => setInput(e.target.value)} placeholder="example.com/page" dir="ltr" inputMode="url" autoComplete="url" spellCheck={false} error={input.trim() && !cleaned ? t.badUrl : undefined} />
            <DatePicker label={t.dateLabel} value={date} onChange={(v) => setDate(v ?? "")} clearable max={new Date().toISOString().slice(0, 10) as IsoDate} min={"1996-01-01" as IsoDate} />
            <Button type="submit" variant="primary" className="gap-1.5" disabled={!cleaned}>
              <Search size={15} aria-hidden="true" />
              {t.lookUp}
            </Button>
            {!query && (
              <div className="sm:col-span-3">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setInput(SAMPLE);
                    setDate("2005-06-01");
                    setQuery({ url: SAMPLE, date: "2005-06-01" });
                  }}
                >
                  {c.trySample}
                </Button>
              </div>
            )}
          </form>

          {!query ? (
            <EmptyState title={t.startTitle}>{t.startHint}</EmptyState>
          ) : err ? (
            <ErrorText variant="panel" msg={err === "offline" ? t.offline : err === "ratelimit" ? t.rateLimited : err === "timeout" ? t.timeout : t.failed} />
          ) : notArchived ? (
            <div className="panel space-y-3">
              <p className="font-medium text-text-primary">{fmt(t.notArchived, { url: query.url })}</p>
              <a href={saveUrl(query.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-brand-primary hover:underline">
                {t.saveNow}
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            </div>
          ) : (
            <>
              <div className={cn("grid gap-3", query.date ? "md:grid-cols-3" : "md:grid-cols-2")}>
                {card("latest", t.latest, latest)}
                {card("first", t.first, first)}
                {query.date && card("closest", fmt(t.closestTo, { date: new Intl.DateTimeFormat(loc, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${query.date}T00:00:00Z`)) }), closest, closestNote)}
              </div>
              {archived && (
                <div className="panel flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                  <a href={calendarUrl(query.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                    {t.allCaptures}
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                  <a href={saveUrl(query.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                    {t.saveNow}
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </div>
              )}
              {first && (
                <section className="panel space-y-3" aria-labelledby="wb-years">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="wb-years" className="font-semibold text-text-primary">
                      {t.yearsTitle}
                    </h2>
                    {years && yearsDone < yearsTotal ? (
                      <Button size="sm" variant="secondary" onClick={() => yearCtl.current?.abort()}>
                        {t.stop}
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => void runYears()}>
                        {years ? t.runAgain : fmt(t.checkYears, { n: probeYears(first.date).length })}
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-text-tertiary">{t.yearsHint}</p>
                  {years && (
                    <>
                      {yearsDone < yearsTotal && <ProgressBar value={yearsDone} max={yearsTotal} label={fmt(t.progress, { done: yearsDone, total: yearsTotal })} size="sm" />}
                      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
                        {years.map(({ year, snap }) => {
                          const near = snap && Math.abs(snap.date.getUTCFullYear() - year) === 0;
                          return (
                            <li key={year}>
                              {snap ? (
                                <a
                                  href={snap.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={cn("block rounded-lg border px-2 py-1.5 text-center text-sm hover:border-brand-primary", near ? "border-semantic-success/40 bg-semantic-success/10" : "border-border bg-surface-section")}
                                  title={when(snap.date)}
                                >
                                  <span className="block font-semibold tabular-nums" dir="ltr">
                                    {year}
                                  </span>
                                  <span className="block text-[11px] text-text-tertiary">{near ? new Intl.DateTimeFormat(loc, { month: "short", day: "numeric", timeZone: "UTC" }).format(snap.date) : t.otherYear}</span>
                                </a>
                              ) : (
                                <span className="block rounded-lg border border-dashed border-border px-2 py-1.5 text-center text-sm text-text-tertiary">
                                  <span className="block tabular-nums" dir="ltr">
                                    {year}
                                  </span>
                                  <span className="block text-[11px]">{t.pending}</span>
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      {yearsDone >= yearsTotal && (
                        <p className="text-sm text-text-secondary">
                          {fmt(t.yearsSummary, { n: years.filter((y) => y.snap && y.snap.date.getUTCFullYear() === y.year).length, total: years.length })}
                        </p>
                      )}
                    </>
                  )}
                </section>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <div className="panel space-y-3">
            <Textarea label={fmt(t.bulkLabel, { n: MAX_BULK })} value={bulkText} onChange={(e) => setBulkText(e.target.value)} rows={6} dir="ltr" spellCheck={false} placeholder={"example.com\nhttps://old-site.org/page"} />
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={!bulkText.trim() || bulkBusy} onClick={() => void runBulk()} className="gap-1.5">
                {bulkBusy ? <Spinner size="sm" label={t.looking} /> : <Search size={15} aria-hidden="true" />}
                {t.checkAll}
              </Button>
              {bulkBusy && (
                <Button variant="secondary" onClick={() => { bulkCtl.current?.abort(); setBulkBusy(false); }}>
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
          {bulk.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="me-auto text-sm text-text-secondary">
                  {fmt(t.bulkSummary, { found: bulk.filter((r) => r.snap).length, total: bulk.length })}
                </span>
                <CopyButton text={bulk.filter((r) => r.snap).map((r) => r.snap!.url).join("\n")} c={c} />
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), "wayback-check.csv", "text/csv")}>
                  <Download size={14} aria-hidden="true" />
                  CSV
                </Button>
              </div>
              <div className="panel overflow-x-auto p-0">
                <table className="w-full text-sm">
                  <thead className="border-b border-border text-xs text-text-secondary">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-start font-medium">{t.colUrl}</th>
                      <th scope="col" className="px-3 py-2 text-start font-medium">{t.colLatest}</th>
                      <th scope="col" className="px-3 py-2 text-start font-medium">{t.colSnapshot}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bulk.map((r, i) => (
                      <tr key={i} className="border-b border-border last:border-0">
                        <td className="max-w-[14rem] truncate px-3 py-2 font-mono text-xs" dir="ltr" title={r.input}>
                          {r.input}
                        </td>
                        <td className="px-3 py-2">
                          {!r.url ? (
                            <span className="text-semantic-error">{t.invalid}</span>
                          ) : r.err ? (
                            <span className="text-semantic-error">{r.err === "ratelimit" ? t.rateLimited : t.failedShort}</span>
                          ) : r.snap === undefined ? (
                            bulkBusy ? <Spinner size="sm" label={t.looking} /> : <span className="text-text-tertiary">-</span>
                          ) : r.snap ? (
                            <span>
                              {when(r.snap.date)} <span className="text-xs text-text-tertiary">({ago(r.snap.date)})</span>
                            </span>
                          ) : (
                            <span className="text-text-secondary">{t.noCapture}</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {r.snap ? (
                            <a href={r.snap.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                              {t.open}
                              <ExternalLink size={12} aria-hidden="true" />
                            </a>
                          ) : r.url && r.snap === null ? (
                            <a href={saveUrl(r.url)} target="_blank" rel="noopener noreferrer" className="text-xs text-brand-primary hover:underline">
                              {t.saveNow}
                            </a>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.credit}</p>
    </div>
  );
}
