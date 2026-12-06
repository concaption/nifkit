"use client";
// Quran memorisation (hifz) helper: pick a surah and ayah range, then practise with words hidden (all,
// every other word, all but the first letter, or the whole ayah until tapped), tap any blank to reveal it,
// count repetitions per ayah, mark ayahs memorised and revise them on a simple spaced-repetition schedule
// (Good / Hard / Forgot). Progress per surah and the schedule stay in this browser (backup as JSON).
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BookOpen, CalendarClock, Check, ChevronLeft, ChevronRight, Download, Eye, EyeOff, Info, Repeat, RotateCcw, Trash2, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { num, pageLang } from "./_faith/format";
import { useArabicFont } from "./_islamic-2/arabic-font";
import { TOTAL_AYAHS, arabicWords, ayahCount, firstLetter, isRef, letterCount, refKey, splitBasmala, surahMeta, type Ref } from "./_quran/core";
import { KEYS, pickTranslation, readJson, toolLink, trFont, useSurahs, useTranslations, writeJson } from "./_quran/data";
import { dueGroups, localDay, newItem, perSurah, review, sanitize, type Grade, type Store } from "./_quran/srs";
import { Basmala, Sources, TrNotes, refLabel, surahOptions } from "./_quran/ui";

type Mode = "show" | "first" | "alternate" | "hide" | "reveal";
const MODES: Mode[] = ["show", "first", "alternate", "hide", "reveal"];
type S = { s: number; from: number; to: number; mode: Mode; swap: boolean; target: number; one: boolean; tr: boolean; trId: string; size: number };
const DEF: S = { s: 67, from: 1, to: 5, mode: "first", swap: false, target: 5, one: false, tr: false, trId: "auto", size: 30 };

