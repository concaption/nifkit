"use client";
// Year, month and life progress. Research and spec: memory/discovery/tool-research/year-progress.md.
// Live period bars, your own date ranges, a share card and a life-in-weeks grid. Everything stays on the device.
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Download, Plus, Print, Trash2 } from "@/components/icons";
import { pageIntlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CopyButton, EmptyState, ErrorText, MiniStats, ProgressBar, Segmented, download, fmt, useUrlState, type ToolProps } from "./kit";
import { bounds, calDays, cardSvg, fraction, life, lifeSvg, parseDay, pct, textBar, type Period, type Span } from "./_tk-rc-life/progress";
import { localeWeekStart, names, pageSize } from "./_tk-rc-life/calendar";
import { brandHex, printSvgPages, svgPagesToPdf, svgToPng } from "./_tk-rc-life/print";
import { loadLocal, saveLocal } from "./_tk-rc-life/net";

type Range = { id: string; label: string; start: string; end: string };
type Row = { id: string; title: string; span: Span; sub: string };
const RANGES_KEY = "nifkit:progress:ranges";
const LIFE_KEY = "nifkit:progress:life";
const PERIODS: Period[] = ["year", "quarter", "month", "week", "day"];

export default function YearProgress({ t, c }: ToolProps) {
  const [now, setNow] = useState(() => Date.now());
  const [tab, setTab] = useState<"progress" | "life">("progress");
  const [digits, setDigits] = useState(2);
  const [wsPick, setWsPick] = useState("auto");
  const [ranges, setRanges] = useState<Range[]>([]);
  const [draft, setDraft] = useState<Range>({ id: "", label: "", start: "", end: "" });
  const [share, setShare] = useState("year");
  const [dark, setDark] = useState(false);
  const [birth, setBirth] = useState("");
  const [years, setYears] = useState(80);
  const [paper, setPaper] = useState<"a4" | "letter">("a4");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const loc = useMemo(() => pageIntlLocale(), []);
  const N = useMemo(() => names(loc), [loc]);
  const nf = useMemo(() => new Intl.NumberFormat(loc), [loc]);
  const ws = wsPick === "auto" ? localeWeekStart(typeof navigator !== "undefined" ? navigator.language : "en") : Number(wsPick);

  useUrlState({
    tab: { value: tab as string, default: "progress", set: (v: string) => { if (v === "life" || v === "progress") setTab(v); } },
    p: { value: digits, default: 2, set: (v: number) => { if ([0, 2, 6].includes(v)) setDigits(v); } },
    ws: { value: wsPick, default: "auto", set: (v: string) => { if (["auto", "0", "1", "6"].includes(v)) setWsPick(v); } },
  });

  useEffect(() => {
    setRanges(loadLocal<Range[]>(RANGES_KEY, []));
    const l = loadLocal<{ birth?: string; years?: number }>(LIFE_KEY, {});
    if (l.birth && parseDay(l.birth) != null) setBirth(l.birth);
    if (l.years && l.years >= 40 && l.years <= 120) setYears(l.years);
  }, []);
  // Tick: fast enough for 6 decimals of the day, slow otherwise (and paused in background tabs by the browser).
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), digits >= 6 ? 100 : 1000);
    return () => clearInterval(id);
  }, [digits]);

  const dateFmt = useMemo(() => new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", year: "numeric" }), [loc]);
  const d = new Date(now);

  const rows: Row[] = useMemo(() => {
    const out: Row[] = PERIODS.map((p) => {
      const span = bounds(now, p, ws);
      const total = calDays(span.start, span.end);
      const done = calDays(span.start, now) + 1;
      const left = total - done;
      const title =
        p === "year" ? String(d.getFullYear()) : p === "quarter" ? fmt(t.quarterN, { q: Math.floor(d.getMonth() / 3) + 1, year: d.getFullYear() }) : p === "month" ? `${N.months[d.getMonth()]} ${d.getFullYear()}` : p === "week" ? t.thisWeek : t.today;
      const hoursLeft = Math.max(0, (span.end - now) / 36e5);
      const sub =
        p === "day"
          ? fmt(t.hoursLeft, { h: Math.floor(hoursLeft), m: Math.floor((hoursLeft % 1) * 60) })
          : fmt(t.dayOfLeft, { n: nf.format(done), total: nf.format(total), left: nf.format(left) });
      return { id: p, title, span, sub };
    });
    for (const r of ranges) {
      const s = parseDay(r.start);
      const e0 = parseDay(r.end);
      if (s == null || e0 == null) continue;
      const span = { start: s, end: e0 + 864e5 }; // end date inclusive
      const total = calDays(span.start, span.end);
      const sub =
        now < span.start
          ? fmt(t.startsIn, { n: nf.format(calDays(now, span.start)) })
          : now >= span.end
            ? fmt(t.endedAgo, { n: nf.format(calDays(span.end, now) + 1) })
            : fmt(t.dayOfLeft, { n: nf.format(calDays(span.start, now) + 1), total: nf.format(total), left: nf.format(calDays(now, span.end) - 1) });
      out.push({ id: r.id, title: r.label || `${dateFmt.format(s)} - ${dateFmt.format(e0)}`, span, sub });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, ws, ranges, loc, t]);

  const shareRow = rows.find((r) => r.id === share) ?? rows[0];
  const textOf = (r: Row) => `${r.title} ${textBar(fraction(now, r.span))} ${pct(fraction(now, r.span), Math.min(digits, 2))}%`;

  const addRange = () => {
    const s = parseDay(draft.start);
    const e = parseDay(draft.end);
    if (s == null || e == null || e < s) return;
    const next = [...ranges, { ...draft, id: `r${Date.now().toString(36)}`, label: draft.label.trim().slice(0, 60) }].slice(-20);
    setRanges(next);
    saveLocal(RANGES_KEY, next);
    setDraft({ id: "", label: "", start: "", end: "" });
  };
  const removeRange = (id: string) => {
    const next = ranges.filter((r) => r.id !== id);
    setRanges(next);
    saveLocal(RANGES_KEY, next);
    if (share === id) setShare("year");
  };
  const draftBad = !!draft.start && !!draft.end && (parseDay(draft.end) ?? 0) < (parseDay(draft.start) ?? 0);

  const run = async (id: string, f: () => Promise<void>) => {
    setBusy(id);
    setErr("");
    try {
      await f();
    } catch {
      setErr(t.exportFailed);
    } finally {
      setBusy(null);
    }
  };
  const accent = () => brandHex();
  const card = () => cardSvg(shareRow.title, fraction(now, shareRow.span), Math.min(digits, 2), shareRow.sub, accent(), dark);

  /* ------------------------------------------------------------- life */
  const b = parseDay(birth);
  const L = b != null && b <= now ? life(b, years, now) : null;
  const saveLife = (nb: string, ny: number) => saveLocal(LIFE_KEY, { birth: nb, years: ny });
  const lifeTitle = t.lifeTitle;
  const lifeSub = L ? fmt(t.lifeSub, { age: nf.format(L.ageYears), lived: nf.format(L.weeksLived), total: nf.format(L.weeksTotal) }) : "";
  const poster = () => {
    const [W, H] = pageSize(paper, false);
    return lifeSvg(L!, lifeTitle, lifeSub, accent(), W, H);
  };

  const previewSvg = useMemo(() => (tab === "progress" && typeof document !== "undefined" ? card().svg : ""), [tab, shareRow.title, shareRow.sub, Math.floor(fraction(now, shareRow.span) * 10 ** (Math.min(digits, 2) + 2)), dark]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <Segmented
        value={tab}
        onChange={setTab}
        label={t.view}
        options={[
          { value: "progress", label: t.tabProgress },
          { value: "life", label: t.tabLife },
        ]}
      />

      {tab === "progress" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2" aria-live="off">
            {rows.map((r) => {
              const f = fraction(now, r.span);
              const custom = !PERIODS.includes(r.id as Period);
              return (
                <div key={r.id} className={cn("panel space-y-2", r.id === "year" && "sm:col-span-2")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm text-text-secondary" dir="auto">
                        {r.title}
                      </div>
                      <div className={cn("font-semibold tabular-nums tracking-tight text-text-primary", r.id === "year" ? "text-[34px] leading-10" : "text-[26px] leading-8")} dir="ltr">
                        {pct(f, digits)}%
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <CopyButton text={textOf(r)} c={c} variant="ghost" />
                      {custom && (
                        <IconButton label={fmt(t.removeRange, { name: r.title })} onClick={() => removeRange(r.id)}>
                          <Trash2 />
                        </IconButton>
                      )}
                    </div>
                  </div>
                  <ProgressBar value={f} ariaLabel={`${r.title} ${pct(f, 0)}%`} size={r.id === "year" ? "md" : "sm"} />
                  <div className="text-[13px] text-text-tertiary tabular-nums">{r.sub}</div>
                </div>
              );
            })}
          </div>

          <div className="panel flex flex-wrap items-end gap-3">
            <Segmented value={String(digits)} onChange={(v) => setDigits(Number(v))} label={t.decimals} showLabel options={[{ value: "0", label: "0" }, { value: "2", label: "2" }, { value: "6", label: "6" }]} />
            <Select
              label={t.weekStart}
              value={wsPick}
              onChange={setWsPick}
              containerClassName="w-44"
              options={[
                { value: "auto", label: fmt(t.wsAuto, { day: N.wdShort[localeWeekStart(typeof navigator !== "undefined" ? navigator.language : "en")] }) },
                { value: "1", label: N.wdShort[1] },
                { value: "0", label: N.wdShort[0] },
                { value: "6", label: N.wdShort[6] },
              ]}
            />
          </div>

          <div className="panel space-y-3">
            <h3 className="text-sm font-semibold text-text-primary">{t.addRangeTitle}</h3>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_10rem_auto] sm:items-end">
              <Input label={t.rangeLabel} value={draft.label} placeholder={t.rangePlaceholder} maxLength={60} onChange={(e) => setDraft({ ...draft, label: e.target.value })} onKeyDown={(e) => e.key === "Enter" && addRange()} />
              <DatePicker label={t.start} value={draft.start} onChange={(v) => setDraft({ ...draft, start: v })} />
              <DatePicker label={t.end} value={draft.end} onChange={(v) => setDraft({ ...draft, end: v })} />
              <Button variant="secondary" className="gap-1.5" onClick={addRange} disabled={!draft.start || !draft.end || draftBad}>
                <Plus size={15} aria-hidden="true" />
                {t.add}
              </Button>
            </div>
            <ErrorText msg={draftBad ? t.endBeforeStart : ""} />
            <p className="text-xs text-text-tertiary">{t.rangeHint}</p>
          </div>

          <div className="panel space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <Select label={t.shareTitle} value={shareRow.id} onChange={setShare} containerClassName="min-w-48 flex-1" options={rows.map((r) => ({ value: r.id, label: r.title }))} />
              <Segmented value={dark ? "dark" : "light"} onChange={(v) => setDark(v === "dark")} label={t.cardStyle} options={[{ value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
            </div>
            {previewSvg && <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg)}`} alt={textOf(shareRow)} className="w-full rounded-xl border border-border" width={1200} height={630} />}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                className="gap-1.5"
                isLoading={busy === "card"}
                onClick={() =>
                  run("card", async () => {
                    const k = card();
                    download(await svgToPng(k.svg, k.w, k.h, 1), `progress-${shareRow.id}.png`, "image/png");
                  })
                }
              >
                <Download size={15} aria-hidden="true" />
                {t.downloadPng}
              </Button>
              <CopyButton text={textOf(shareRow)} c={c} label={t.copyText} size="md" />
            </div>
            <ErrorText msg={err} />
          </div>
        </>
      ) : (
        <>
          <div className="panel flex flex-wrap items-end gap-4">
            <DatePicker
              label={t.birthDate}
              value={birth}
              max={new Date(now).toISOString().slice(0, 10) as never}
              onChange={(v) => {
                setBirth(v);
                saveLife(v, years);
              }}
              className="w-48"
            />
            <div className="min-w-56 flex-1">
              <Slider
                label={t.expectancy}
                showValue
                formatValue={(v) => fmt(t.yearsN, { n: v })}
                min={40}
                max={120}
                step={1}
                value={years}
                onChange={(v) => {
                  setYears(v);
                  saveLife(birth, v);
                }}
              />
            </div>
          </div>
          {!L ? (
            <EmptyState
              title={b != null && b > now ? t.birthFuture : t.lifeEmpty}
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setBirth("1990-01-01");
                    saveLife("1990-01-01", years);
                  }}
                >
                  {t.tryExample}
                </Button>
              }
            >
              {t.lifePrivacy}
            </EmptyState>
          ) : (
            <>
              <MiniStats
                items={[
                  [t.age, `${nf.format(L.ageYears)}`, fmt(t.plusDays, { n: nf.format(L.ageDays) })],
                  [t.weeksLived, nf.format(L.weeksLived)],
                  [t.weeksLeft, nf.format(Math.max(0, L.weeksTotal - L.weeksLived))],
                  [t.lifeDone, `${pct(L.fraction, 1)}%`],
                  [t.daysLived, nf.format(L.daysLived)],
                ]}
              />
              <div className="panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-text-primary">{lifeTitle}</h3>
                  <span className="text-xs text-text-tertiary">{t.gridLegend}</span>
                </div>
                <div className="overflow-x-auto">
                  <div role="img" aria-label={lifeSub} className="grid min-w-[300px] grid-cols-[1.5rem_minmax(0,1fr)] gap-x-1">
                    {Array.from({ length: L.rows }, (_, r) => (
                      <div key={r} className="contents">
                        <div className={cn("self-center text-end text-[9px] leading-none text-text-tertiary tabular-nums", r % 5 !== 0 && "invisible")} aria-hidden="true">
                          {r}
                        </div>
                        <div className={cn("grid grid-cols-[repeat(52,minmax(0,1fr))] gap-px pb-px", r % 10 === 9 && "mb-1")}>
                          {Array.from({ length: 52 }, (_, w) => {
                            const i = r * 52 + w;
                            return <span key={w} className={cn("aspect-square rounded-[2px]", i < L.weeksLived ? "bg-brand-primary" : i === L.weeksLived ? "bg-semantic-warning" : "bg-surface-section ring-1 ring-inset ring-border")} />;
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="panel flex flex-wrap items-end gap-2">
                <Segmented value={paper} onChange={setPaper} label={t.paper} showLabel options={[{ value: "a4", label: "A4" }, { value: "letter", label: t.letter }]} />
                <Button variant="primary" className="gap-1.5" onClick={() => printSvgPages([poster().svg], paper, false, lifeTitle)}>
                  <Print size={15} aria-hidden="true" />
                  {t.print}
                </Button>
                <Button variant="secondary" className="gap-1.5" isLoading={busy === "pdf"} onClick={() => run("pdf", async () => download(await svgPagesToPdf([poster()], paper, false, lifeTitle), "life-in-weeks.pdf", "application/pdf"))}>
                  <Download size={15} aria-hidden="true" />
                  PDF
                </Button>
                <Button
                  variant="secondary"
                  className="gap-1.5"
                  isLoading={busy === "png"}
                  onClick={() =>
                    run("png", async () => {
                      const p = poster();
                      download(await svgToPng(p.svg, p.w, p.h, 2), "life-in-weeks.png", "image/png");
                    })
                  }
                >
                  <Download size={15} aria-hidden="true" />
                  PNG
                </Button>
                <CopyButton text={`${lifeTitle}: ${textBar(L.fraction, 20)} ${pct(L.fraction, 1)}% (${lifeSub})`} c={c} label={t.copyText} size="md" />
                <ErrorText msg={err} />
              </div>
              <p className="text-xs text-text-tertiary">{t.lifePrivacy}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
