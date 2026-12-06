"use client";
// Quran search: the Arabic text with harakat, Quranic marks and tatweel ignored and alif / ya / ta marbuta
// forms folded (optionally Uthmani vs modern spelling too), or the English translation. Results show the
// reference, the match highlighted, counts per surah and a link into the quran reader. All 114 surahs
// load once from this site (about 3 MB) the first time you search; the search itself runs in the browser.
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { BookOpen, ExternalLink, Info, Search } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { num, pageLang } from "./_faith/format";
import { useArabicFont } from "./_islamic-2/arabic-font";
import { hasArabic, highlightRanges, indexText, parseRef, search, splitBasmala, surahMeta, type Indexed, type SearchOpts } from "./_quran/core";
import { loadAll, pickTranslation, toolLink, trFont, useTranslations, type SurahText } from "./_quran/data";
import { Sources, TrNotes, refLabel, surahOptions, trWithNotes } from "./_quran/ui";

type Lang = "auto" | "ar" | "en";
type S = { lang: Lang; whole: boolean; loose: boolean; showTr: boolean; tr: string };
const DEF: S = { lang: "auto", whole: false, loose: true, showTr: true, tr: "auto" };
const PAGE = 50;

function Marked({ text, ranges }: { text: string; ranges: [number, number][] }) {
  if (!ranges.length) return <>{text}</>;
  const out: ReactNode[] = [];
  let at = 0;
  ranges.forEach(([a, b], i) => {
    if (a > at) out.push(text.slice(at, a));
    out.push(
      <mark key={i} className="rounded bg-brand-primary-light text-brand-primary">
        {text.slice(a, b)}
      </mark>,
    );
    at = b;
  });
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

export default function QuranSearch({ t, c }: ToolProps) {
  const lang = pageLang();
  const font = useArabicFont("quran");
  const [s, set, reset, changed] = useStoredSettings<S>("quran-search", DEF);
  const translations = useTranslations();
  const tr = pickTranslation(translations, s.tr, lang) ?? translations[0];
  const [q, setQ] = useState("");
  const [surah, setSurah] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [raw, setRaw] = useState<SurahText[] | null>(null);
  const [loading, setLoading] = useState<number | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    const p = new URLSearchParams(location.search).get("q");
    if (p) setQ(p.slice(0, 200));
  }, []);
  const ensure = () => {
    if (raw || loading !== null) return;
    setLoading(0);
    setErr("");
    loadAll(tr?.path ?? null, (n) => setLoading(n)).then(
      (d) => {
        setRaw(d);
        setLoading(null);
      },
      (e: Error) => {
        setErr(e.message);
        setLoading(null);
      },
    );
  };
  useEffect(() => {
    if (q.trim()) ensure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  // Translation changed: reload so English search and display use it.
  useEffect(() => {
    setRaw(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tr?.path]);
  useEffect(() => {
    if (!raw && q.trim() && loading === null) ensure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw]);
  useEffect(() => {
    setShown(PAGE);
    try {
      const u = new URL(location.href);
      if (q.trim()) u.searchParams.set("q", q.trim());
      else u.searchParams.delete("q");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    } catch {
      /* ignore */
    }
  }, [q, surah, s.whole, s.loose, s.lang]);

  const mode: "ar" | "en" = s.lang === "auto" ? (hasArabic(q) ? "ar" : "en") : s.lang;
  const opts: SearchOpts = { lang: mode, whole: s.whole, loose: mode === "ar" && s.loose };
  // Arabic verse text as searched and shown: the basmala Tanzil prefixes to ayah 1 is left out (it is searched at 1:1 and 27:30).
  const verses = useMemo(() => (raw ? raw.flatMap((d) => d.ar.map((text, i) => ({ s: d.s, a: i + 1, ar: splitBasmala(d.s, i + 1, text).rest, en: d.tr?.[i] ?? "", notes: d.notes?.[i] ?? null }))) : []), [raw]);
  const index = useMemo<Indexed[]>(() => {
    if (!verses.length) return [];
    const src = surah ? verses.filter((v) => v.s === +surah) : verses;
    return src.map((v) => {
      const text = mode === "ar" ? v.ar : v.en;
      return { s: v.s, a: v.a, text, norm: indexText(text, opts) };
    });
  }, [verses, surah, mode, opts.loose]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = useMemo(() => search(index, q, opts), [index, q, mode, s.whole, opts.loose]); // eslint-disable-line react-hooks/exhaustive-deps
  const byRef = useMemo(() => new Map(verses.map((v) => [`${v.s}:${v.a}`, v])), [verses]);
  const jump = parseRef(q);
  const plain = useMemo(
    () => res.hits.map((h) => { const v = byRef.get(`${h.s}:${h.a}`)!; return `${refLabel(h.s, h.a)}\n${v.ar}${v.en ? `\n${trWithNotes(v.en, v.notes)}` : ""}`; }).join("\n\n") + (res.hits.length ? `\n\n${t.copyArabic}: Tanzil Project (tanzil.net), CC BY 3.0${tr ? `\n${t.copyTranslation}: ${tr.name}` : ""}` : ""),
    [res, byRef], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const style = { "--ar": font } as CSSProperties;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start [&_[lang=ar]]:[font-family:var(--ar)]" style={style}>
      <div className="min-w-0 space-y-4">
        <div className="panel space-y-3">
          <SearchInput value={q} onChange={setQ} placeholder={t.placeholder} ariaLabel={t.query} debounceMs={250} autoFocus />
          <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end">
            <Segmented label={t.searchIn} value={s.lang} onChange={(v) => set({ lang: v })} options={[{ value: "auto", label: t.lang_auto }, { value: "ar", label: t.lang_ar }, { value: "en", label: t.lang_en }]} />
            <Select label={t.inSurah} value={surah} onChange={setSurah} options={[{ value: "", label: t.allSurahs }, ...surahOptions(t, lang)]} searchable size="sm" />
          </div>
          {jump?.a && (
            <a href={toolLink("quran", `?s=${jump.s}&a=${jump.a}`)} className="inline-flex items-center gap-1.5 text-sm text-brand-primary underline-offset-2 hover:underline">
              <BookOpen size={15} aria-hidden="true" />
              {fmt(t.openRef, { ref: refLabel(jump.s, jump.a) })}
            </a>
          )}
        </div>

        <section className="panel space-y-4" aria-live="polite" aria-busy={loading !== null}>
          {loading !== null && (
            <div className="space-y-2">
              <p className="text-sm text-text-secondary">{fmt(t.loading, { n: num(loading, lang), total: num(114, lang) })}</p>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-section">
                <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${(loading / 114) * 100}%` }} />
              </div>
            </div>
          )}
          {err && <p className="text-sm text-semantic-error">{fmt(t.loadError, { e: err })}</p>}
          {!q.trim() && (
            <div className="flex items-start gap-3 text-sm text-text-secondary">
              <Search size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-text-tertiary" />
              <div className="space-y-2">
                <p>{t.empty}</p>
                <div className="flex flex-wrap gap-2">
                  {["الرحمن", "صبر", "الصلاة", "mercy", "patience", "2:255"].map((x) => (
                    <Button key={x} type="button" size="sm" variant="secondary" onClick={() => setQ(x)}>
                      <span lang={hasArabic(x) ? "ar" : undefined} dir="auto">
                        {x}
                      </span>
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {raw && q.trim() && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-text-primary">
                  {res.total ? fmt(t.summary, { total: num(res.total, lang), ayahs: num(res.hits.length, lang), surahs: num(res.perSurah.size, lang) }) : t.noResults}
                </p>
                {res.hits.length > 0 && <CopyButton text={plain} c={c} label={t.copyResults} />}
              </div>
              {res.perSurah.size > 1 && (
                <details className="group rounded-xl border border-border bg-surface-section p-3" open={res.perSurah.size <= 12}>
                  <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t.perSurah}</summary>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {[...res.perSurah.entries()].map(([sn, p]) => (
                      <li key={sn}>
                        <button type="button" onClick={() => setSurah(String(sn))} className="rounded-full border border-border bg-surface-card px-2.5 py-1 text-xs text-text-secondary hover:border-border-hover hover:text-text-primary" title={fmt(t.ayahsWith, { n: num(p.ayahs, lang) })}>
                          {num(sn, lang)}. {surahMeta(sn).name} <span className="font-semibold tabular-nums text-brand-primary">{num(p.count, lang)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {surah && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setSurah("")}>
                  {t.showAll}
                </Button>
              )}
              <ol className="space-y-3">
                {res.hits.slice(0, shown).map((h) => {
                  const v = byRef.get(`${h.s}:${h.a}`)!;
                  return (
                    <li key={`${h.s}:${h.a}`} className="space-y-1.5 border-b border-border pb-3 last:border-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-tertiary">
                        <a href={toolLink("quran", `?s=${h.s}&a=${h.a}`)} className="inline-flex items-center gap-1 font-medium text-brand-primary underline-offset-2 hover:underline" dir="ltr">
                          {refLabel(h.s, h.a)}
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                        {h.count > 1 && <span>{fmt(t.timesInAyah, { n: num(h.count, lang) })}</span>}
                      </div>
                      <p lang="ar" dir="rtl" className="text-start text-2xl leading-[2.1] text-text-primary [overflow-wrap:anywhere]">
                        <Marked text={v.ar} ranges={mode === "ar" ? highlightRanges(v.ar, q, opts) : []} />
                      </p>
                      {(s.showTr || mode === "en") && v.en && (
                        <div>
                          <p lang={tr?.lang ?? "en"} dir={tr?.dir ?? "ltr"} className={cn("text-sm leading-relaxed text-text-secondary")} style={trFont(tr?.lang)}>
                            <Marked text={v.en} ranges={mode === "en" ? highlightRanges(v.en, q, opts) : []} />
                          </p>
                          <TrNotes tr={tr} notes={v.notes} t={t} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {res.hits.length > shown && (
                <Button type="button" variant="secondary" className="w-full" onClick={() => setShown((n) => n + PAGE * 2)}>
                  {fmt(t.showMore, { n: num(res.hits.length - shown, lang) })}
                </Button>
              )}
              <Sources ar={raw[0]?.arDoc} tr={raw[0]?.trDoc} t={t} />
            </>
          )}
        </section>
        <Note icon={<Info size={15} />}>{t.howItWorks}</Note>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.matching}>
          <Toggle label={t.whole} hint={t.wholeHint} v={s.whole} set={(v) => set({ whole: v })} />
          <Toggle label={t.loose} hint={t.looseHint} v={s.loose} set={(v) => set({ loose: v })} />
        </Group>
        <Group title={t.display}>
          <Toggle label={t.showTr} v={s.showTr} set={(v) => set({ showTr: v })} />
          <Select label={t.translation} value={tr?.id ?? ""} onChange={(v) => set({ tr: v })} options={translations.map((x) => ({ value: x.id, label: x.name, description: `${x.lang} · ${x.license}` }))} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