export default function QuranMemorization({ t }: ToolProps) {
  const lang = pageLang();
  const font = useArabicFont("quran");
  const [s, set, reset, changed] = useStoredSettings<S>("quran-memorization", DEF);
  const translations = useTranslations();
  const trDef = pickTranslation(translations, s.trId, lang);
  const [store, setStore] = useState<Store>({});
  const [reps, setReps] = useState<Record<string, number>>({});
  const [shownWords, setShownWords] = useState<Set<string>>(new Set());
  const [focusIdx, setFocusIdx] = useState(0);
  const [today, setToday] = useState(0);
  const [flash, setFlash] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setToday(localDay());
    setStore(sanitize(readJson<unknown>(KEYS.hifz, {})));
    const q = new URLSearchParams(location.search);
    const sr = Number(q.get("s"));
    const a = Number(q.get("a"));
    if (isRef({ s: sr, a: a || 1 })) {
      const from = a || 1;
      set({ s: sr, from, to: Math.min(ayahCount(sr), from + 4) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = (next: Store) => {
    setStore(next);
    writeJson(KEYS.hifz, next);
  };

  const count = ayahCount(s.s);
  const from = Math.min(Math.max(1, s.from), count);
  const to = Math.min(Math.max(from, s.to), count);
  const refs: Ref[] = useMemo(() => Array.from({ length: to - from + 1 }, (_, i) => ({ s: s.s, a: from + i })), [s.s, from, to]);
  const { data, ready, error } = useSurahs([s.s], s.tr && trDef ? trDef.path : null);
  const doc = data.get(s.s);
  useEffect(() => {
    setShownWords(new Set());
    setFocusIdx(0);
  }, [s.s, from, to, s.mode, s.swap]);

  const setRange = (sr: number, f: number, tt: number) => set({ s: sr, from: f, to: tt });
  const say = (m: string) => {
    setFlash(m);
    window.setTimeout(() => setFlash((x) => (x === m ? "" : x)), 2500);
  };
  const toggleWord = (k: string) =>
    setShownWords((cur) => {
      const n = new Set(cur);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const revealAyah = (k: string, words: number, on: boolean) =>
    setShownWords((cur) => {
      const n = new Set(cur);
      for (let i = -1; i < words; i++) (on ? n.add(`${k}#${i}`) : n.delete(`${k}#${i}`));
      return n;
    });
  const memorised = (r: Ref) => !!store[refKey(r)];
  const toggleMem = (r: Ref) => {
    const k = refKey(r);
    const next = { ...store };
    if (next[k]) delete next[k];
    else next[k] = newItem(today);
    save(next);
  };
  const markAll = (on: boolean) => {
    const next = { ...store };
    for (const r of refs) {
      const k = refKey(r);
      if (on && !next[k]) next[k] = newItem(today);
      if (!on) delete next[k];
    }
    save(next);
  };
  const bump = (k: string) => setReps((r) => ({ ...r, [k]: (r[k] ?? 0) + 1 }));

  // ---------------------------------------------------------------- one ayah, masked
  const renderAyah = (r: Ref, big = false) => {
    const k = refKey(r);
    const raw = doc?.ar[r.a - 1] ?? "";
    const { basmala, rest } = splitBasmala(r.s, r.a, raw);
    const words = arabicWords(rest);
    const whole = shownWords.has(`${k}#-1`);
    const hidden = (i: number) => {
      if (whole || shownWords.has(`${k}#${i}`)) return false;
      if (s.mode === "hide" || s.mode === "first") return true;
      if (s.mode === "alternate") return i % 2 === (s.swap ? 0 : 1);
      return false;
    };
    const blurred = s.mode === "reveal" && !whole;
    const n = reps[k] ?? 0;
    const done = n >= s.target;
    return (
      <div key={k} className={cn("space-y-2 border-b border-border pb-4 last:border-0", big && "border-0")}>
        {basmala && r.a === from && <Basmala text={basmala} />}
        <p
          lang="ar"
          dir="rtl"
          className={cn("text-start leading-[2.3] text-text-primary [overflow-wrap:anywhere]", blurred && "cursor-pointer select-none blur-md")}
          onClick={blurred ? () => revealAyah(k, words.length, true) : undefined}
          role={blurred ? "button" : undefined}
          tabIndex={blurred ? 0 : undefined}
          aria-label={blurred ? fmt(t.revealAyah, { ref: refLabel(r.s, r.a) }) : undefined}
          onKeyDown={blurred ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), revealAyah(k, words.length, true)) : undefined}
        >
          {words.map((w, i) => {
            const h = hidden(i);
            return (
              <span key={i}>
                {h ? (
                  <button type="button" onClick={() => toggleWord(`${k}#${i}`)} className="inline-flex items-baseline rounded-md align-baseline text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-brand-primary" aria-label={t.revealWord}>
                    {s.mode === "first" && <span>{firstLetter(w)}</span>}
                    <span aria-hidden="true" className="mx-0.5 inline-block h-[0.8em] rounded-sm border-b-2 border-dashed border-brand-primary/50 bg-surface-section" style={{ width: `${Math.max(1, letterCount(w) * 0.42)}em` }} />
                  </button>
                ) : s.mode !== "show" && s.mode !== "reveal" && !whole && shownWords.has(`${k}#${i}`) ? (
                  <button type="button" onClick={() => toggleWord(`${k}#${i}`)} className="rounded-md bg-brand-primary-light outline-none focus-visible:ring-2 focus-visible:ring-brand-primary" aria-label={t.hideWord}>
                    {w}
                  </button>
                ) : (
                  w
                )}{" "}
              </span>
            );
          })}
          <span className="mx-1 inline-flex h-[1.5em] min-w-[1.5em] items-center justify-center rounded-full border border-brand-primary/40 px-1 align-middle text-[0.55em] text-brand-primary" aria-hidden="true">
            {new Intl.NumberFormat("ar-EG").format(r.a)}
          </span>
        </p>
        {s.tr && doc?.tr?.[r.a - 1] && (
          <div>
            <p lang={trDef?.lang} dir={trDef?.dir} className="text-sm leading-relaxed text-text-secondary" style={trFont(trDef?.lang)}>
              {doc.tr[r.a - 1]}
            </p>
            <TrNotes tr={trDef} notes={doc.notes?.[r.a - 1]} t={t} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2" style={{ fontSize: "1rem" }}>
          <span className="me-auto text-xs tabular-nums text-text-tertiary" dir="ltr">
            {r.s}:{r.a}
          </span>
          <Button type="button" size="sm" variant={done ? "primary" : "secondary"} className="gap-1.5 tabular-nums" onClick={() => bump(k)} aria-label={fmt(t.repeatAria, { n: n + 1 })}>
            {done ? <Check size={14} aria-hidden="true" /> : <Repeat size={14} aria-hidden="true" />}
            {fmt(t.repCount, { n: num(n, lang), target: num(s.target, lang) })}
          </Button>
          {n > 0 && (
            <IconButton size="sm" label={t.resetReps} onClick={() => setReps((x) => ({ ...x, [k]: 0 }))}>
              <RotateCcw size={14} />
            </IconButton>
          )}
          {s.mode !== "show" && (
            <IconButton size="sm" label={whole ? t.hideAyah : t.showAyah} onClick={() => revealAyah(k, words.length, !whole)}>
              {whole ? <EyeOff size={15} /> : <Eye size={15} />}
            </IconButton>
          )}
          <Button type="button" size="sm" variant={memorised(r) ? "primary" : "ghost"} className="gap-1.5" aria-pressed={memorised(r)} onClick={() => toggleMem(r)}>
            <Check size={14} aria-hidden="true" />
            {memorised(r) ? t.memorised : t.markMemorised}
          </Button>
        </div>
      </div>
    );
  };

  // ---------------------------------------------------------------- progress + revision
  const counts = useMemo(() => perSurah(store), [store]);
  const total = Object.keys(store).length;
  const due = useMemo(() => (today ? dueGroups(store, today) : []), [store, today]);
  const upcoming = useMemo(() => (today ? dueGroups(store, today + 7).filter((g) => g.due > today) : []), [store, today]);
  const dueLabel = (d: number) => (d === today ? t.dueToday : d < today ? fmt(t.overdue, { n: num(today - d, lang) }) : fmt(t.inDays, { n: num(d - today, lang) }));
  const grade = (keys: string[], g: Grade) => {
    const next = { ...store };
    let nd = 0;
    for (const k of keys) {
      if (!next[k]) continue;
      next[k] = review(next[k], g, today);
      nd = next[k].due;
    }
    save(next);
    say(fmt(t.nextReview, { when: dueLabel(nd) }));
  };
  const practise = (sr: number, f: number, tt: number) => {
    set({ s: sr, from: f, to: tt, mode: s.mode === "show" ? "hide" : s.mode });
    topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const importFile = async (f: File) => {
    try {
      const j = JSON.parse(await f.text()) as { hifz?: unknown };
      const imported = sanitize(j.hifz ?? j);
      save({ ...store, ...imported });
      say(fmt(t.imported, { n: num(Object.keys(imported).length, lang) }));
    } catch {
      say(t.importError);
    }
  };

  const style = { "--ar": font } as CSSProperties;
  const memInRange = refs.filter(memorised).length;
  const list = s.one ? [refs[Math.min(focusIdx, refs.length - 1)]] : refs;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start [&_[lang=ar]]:[font-family:var(--ar)]" style={style}>
      <div className="min-w-0 space-y-4" ref={topRef}>
        <div className="panel space-y-3">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <Select label={t.surah} value={String(s.s)} onChange={(v) => setRange(+v, 1, Math.min(ayahCount(+v), 5))} options={surahOptions(t, lang)} searchable />
            <NumberField label={t.from} value={from} onChange={(v) => v !== null && set({ from: v, to: Math.max(v, to) })} min={1} max={count} />
            <NumberField label={t.to} value={to} onChange={(v) => v !== null && set({ to: v })} min={from} max={count} />
          </div>
          <Segmented label={t.mode} showLabel value={s.mode} onChange={(v) => set({ mode: v })} options={MODES.map((m) => ({ value: m, label: t[`mode_${m}`] }))} />
          <p className="text-xs text-text-tertiary">{t[`modeHint_${s.mode}`]}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setRange(s.s, 1, count)}>
              {fmt(t.wholeSurah, { n: num(count, lang) })}
            </Button>
            {s.mode !== "show" && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setShownWords(new Set())}>
                {t.hideAgain}
              </Button>
            )}
            {s.mode === "alternate" && (
              <Button type="button" size="sm" variant="ghost" onClick={() => set({ swap: !s.swap })}>
                {t.swapWords}
              </Button>
            )}
            <a href={toolLink("quran-recitation", `?s=${s.s}&a=${from}&to=${to}`)} className="inline-flex h-8 items-center rounded-lg px-2.5 text-[13px] font-medium text-brand-primary hover:bg-brand-primary-light">
              {t.listenRange}
            </a>
          </div>
        </div>

        <section className="panel space-y-4" aria-busy={!ready && !error} style={{ fontSize: `${s.size}px` }}>
          <div className="flex flex-wrap items-center justify-between gap-2" style={{ fontSize: "1rem" }}>
            <h2 className="text-sm font-semibold text-text-primary">
              {surahMeta(s.s).name} {s.s}:{from}-{to}
            </h2>
            <span className="text-xs text-text-tertiary" aria-live="polite">
              {fmt(t.memInRange, { n: num(memInRange, lang), total: num(refs.length, lang) })}
            </span>
          </div>
          {error && <p className="text-sm text-semantic-error">{fmt(t.loadError, { e: error })}</p>}
          {!ready && !error && <div className="h-64 skeleton rounded-xl" />}
          {ready && list.map((r) => renderAyah(r, s.one))}
          {ready && s.one && (
            <div className="flex items-center justify-between gap-2" style={{ fontSize: "1rem" }}>
              <Button type="button" size="sm" variant="secondary" className="gap-1" disabled={focusIdx <= 0} onClick={() => setFocusIdx((i) => i - 1)}>
                <ChevronLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
                {t.prevAyah}
              </Button>
              <span className="text-xs tabular-nums text-text-tertiary">
                {num(Math.min(focusIdx, refs.length - 1) + 1, lang)} / {num(refs.length, lang)}
              </span>
              <Button type="button" size="sm" variant="primary" className="gap-1" disabled={focusIdx >= refs.length - 1} onClick={() => setFocusIdx((i) => i + 1)}>
                {t.nextAyah}
                <ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" />
              </Button>
            </div>
          )}
          {ready && (
            <div className="flex flex-wrap gap-2 border-t border-border pt-3" style={{ fontSize: "1rem" }}>
              <Button type="button" size="sm" variant="secondary" onClick={() => markAll(true)} disabled={memInRange === refs.length}>
                {t.markAll}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setReps({})}>
                {t.resetAllReps}
              </Button>
            </div>
          )}
          <div style={{ fontSize: "1rem" }}>
            <Sources ar={doc?.arDoc} tr={s.tr ? doc?.trDoc : null} t={t} />
          </div>
        </section>

        <section className="panel space-y-3" aria-labelledby="hifz-rev">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="hifz-rev" className="flex items-center gap-2 text-sm font-semibold text-text-primary">
              <CalendarClock size={16} aria-hidden="true" className="text-brand-primary" />
              {t.revision}
            </h2>
            <span className="text-xs text-semantic-success" aria-live="polite">
              {flash}
            </span>
          </div>
          {total === 0 ? (
            <p className="text-sm text-text-tertiary">{t.noneMemorised}</p>
          ) : due.length === 0 ? (
            <p className="text-sm text-text-secondary">{t.nothingDue}</p>
          ) : (
            <ul className="space-y-2">
              {due.map((g) => (
                <li key={g.keys[0]} className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-2.5">
                  <div className="me-auto min-w-0">
                    <p className="text-sm font-medium text-text-primary" dir="ltr">
                      {surahMeta(g.s).name} {g.s}:{g.from}
                      {g.to > g.from ? `-${g.to}` : ""}
                    </p>
                    <p className={cn("text-xs", g.due < today ? "text-semantic-warning" : "text-text-tertiary")}>{dueLabel(g.due)}</p>
                  </div>
                  <Button type="button" size="sm" variant="ghost" onClick={() => practise(g.s, g.from, g.to)}>
                    {t.practise}
                  </Button>
                  <div className="flex gap-1" role="group" aria-label={t.howWell}>
                    <Button type="button" size="sm" variant="secondary" onClick={() => grade(g.keys, "again")}>
                      {t.grade_again}
                    </Button>
                    <Button type="button" size="sm" variant="secondary" onClick={() => grade(g.keys, "hard")}>
                      {t.grade_hard}
                    </Button>
                    <Button type="button" size="sm" variant="primary" onClick={() => grade(g.keys, "good")}>
                      {t.grade_good}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {upcoming.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-text-tertiary">{fmt(t.upcoming, { n: num(upcoming.length, lang) })}</summary>
              <ul className="mt-2 space-y-1 text-text-secondary">
                {upcoming.map((g) => (
                  <li key={g.keys[0]} className="flex justify-between gap-2">
                    <span dir="ltr">
                      {surahMeta(g.s).name} {g.s}:{g.from}
                      {g.to > g.from ? `-${g.to}` : ""}
                    </span>
                    <span className="text-xs text-text-tertiary">{dueLabel(g.due)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="text-xs text-text-tertiary">{t.srsHint}</p>
        </section>

        <section className="panel space-y-3" aria-labelledby="hifz-prog">
          <h2 id="hifz-prog" className="text-sm font-semibold text-text-primary">
            {t.progress}
          </h2>
          <Stats>
            <Stat label={t.statAyahs} value={`${num(total, lang)} / ${num(TOTAL_AYAHS, lang)}`} />
            <Stat label={t.statSurahs} value={num([...counts.entries()].filter(([sn, n]) => n === ayahCount(sn)).length, lang)} />
            <Stat label={t.statDue} value={num(due.reduce((n, g) => n + g.keys.length, 0), lang)} />
          </Stats>
          {counts.size > 0 && (
            <ul className="space-y-2">
              {[...counts.entries()]
                .sort((a, b) => a[0] - b[0])
                .map(([sn, n]) => {
                  const all = ayahCount(sn);
                  return (
                    <li key={sn} className="flex items-center gap-2">
                      <button type="button" className="min-w-0 flex-1 text-start" onClick={() => setRange(sn, 1, all)}>
                        <span className="flex justify-between gap-2 text-sm text-text-secondary">
                          <span className="truncate">
                            {num(sn, lang)}. {surahMeta(sn).name}
                          </span>
                          <span className="tabular-nums text-text-tertiary">
                            {num(n, lang)} / {num(all, lang)}
                          </span>
                        </span>
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-section">
                          <span className="block h-full bg-brand-primary" style={{ width: `${(n / all) * 100}%` }} />
                        </span>
                      </button>
                      <IconButton
                        size="sm"
                        variant="danger"
                        label={fmt(t.clearSurah, { name: surahMeta(sn).name })}
                        onClick={() => {
                          if (!window.confirm(fmt(t.clearSurahConfirm, { name: surahMeta(sn).name }))) return;
                          const next = { ...store };
                          for (const k of Object.keys(next)) if (k.startsWith(`${sn}:`)) delete next[k];
                          save(next);
                        }}
                      >
                        <Trash2 size={14} />
                      </IconButton>
                    </li>
                  );
                })}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" disabled={!total} onClick={() => download(JSON.stringify({ app: "nifkit quran-memorization", version: 1, hifz: store }, null, 1), "quran-hifz-progress.json", "application/json")}>
              <Download size={14} aria-hidden="true" />
              {t.backup}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => fileRef.current?.click()}>
              <Upload size={14} aria-hidden="true" />
              {t.restore}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              aria-label={t.restore}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importFile(f);
                e.target.value = "";
              }}
            />
          </div>
        </section>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.practiceGroup}>
          <NumberField label={t.target} hint={t.targetHint} value={s.target} onChange={(v) => v !== null && set({ target: Math.max(1, Math.min(100, v)) })} min={1} max={100} />
          <Toggle label={t.oneAtATime} hint={t.oneAtATimeHint} v={s.one} set={(v) => set({ one: v })} />
        </Group>
        <Group title={t.display}>
          <Slider label={t.size} value={s.size} onChange={(v) => set({ size: v })} min={18} max={56} step={2} showValue formatValue={(v) => `${v}px`} />
          <Toggle label={t.showTr} hint={trDef ? trDef.name : undefined} v={s.tr} set={(v) => set({ tr: v })} />
          {s.tr && (
            <Select label={t.translation} value={trDef ? trDef.id : ""} onChange={(v) => set({ trId: v })} options={translations.map((x) => ({ value: x.id, label: x.name, description: `${x.lang} · ${x.license}` }))} />
          )}
        </Group>
        <Note icon={<BookOpen size={15} />}>{t.textNote}</Note>
      </SettingsPanel>
      <div className="lg:col-span-2">
        <Note icon={<Info size={15} />}>{t.howItWorks}</Note>
      </div>
    </div>
  );
}
