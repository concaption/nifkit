"use client";
// Month and year calendar, printable. Research and spec: memory/discovery/tool-research/printable-calendar.md.
// Everything is computed in the browser: calendar maths in _tk-rc-life/calendar.ts, holidays from date-holidays
// (loaded on demand), print/PDF/PNG from SVG pages. Notes stay in localStorage.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type HolidaysType from "date-holidays";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { ChevronLeft, ChevronRight, Download, Print, Trash2 } from "@/components/icons";
import { pageIntlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ColorField, ErrorText, Presets, Segmented, SettingsCard, SettingsGroup, download, fmt, usePresets, useUrlState, type ToolProps } from "./kit";
import { dayOfYear, key, localeWeekStart, monthGrid, names, weekNumber, weekOrder, yearSvg, monthSvg, type PageOpts, type Paper, type WeekStart } from "./_tk-rc-life/calendar";
import { printSvgPages, svgPagesToPdf, svgToPng } from "./_tk-rc-life/print";
import { loadLocal, saveLocal } from "./_tk-rc-life/net";

type View = "month" | "year";
type Ctor = typeof HolidaysType;
const NOTES_KEY = "nifkit:calendar:notes";
const clampY = (y: number) => Math.min(9999, Math.max(1, Math.round(y)));

export default function PrintableCalendar({ t, c }: ToolProps) {
  const now = new Date();
  const today = key({ y: now.getFullYear(), m: now.getMonth(), d: now.getDate() });
  const [view, setView] = useState<View>("month");
  const [y, setY] = useState(now.getFullYear());
  const [m, setM] = useState(now.getMonth());
  const [wsPick, setWsPick] = useState("auto");
  const [wn, setWn] = useState(true);
  const [cc, setCc] = useState("auto");
  const [obs, setObs] = useState(false);
  const [paper, setPaper] = useState<Paper>("a4");
  const [land, setLand] = useState(false);
  const [accent, setAccent] = useState("#2563eb");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [sel, setSel] = useState(today);
  const [H, setH] = useState<Ctor | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const gridRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);

  const loc = useMemo(() => pageIntlLocale(), []);
  const N = useMemo(() => names(loc), [loc]);
  const browserRegion = useMemo(() => {
    try {
      return (new Intl.Locale(navigator.language).maximize().region ?? "").toUpperCase();
    } catch {
      return "";
    }
  }, []);
  const ws: WeekStart = wsPick === "auto" ? localeWeekStart(typeof navigator !== "undefined" ? navigator.language : "en") : (Number(wsPick) as WeekStart);

  useUrlState({
    view: { value: view as string, default: "month", set: (v: string) => { if (v === "year" || v === "month") setView(v); } },
    y: { value: y, default: now.getFullYear(), set: (v: number) => setY(clampY(v)) },
    m: { value: m + 1, default: now.getMonth() + 1, set: (v: number) => { if (v >= 1 && v <= 12) setM(Math.round(v) - 1); } },
    ws: { value: wsPick, default: "auto", set: (v: string) => { if (["auto", "0", "1", "6"].includes(v)) setWsPick(v); } },
    wn: { value: wn, default: true, set: setWn },
    cc: { value: cc, default: "auto", maxLen: 8, set: (v: string) => setCc(v === "none" || v === "auto" ? v : v.toUpperCase()) },
    paper: { value: paper as string, default: "a4", set: (v: string) => { if (v === "a4" || v === "letter") setPaper(v); } },
    land: { value: land, default: false, set: setLand },
  });

  const presets = usePresets<{ view: View; land: boolean }>(
    [
      { id: "wall-year", label: t.presetWall, hint: t.presetWallHint, values: { view: "year", land: true } },
      { id: "monthly-planner", label: t.presetPlanner, hint: t.presetPlannerHint, values: { view: "month", land: false } },
      { id: "desk-month", label: t.presetDesk, hint: t.presetDeskHint, values: { view: "month", land: true } },
    ],
    { view: [view, setView], land: [land, setLand] },
  );

  useEffect(() => {
    setNotes(loadLocal<Record<string, string>>(NOTES_KEY, {}));
    let live = true;
    import("date-holidays")
      .then((mod) => live && setH(() => mod.default as Ctor))
      .catch(() => live && setErr(t.holidaysFailed));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const countries = useMemo(() => (H ? Object.entries(new H().getCountries(loc.split("-")[0]) ?? {}).sort((a, b) => a[1].localeCompare(b[1], loc)) : []), [H, loc]);
  // Auto = the browser region when date-holidays knows it (it has no data for some countries, e.g. PK), else none.
  const country = cc === "auto" ? (countries.some(([k]) => k === browserRegion) ? browserRegion : "") : cc === "none" ? "" : cc;

  const holidays = useMemo(() => {
    const out: Record<string, string[]> = {};
    if (!H || !country) return out;
    try {
      const h = new H(country, { languages: [loc.split("-")[0], "en"] });
      for (const yr of [y - 1, y, y + 1]) {
        if (yr < 1 || yr > 9999) continue;
        for (const x of h.getHolidays(yr) ?? []) {
          if (x.type !== "public" && x.type !== "bank" && !(obs && (x.type === "observance" || x.type === "optional"))) continue;
          const k = x.date.slice(0, 10);
          if (!(out[k] ?? []).includes(x.name)) out[k] = [...(out[k] ?? []), x.name];
        }
      }
    } catch {}
    return out;
  }, [H, country, y, obs, loc]);

  const setNote = (k: string, v: string) => {
    setNotes((n) => {
      const next = { ...n };
      if (v.trim()) next[k] = v.slice(0, 200);
      else delete next[k];
      saveLocal(NOTES_KEY, next);
      return next;
    });
  };

  const shift = (dir: 1 | -1) => {
    if (view === "year") return setY((v) => clampY(v + dir));
    const mm = m + dir;
    if (mm < 0 && y > 1) {
      setM(11);
      setY(y - 1);
    } else if (mm > 11 && y < 9999) {
      setM(0);
      setY(y + 1);
    } else if (mm >= 0 && mm <= 11) setM(mm);
  };
  const goToday = () => {
    setY(now.getFullYear());
    setM(now.getMonth());
    setSel(today);
  };

  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable='true'], [role='listbox'], [role='combobox']") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "[" || e.key === "PageUp") shift(-1);
      else if (e.key === "]" || e.key === "PageDown") shift(1);
      else if (e.key.toLowerCase() === "t") goToday();
      else if (e.key.toLowerCase() === "m") setView("month");
      else if (e.key.toLowerCase() === "y") setView("year");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  /* ------------------------------------------------------------- exports */

  const opts = (): PageOpts => ({ paper, landscape: land, ws, weekNums: wn, accent, holidays, notes, locale: loc, weekLabel: t.weekShort });
  const pages = (all: boolean) => (view === "year" ? [yearSvg(y, opts())] : all ? Array.from({ length: 12 }, (_, i) => monthSvg(y, i, opts())) : [monthSvg(y, m, opts())]);
  const base = view === "year" ? `calendar-${y}` : `calendar-${y}-${String(m + 1).padStart(2, "0")}`;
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
  const doPrint = (all = false) => printSvgPages(pages(all).map((p) => p.svg), paper, land, all ? `calendar-${y}` : base);
  const doPdf = (all = false) => run(all ? "pdfAll" : "pdf", async () => download(await svgPagesToPdf(pages(all), paper, land, all ? `${y}` : base), `${all ? `calendar-${y}-months` : base}.pdf`, "application/pdf"));
  const doPng = () =>
    run("png", async () => {
      const p = pages(false)[0];
      download(await svgToPng(p.svg, p.w, p.h, 2), `${base}.png`, "image/png");
    });

  /* ------------------------------------------------------------- month grid */

  const grid = monthGrid(y, m, ws);
  const order = weekOrder(ws);
  const fmtLong = useMemo(() => new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), [loc]);
  const longDate = (k: string) => {
    const [yy, mm, dd] = k.split("-").map(Number);
    const d = new Date(Date.UTC(2000, mm - 1, dd));
    d.setUTCFullYear(yy);
    return fmtLong.format(d);
  };
  const moveSel = (days: number) => {
    const [yy, mm, dd] = sel.split("-").map(Number);
    const d = new Date(Date.UTC(2000, 0, 1));
    d.setUTCFullYear(yy, mm - 1, dd + days);
    const nk = key({ y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() });
    setSel(nk);
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== m) {
      setY(clampY(d.getUTCFullYear()));
      setM(d.getUTCMonth());
    }
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLButtonElement>(`[data-k="${nk}"]`)?.focus());
  };
  const onGridKey = (e: KeyboardEvent) => {
    const rtl = document.documentElement.dir === "rtl";
    const map: Record<string, number> = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1, ArrowUp: -7, ArrowDown: 7 };
    if (map[e.key] != null) {
      e.preventDefault();
      moveSel(map[e.key]);
    } else if (e.key === "Enter") {
      e.preventDefault();
      noteRef.current?.focus();
    }
  };
  const selInMonth = sel.startsWith(`${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}`);
  const monthPrefix = `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}-`;
  const monthItems = [...new Set([...Object.keys(holidays), ...Object.keys(notes)])].filter((k) => k.startsWith(monthPrefix)).sort();
  const selDoy = (() => {
    const [yy, mm, dd] = sel.split("-").map(Number);
    return { doy: dayOfYear(yy, mm - 1, dd), wk: weekNumber(yy, mm - 1, dd, ws) };
  })();

  const monthView = (
    <div className="space-y-4">
      <div className="panel p-2 sm:p-3">
        <div className={cn("grid gap-px text-center text-xs font-semibold text-text-tertiary", wn ? "grid-cols-[1.75rem_repeat(7,minmax(0,1fr))]" : "grid-cols-7")} aria-hidden="true">
          {wn && <div className="py-2 text-[10px] font-normal">{t.weekShort}</div>}
          {order.map((dow) => (
            <div key={dow} className={cn("py-2", (dow === 0 || dow === 6) && "text-brand-primary")}>
              {N.wdShort[dow]}
            </div>
          ))}
        </div>
        <div ref={gridRef} role="grid" aria-label={`${N.months[m]} ${y}`} onKeyDown={onGridKey} className="space-y-px">
          {grid.map((row, r) => (
            <div key={r} role="row" className={cn("grid gap-px", wn ? "grid-cols-[1.75rem_repeat(7,minmax(0,1fr))]" : "grid-cols-7")}>
              {wn && (
                <div role="rowheader" className="grid place-items-center text-[11px] text-text-tertiary tabular-nums" aria-label={`${t.week} ${weekNumber(row[ws === 1 ? 3 : 0].y, row[ws === 1 ? 3 : 0].m, row[ws === 1 ? 3 : 0].d, ws)}`}>
                  {(() => {
                    const ref = ws === 1 ? row[3] : row.find((x) => x.inMonth) ?? row[0];
                    return weekNumber(ref.y, ref.m, ref.d, ws);
                  })()}
                </div>
              )}
              {row.map((cell) => {
                const k = key(cell);
                const hol = holidays[k];
                const note = notes[k];
                const weekend = cell.dow === 0 || cell.dow === 6;
                return (
                  <button
                    key={k}
                    type="button"
                    role="gridcell"
                    data-k={k}
                    tabIndex={k === sel || (!selInMonth && cell.inMonth && cell.d === 1) ? 0 : -1}
                    aria-selected={k === sel}
                    aria-current={k === today ? "date" : undefined}
                    aria-label={[longDate(k), ...(hol ?? []), note ? `${t.note}: ${note}` : ""].filter(Boolean).join(". ")}
                    onClick={() => setSel(k)}
                    onDoubleClick={() => noteRef.current?.focus()}
                    className={cn(
                      "relative flex min-h-12 min-w-0 flex-col items-start rounded-lg p-1.5 text-start transition-colors sm:min-h-20 sm:p-2 lg:min-h-24",
                      cell.inMonth ? (hol ? "bg-semantic-warning-muted/60" : weekend ? "bg-surface-section" : "bg-surface-card") : "bg-transparent opacity-40",
                      k === sel ? "ring-2 ring-brand-primary" : "hover:ring-1 hover:ring-border-hover",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-7 min-w-7 place-items-center rounded-full px-1 text-sm font-semibold tabular-nums",
                        k === today ? "bg-brand-primary text-white" : hol ? "text-semantic-warning-muted-foreground" : "text-text-primary",
                      )}
                    >
                      {cell.d}
                    </span>
                    {cell.inMonth && hol && <span className="mt-0.5 line-clamp-2 hidden text-[11px] leading-tight text-semantic-warning-muted-foreground sm:block">{hol.join(", ")}</span>}
                    {cell.inMonth && note && <span className="mt-0.5 line-clamp-2 hidden text-[11px] leading-tight text-text-secondary sm:block">{note}</span>}
                    {cell.inMonth && (hol || note) && (
                      <span className="absolute bottom-1.5 end-1.5 flex gap-0.5 sm:hidden" aria-hidden="true">
                        {hol && <span className="h-1.5 w-1.5 rounded-full bg-semantic-warning" />}
                        {note && <span className="h-1.5 w-1.5 rounded-full bg-brand-primary" />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{longDate(sel)}</h3>
          <span className="text-xs text-text-tertiary tabular-nums">{fmt(t.dayInfo, { doy: selDoy.doy, wk: selDoy.wk })}</span>
        </div>
        {holidays[sel] && <p className="text-sm text-semantic-warning-muted-foreground">{holidays[sel].join(", ")}</p>}
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <label className="label" htmlFor="cal-note">
              {t.noteLabel}
            </label>
            <input
              id="cal-note"
              ref={noteRef}
              className="field"
              dir="auto"
              maxLength={200}
              placeholder={t.notePlaceholder}
              value={notes[sel] ?? ""}
              onChange={(e) => setNote(sel, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") gridRef.current?.querySelector<HTMLButtonElement>(`[data-k="${sel}"]`)?.focus();
              }}
            />
          </div>
          {notes[sel] && (
            <IconButton label={t.deleteNote} variant="secondary" size="lg" onClick={() => setNote(sel, "")}>
              <Trash2 />
            </IconButton>
          )}
        </div>
        {monthItems.length > 0 && (
          <ul className="divide-y divide-border border-t border-border pt-1 text-sm">
            {monthItems.map((k) => (
              <li key={k} className="flex gap-3 py-1.5">
                <button type="button" className="w-8 shrink-0 text-start font-semibold text-text-primary tabular-nums hover:text-brand-primary" onClick={() => setSel(k)}>
                  {Number(k.slice(8))}
                </button>
                <span className="min-w-0">
                  {holidays[k] && <span className="text-semantic-warning-muted-foreground">{holidays[k].join(", ")}</span>}
                  {holidays[k] && notes[k] && <span className="text-text-tertiary"> · </span>}
                  {notes[k] && <span className="text-text-secondary">{notes[k]}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  /* ------------------------------------------------------------- year grid */

  const yearView = (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: 12 }, (_, mi) => {
        const g = monthGrid(y, mi, ws, true);
        return (
          <div key={mi} className="panel p-3">
            <button
              type="button"
              onClick={() => {
                setM(mi);
                setView("month");
              }}
              className="mb-1 text-sm font-semibold text-brand-primary hover:underline"
            >
              {N.months[mi]}
            </button>
            <div className="grid grid-cols-7 text-center text-[11px] leading-6" role="presentation">
              {order.map((dow) => (
                <span key={dow} className={cn("font-semibold", dow === 0 || dow === 6 ? "text-brand-primary" : "text-text-tertiary")}>
                  {N.wdNarrow[dow]}
                </span>
              ))}
              {g.flat().map((cell) => {
                const k = key(cell);
                if (!cell.inMonth) return <span key={k} />;
                const hol = holidays[k];
                return (
                  <button
                    key={k}
                    type="button"
                    title={[longDate(k), ...(hol ?? []), notes[k] ?? ""].filter(Boolean).join(" · ")}
                    onClick={() => {
                      setSel(k);
                      setM(mi);
                      setView("month");
                    }}
                    className={cn(
                      "mx-auto grid h-6 w-6 place-items-center rounded-full text-xs tabular-nums",
                      k === today ? "bg-brand-primary font-semibold text-white" : hol ? "bg-semantic-warning-muted font-semibold text-semantic-warning-muted-foreground" : notes[k] ? "font-semibold text-brand-primary underline" : cell.dow === 0 || cell.dow === 6 ? "text-text-secondary" : "text-text-primary",
                    )}
                  >
                    {cell.d}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  const countryOptions = [{ value: "auto", label: fmt(t.countryAuto, { country: country ? (countries.find(([k]) => k === country)?.[1] ?? country) : t.noHolidays }) }, { value: "none", label: t.noHolidays }, ...countries.map(([value, label]) => ({ value, label }))];

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-4">
          <div className="panel flex flex-wrap items-center gap-2">
            <Segmented
              value={view}
              onChange={setView}
              label={t.view}
              options={[
                { value: "month", label: t.month },
                { value: "year", label: t.year },
              ]}
            />
            <div className="flex items-center gap-1">
              <IconButton label={view === "year" ? t.prevYear : t.prevMonth} variant="secondary" onClick={() => shift(-1)}>
                <ChevronLeft className="rtl:-scale-x-100" />
              </IconButton>
              <Button size="sm" variant="secondary" onClick={goToday}>
                {t.today}
              </Button>
              <IconButton label={view === "year" ? t.nextYear : t.nextMonth} variant="secondary" onClick={() => shift(1)}>
                <ChevronRight className="rtl:-scale-x-100" />
              </IconButton>
            </div>
            <h2 className="ms-auto text-lg font-semibold text-text-primary" aria-live="polite">
              {view === "month" ? `${N.months[m]} ` : ""}
              <span dir="ltr">{y}</span>
            </h2>
          </div>
          {view === "month" ? monthView : yearView}
          <p className="text-xs text-text-tertiary">{t.keysHint}</p>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <SettingsCard title={t.settings}>
            <SettingsGroup label={t.dates}>
              <NumberField label={t.yearLabel} value={y} onChange={(v) => v != null && setY(clampY(v))} min={1} max={9999} step={1} />
              <Select
                label={t.holidays}
                value={cc}
                onChange={setCc}
                searchable
                options={countryOptions}
                disabled={!H}
              />
              <Switch checked={obs} onChange={setObs} label={t.observances} />
              <Select
                label={t.weekStart}
                value={wsPick}
                onChange={setWsPick}
                options={[
                  { value: "auto", label: fmt(t.wsAuto, { day: N.wdShort[localeWeekStart(typeof navigator !== "undefined" ? navigator.language : "en")] }) },
                  { value: "1", label: N.wdShort[1] },
                  { value: "0", label: N.wdShort[0] },
                  { value: "6", label: N.wdShort[6] },
                ]}
              />
              <Switch checked={wn} onChange={setWn} label={t.weekNumbers} />
              {wn && <p className="text-xs text-text-tertiary">{ws === 1 ? t.isoHint : t.usHint}</p>}
            </SettingsGroup>
            <SettingsGroup label={t.page}>
              <Segmented value={paper} onChange={setPaper} label={t.paper} showLabel options={[{ value: "a4", label: "A4" }, { value: "letter", label: t.letter }]} />
              <Segmented value={land ? "l" : "p"} onChange={(v) => setLand(v === "l")} label={t.orientation} showLabel options={[{ value: "p", label: t.portrait }, { value: "l", label: t.landscape }]} />
              <ColorField label={t.accent} value={accent} onChange={setAccent} />
            </SettingsGroup>
          </SettingsCard>

          <div className="panel space-y-2">
            <Button variant="primary" className="w-full gap-1.5" onClick={() => doPrint(false)}>
              <Print size={16} aria-hidden="true" />
              {t.print}
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" className="gap-1.5" isLoading={busy === "pdf"} onClick={() => doPdf(false)}>
                <Download size={15} aria-hidden="true" />
                PDF
              </Button>
              <Button variant="secondary" className="gap-1.5" isLoading={busy === "png"} onClick={doPng}>
                <Download size={15} aria-hidden="true" />
                PNG
              </Button>
            </div>
            {view === "month" && (
              <Button variant="ghost" size="sm" className="w-full gap-1.5" isLoading={busy === "pdfAll"} onClick={() => doPdf(true)}>
                <Download size={15} aria-hidden="true" />
                {fmt(t.pdfAllMonths, { year: y })}
              </Button>
            )}
            <ErrorText msg={err} />
            <p className="text-xs text-text-tertiary">{t.credit}</p>
            {Object.keys(notes).length > 0 && (
              <button
                type="button"
                className="text-xs text-text-tertiary underline-offset-2 hover:text-semantic-error hover:underline"
                onClick={() => {
                  if (window.confirm(t.clearNotesConfirm)) {
                    setNotes({});
                    saveLocal(NOTES_KEY, null);
                  }
                }}
              >
                {fmt(t.clearNotes, { n: Object.keys(notes).length })}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
