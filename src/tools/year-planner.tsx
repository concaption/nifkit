"use client";
// Year planner: a set of printable pages (year calendar with your dates, goals by life area, a focus for each month,
// habit trackers, a review page) drawn live while you type. Saved in this browser only.
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, FileText, Image as ImageIcon, Plus, Print, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Checkbox";
import { Textarea } from "@/components/ui/Textarea";
import { intlLocale } from "@/lib/i18n";
import { Check, ChipGroup, Disclosure, EditorLayout, ErrorText, InspectorSection, Segmented, download, fmt, type ToolProps } from "./kit";
import { DataBar } from "./_tk-productivity/BoardBar";
import { printHtml, svgToPng, useLocalDoc } from "./_tk-productivity/store";
import { isRtl } from "./_occasions/text";
import { AREAS, COLORS, MAX_DAYS, MAX_GOALS, MAX_HABITS, PAGES, PAPER, emptyGoals, newYear, parseYear, yearPage, type Area, type FaceId, type Goal, type PageId, type PaperId, type Words, type YearDoc } from "./_occasions/year";

const nextYear = () => {
  const d = new Date();
  return d.getFullYear() + (d.getMonth() >= 9 ? 1 : 0);
};

export default function YearPlanner({ t, c }: ToolProps) {
  const { doc, setDoc, status, checkpoint, ready } = useLocalDoc<YearDoc>("nifkit:year-planner", () => newYear(nextYear()), parseYear);
  const [locale, setLocale] = useState("en");
  const [rtl, setRtl] = useState(false);
  const [at, setAt] = useState<PageId>("calendar");
  const [blank, setBlank] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    setLocale(intlLocale(document.documentElement.lang) || "en");
    setRtl(document.documentElement.dir === "rtl");
  }, []);
  const set = (p: Partial<YearDoc>, history = true) => setDoc((d) => ({ ...d, ...p }), history);
  const goals = (a: Area, v: Goal[], history = true) => setDoc((d) => ({ ...d, goals: { ...d.goals, [a]: v } }), history);

  const words = useMemo<Words>(
    () => ({
      title: t.pageTitle,
      goals: t.page_goals,
      months: t.page_months,
      habits: t.page_habits,
      review: t.page_review,
      dates: t.dates,
      wordLabel: t.word,
      areas: Object.fromEntries(AREAS.map((a) => [a, t[`area_${a}`]])) as Record<Area, string>,
      questions: [t.q1, t.q2, t.q3, t.q4, t.q5],
    }),
    [t],
  );
  // The page follows the script of the interface; typed text keeps its own order inside it.
  const make = (id: PageId) => yearPage(id, doc, words, locale, rtl || isRtl(t.page_goals), blank);
  const cur = doc.pages.includes(at) ? at : doc.pages[0];
  const i = doc.pages.indexOf(cur);
  const page = useMemo(() => (ready ? make(cur) : null), [ready, cur, doc, words, locale, rtl, blank]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Show the page a field belongs to as soon as it is used. */
  const show = (id: PageId) => () => {
    checkpoint();
    if (doc.pages.includes(id)) setAt(id);
  };
  const base = `year-planner-${doc.year}${blank ? "-blank" : ""}`;

  const run = async (kind: "pdf" | "png" | "print") => {
    setBusy(kind);
    setErr("");
    try {
      if (kind === "png") {
        const p = make(cur);
        return download(await svgToPng(p.svg, p.w, p.h, 2.5), `${base}-${cur}.png`, "image/png");
      }
      const pages = doc.pages.map(make);
      if (kind === "print") {
        const size = doc.paper === "letter" ? "letter" : "A4";
        return printHtml(`<!doctype html><title>${base}</title><style>@page{size:${size} portrait;margin:0}body{margin:0}svg{display:block;width:100vw;height:auto;break-after:page;-webkit-print-color-adjust:exact;print-color-adjust:exact}svg:last-child{break-after:auto}</style>${pages.map((p) => p.svg).join("")}`);
      }
      const { PDFDocument } = await import("pdf-lib");
      const pdf = await PDFDocument.create();
      const [pw, ph] = PAPER[doc.paper].pt;
      for (const p of pages) {
        const img = await pdf.embedPng(new Uint8Array(await (await svgToPng(p.svg, p.w, p.h, 2.5)).arrayBuffer()));
        pdf.addPage([pw, ph]).drawImage(img, { x: 0, y: 0, width: pw, height: ph });
      }
      download(new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" }), `${base}.pdf`, "application/pdf");
    } catch {
      setErr(t.saveErr);
    } finally {
      setBusy("");
    }
  };

  const example = () => {
    const ex = t.examples.split("|").map((x) => x.trim());
    const g = emptyGoals();
    AREAS.forEach((a, k) => (g[a] = [{ text: ex[k] ?? "", done: false }]));
    set({ word: t.exampleWord, goals: g, habits: t.exampleHabits.split("|").map((x) => x.trim()).slice(0, 3), months: doc.months.map((m, k) => (k === 0 ? t.exampleMonth : m)) });
  };
  const empty = !doc.word && !doc.months.some(Boolean) && !doc.habits.length && !doc.days.length && AREAS.every((a) => !doc.goals[a].length);
  const done = AREAS.flatMap((a) => doc.goals[a]).filter((g) => g.text.trim());
  const monthName = (m: number) => new Date(doc.year, m, 1).toLocaleDateString(locale, { month: "long" });

  const canvas = (
    <div className="flex h-full w-full min-w-0 flex-col items-center gap-3">
      <div className="flex min-h-0 w-full flex-1 items-center justify-center [container-type:size]">
        {page && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(page.svg)}`} alt={fmt(t.previewAlt, { page: t[`page_${cur}`], year: doc.year })} className="block bg-white shadow-card" style={{ width: `min(100cqw, calc(100cqh * ${page.w / page.h}))`, aspectRatio: `${page.w} / ${page.h}` }} />
        )}
      </div>
      <div className="flex items-center gap-2">
        <IconButton label={t.prevPage} variant="secondary" disabled={i <= 0} onClick={() => setAt(doc.pages[i - 1])}>
          <ChevronLeft className="rtl:rotate-180" />
        </IconButton>
        <span className="min-w-40 text-center text-sm text-text-primary" aria-live="polite">
          {t[`page_${cur}`]} <span className="text-text-tertiary">{fmt(t.pageOf, { n: i + 1, total: doc.pages.length })}</span>
        </span>
        <IconButton label={t.nextPage} variant="secondary" disabled={i >= doc.pages.length - 1} onClick={() => setAt(doc.pages[i + 1])}>
          <ChevronRight className="rtl:rotate-180" />
        </IconButton>
      </div>
    </div>
  );

  const inspector = (
    <>
      <InspectorSection label={t.basics}>
        <div className="space-y-4">
          <NumberField label={t.year} value={doc.year} min={1900} max={2200} onChange={(v) => v && v >= 1900 && v <= 2200 && set({ year: v })} />
          <div>
            <label className="label" htmlFor="yp-word">
              {t.word}
            </label>
            <Input id="yp-word" dir="auto" maxLength={40} value={doc.word} placeholder={t.exampleWord} onFocus={show("calendar")} onChange={(e) => set({ word: e.target.value }, false)} />
          </div>
          {empty && (
            <Button size="sm" variant="secondary" onClick={example}>
              {t.tryExample}
            </Button>
          )}
        </div>
      </InspectorSection>
      <InspectorSection label={t.page_goals}>
        <div className="space-y-2">
          {done.length > 0 && <p className="text-xs text-text-secondary">{fmt(t.progress, { done: done.filter((g) => g.done).length, total: done.length })}</p>}
          {AREAS.map((a, k) => {
            const list = doc.goals[a];
            const rows = list.length < MAX_GOALS ? [...list, { text: "", done: false }] : list;
            return (
              <Disclosure key={a} defaultOpen={k === 0} summary={list.length ? `${t[`area_${a}`]} (${list.length.toLocaleString(locale)})` : t[`area_${a}`]}>
                <ul className="space-y-1.5">
                  {rows.map((g, n) => (
                    <li key={n} className="flex items-center gap-2">
                      <Checkbox checked={g.done} disabled={n >= list.length} onChange={(v) => goals(a, list.map((x, j) => (j === n ? { ...x, done: v } : x)))} aria-label={fmt(t.goalDone, { n: n + 1, area: t[`area_${a}`] })} />
                      <Input
                        dir="auto"
                        maxLength={160}
                        value={g.text}
                        placeholder={n === list.length ? t.addGoal : ""}
                        aria-label={fmt(t.goalN, { n: n + 1, area: t[`area_${a}`] })}
                        onFocus={show("goals")}
                        onChange={(e) => {
                          const v = rows.map((x, j) => (j === n ? { ...x, text: e.target.value } : x));
                          // The empty row at the end only becomes a goal once something is typed.
                          goals(a, n === list.length && !e.target.value ? list : v.slice(0, Math.max(list.length, n + 1)), false);
                        }}
                      />
                      {n < list.length && (
                        <IconButton label={`${c.remove}: ${g.text || t.addGoal}`} size="sm" onClick={() => goals(a, list.filter((_, j) => j !== n))}>
                          <X />
                        </IconButton>
                      )}
                    </li>
                  ))}
                </ul>
              </Disclosure>
            );
          })}
        </div>
      </InspectorSection>
      <InspectorSection label={t.page_months}>
        <Disclosure summary={t.monthsOpen}>
          <div className="space-y-3">
            {doc.months.map((m, k) => (
              <div key={k}>
                <label className="label" htmlFor={`yp-m${k}`}>
                  {monthName(k)}
                </label>
                <Textarea id={`yp-m${k}`} rows={2} dir="auto" maxLength={240} value={m} onFocus={show("months")} onChange={(e) => set({ months: doc.months.map((x, j) => (j === k ? e.target.value : x)) }, false)} />
              </div>
            ))}
          </div>
        </Disclosure>
      </InspectorSection>
      <InspectorSection label={t.page_habits}>
        <div className="space-y-2">
          {doc.habits.map((h, k) => (
            <div key={k} className="flex items-center gap-2">
              <Input dir="auto" maxLength={40} value={h} aria-label={fmt(t.habitN, { n: k + 1 })} onFocus={show("habits")} onChange={(e) => set({ habits: doc.habits.map((x, j) => (j === k ? e.target.value : x)) }, false)} />
              <IconButton label={`${c.remove}: ${h || fmt(t.habitN, { n: k + 1 })}`} size="sm" onClick={() => set({ habits: doc.habits.filter((_, j) => j !== k) })}>
                <X />
              </IconButton>
            </div>
          ))}
          {doc.habits.length < MAX_HABITS && (
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => (show("habits")(), set({ habits: [...doc.habits, ""] }, false))}>
              <Plus size={15} aria-hidden="true" />
              {t.addHabit}
            </Button>
          )}
        </div>
      </InspectorSection>
      <InspectorSection label={t.dates}>
        <div className="space-y-3">
          {doc.days.map((d, k) => (
            <div key={k} className="flex items-start gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Input dir="auto" maxLength={60} value={d.label} placeholder={t.dateLabel} aria-label={t.dateLabel} onFocus={show("calendar")} onChange={(e) => set({ days: doc.days.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)) }, false)} />
                <DatePicker size="sm" aria-label={`${t.date}: ${d.label}`} value={`${doc.year}-${d.d}`} onChange={(v) => v && set({ days: doc.days.map((x, j) => (j === k ? { ...x, d: v.slice(5) } : x)) })} />
              </div>
              <IconButton label={`${c.remove}: ${d.label || t.date}`} size="sm" onClick={() => set({ days: doc.days.filter((_, j) => j !== k) })}>
                <X />
              </IconButton>
            </div>
          ))}
          {doc.days.length < MAX_DAYS && (
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => (show("calendar")(), set({ days: [...doc.days, { d: "01-01", label: "" }] }, false))}>
              <Plus size={15} aria-hidden="true" />
              {t.addDate}
            </Button>
          )}
        </div>
      </InspectorSection>
      <InspectorSection label={t.look}>
        <div className="space-y-4">
          <fieldset>
            <legend className="label">{t.pagesToPrint}</legend>
            {PAGES.map((p) => (
              <div key={p}>
                <Check label={t[`page_${p}`]} v={doc.pages.includes(p)} disabled={doc.pages.length === 1 && doc.pages[0] === p} set={(on) => set({ pages: PAGES.filter((x) => (x === p ? on : doc.pages.includes(x))) })} />
              </div>
            ))}
          </fieldset>
          <ChipGroup<string> size="sm" label={t.color} showLabel value={doc.color} onChange={(color) => set({ color })} options={COLORS.map((x) => ({ value: x.id, label: t[`color_${x.id}`] }))} />
          <ChipGroup<FaceId> size="sm" label={t.font} showLabel value={doc.face} onChange={(face) => set({ face })} options={(["sans", "serif", "round"] as const).map((f) => ({ value: f, label: t[`font_${f}`] }))} />
          <Segmented<PaperId> size="sm" label={t.paper} value={doc.paper} onChange={(paper) => set({ paper })} options={[{ value: "a4", label: "A4" }, { value: "letter", label: "US Letter" }]} />
          <Select
            label={t.weekStarts}
            size="sm"
            value={String(doc.weekStart)}
            onChange={(v) => set({ weekStart: Number(v) as 0 | 1 | 6 })}
            options={[1, 0, 6].map((d) => ({ value: String(d), label: new Date(2023, 0, 1 + d).toLocaleDateString(locale, { weekday: "long" }) }))}
          />
          <Check label={t.blank} v={blank} set={setBlank} />
        </div>
      </InspectorSection>
      <div className="z-10 -mx-4 -mb-4 space-y-2 border-t border-border bg-surface-card p-4 md:sticky md:-bottom-5 md:-mx-5 md:-mb-5 md:px-5">
        <Button variant="primary" className="w-full gap-1.5" isLoading={busy === "pdf"} onClick={() => run("pdf")}>
          <FileText size={16} aria-hidden="true" />
          {t.savePdf}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => run("print")}>
            <Print size={15} aria-hidden="true" />
            {t.print}
          </Button>
          <Button size="sm" variant="secondary" className="gap-1.5" isLoading={busy === "png"} aria-label={t.savePng} title={t.savePng} onClick={() => run("png")}>
            <ImageIcon size={15} aria-hidden="true" />
            PNG
          </Button>
        </div>
      </div>
    </>
  );

  return (
    <div className="space-y-4">
      <EditorLayout canvas={canvas} inspector={inspector} inspectorLabel={t.settings} />
      <ErrorText msg={err} />
      <DataBar
        t={t}
        c={c}
        status={status}
        onImport={(txt) => {
          const d = parseYear(JSON.parse(txt));
          if (!d) return t.importBad;
          setDoc(d);
          return null;
        }}
        exports={[{ label: t.backup, run: () => download(JSON.stringify({ app: "nifkit-year-planner", ...doc }, null, 2), `year-planner-${doc.year}.json`, "application/json") }]}
      />
    </div>
  );
}
