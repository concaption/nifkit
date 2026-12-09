"use client";
// Quran reader: the whole Quran in the Tanzil Uthmani text (unchanged, CC BY 3.0) by surah, juz, hizb or
// Madani page (604), as a mushaf-style page view (swipe / arrow keys turn pages like a printed mushaf) or a
// continuous scroll, with an optional translation (data-driven list: Pickthall, or Junagarhi in Urdu with footnotes), bookmarks, "continue
// where you left off", copy / share of an ayah with its reference, and deep links (?s=18&a=10, ?p=293, ?j=30,
// ?h=5). Text loads per surah, only for what is on screen. Settings and bookmarks stay in this browser.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Bookmark, BookmarkPlus, BookOpen, Check, ChevronLeft, ChevronRight, Close, Copy, Headphones, History, Info, Share2, Sparkles, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Segmented, copyText, fmt, type ToolProps, ErrorText } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { num, pageLang } from "./_faith/format";
import { useArabicFont } from "./_islamic-2/arabic-font";
import { UNIT_COUNT, clampUnit, isRef, pageOf, parseRef, refKey, spanRefs, spanSurahs, splitBasmala, startsAt, surahMeta, unitOf, unitSpan, juzOf, hizbOf, parseKey, type Ref, type UnitKind } from "./_quran/core";
import { KEYS, pickTranslation, readJson, toolLink, trFont, useSurahs, useTranslations, writeJson } from "./_quran/data";
import { AyahMark, Basmala, Sources, SurahHeader, TrNotes, attributionText, refLabel, surahOptions, trWithNotes } from "./_quran/ui";

type View = "page" | "scroll";
type Tone = "auto" | "paper" | "night";
type S = { view: View; size: number; tr: string; markers: boolean; tone: Tone };
const DEF: S = { view: "page", size: 28, tr: "auto", markers: true, tone: "auto" };
/** Reading themes for the reader panel only: "night" reuses the site dark tokens, "paper" a warm mushaf paper. */
const PAPER = { "--fx-surface-card": "249 243 228", "--fx-surface-muted": "241 231 209", "--fx-surface-section": "244 236 218", "--fx-surface-elevated": "252 248 238", "--fx-text-primary": "58 45 28", "--fx-text-secondary": "92 75 52", "--fx-text-tertiary": "118 99 74", "--fx-text-muted": "132 113 88", "--fx-brand-black": "70 52 28", "--fx-border-hover": "222 207 178", "--fx-border-strong": "196 176 140" } as CSSProperties;
type Pos = { kind: UnitKind; n: number };
type Mark = { k: string; at: number };
const KINDS: UnitKind[] = ["surah", "juz", "hizb", "page"];

export default function Quran({ t, c }: ToolProps) {
  const lang = pageLang();
  const font = useArabicFont("quran");
  const [s, set, reset, changed] = useStoredSettings<S>("quran", DEF);
  const translations = useTranslations();
  const tr = pickTranslation(translations, s.tr, lang);

  const [pos, setPos] = useState<Pos | null>(null);
  const [focus, setFocus] = useState<{ r: Ref; n: number } | null>(null);
  const [sel, setSel] = useState<Ref | null>(null);
  const [cur, setCur] = useState<Ref | null>(null);
  const [navBy, setNavBy] = useState<UnitKind>("surah");
  const [marks, setMarks] = useState<Mark[]>([]);
  const [last, setLast] = useState<Ref | null>(null);
  const [goto, setGoto] = useState("");
  const [gotoErr, setGotoErr] = useState(false);
  const [flash, setFlash] = useState("");
  const readerRef = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  // ---------------------------------------------------------------- initial position: deep link, else last read
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const n = (k: string) => {
      const v = q.get(k);
      return v && /^\d{1,3}$/.test(v) ? +v : null;
    };
    const saved = readJson<Ref | null>(KEYS.last, null);
    const lr = isRef(saved) ? { s: saved.s, a: saved.a } : null;
    setLast(lr);
    const bm = readJson<Mark[]>(KEYS.bookmarks, []);
    setMarks(Array.isArray(bm) ? bm.filter((m) => m && typeof m.k === "string" && parseKey(m.k)) : []);
    const p = n("p"), j = n("j"), h = n("h"), sr = n("s"), a = n("a");
    if (p) {
      set({ view: "page" });
      setPos({ kind: "page", n: clampUnit("page", p) });
    } else if (sr && sr <= 114) {
      const r = a && isRef({ s: sr, a }) ? { s: sr, a } : null;
      setPos({ kind: "surah", n: sr });
      if (r) {
        setFocus({ r, n: 1 });
        setSel(r);
      }
    } else if (j) setPos({ kind: "juz", n: clampUnit("juz", j) });
    else if (h) setPos({ kind: "hizb", n: clampUnit("hizb", h) });
    else if (lr) {
      setPos({ kind: "surah", n: lr.s });
      setFocus({ r: lr, n: 1 });
    } else setPos({ kind: "surah", n: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // In page view everything is shown as a Madani page; in scroll view as the chosen unit.
  const shown: Pos | null = pos && (s.view === "page" ? { kind: "page", n: pos.kind === "page" ? pos.n : pageOf(focus?.r ?? unitSpan(pos.kind, pos.n).from) } : pos);
  const span = useMemo(() => (shown ? unitSpan(shown.kind, shown.n) : null), [shown?.kind, shown?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const refs = useMemo(() => (span ? spanRefs(span) : []), [span]);
  const surahs = useMemo(() => (span ? spanSurahs(span) : []), [span]);
  const { data, ready, error } = useSurahs(surahs, tr?.path ?? null);
  const blocks = useMemo(() => {
    const out: { s: number; refs: Ref[] }[] = [];
    for (const r of refs) {
      const b = out[out.length - 1];
      if (b && b.s === r.s) b.refs.push(r);
      else out.push({ s: r.s, refs: [r] });
    }
    return out;
  }, [refs]);
  const arOf = (r: Ref) => data.get(r.s)?.ar[r.a - 1] ?? "";
  const trOf = (r: Ref) => data.get(r.s)?.tr?.[r.a - 1] ?? "";
  const notesAt = (r: Ref) => data.get(r.s)?.notes?.[r.a - 1] ?? null;
  const anyDoc = data.get(surahs[0] ?? 1);

  const go = useCallback(
    (kind: UnitKind, n: number, target?: Ref) => {
      setPos({ kind, n: clampUnit(kind, n) });
      setFocus(target ? { r: target, n: Date.now() } : null);
      setSel(target ?? null);
      if (!target) requestAnimationFrame(() => readerRef.current && readerRef.current.getBoundingClientRect().top < 0 && readerRef.current.scrollIntoView({ block: "start" }));
    },
    [],
  );
  const step = useCallback(
    (d: number) => {
      if (!shown) return;
      const n = shown.n + d;
      if (n < 1 || n > UNIT_COUNT[shown.kind]) return;
      go(shown.kind, n);
    },
    [shown, go],
  );
  const switchView = (v: View) => {
    if (v === s.view) return;
    const at = sel ?? cur ?? span?.from ?? { s: 1, a: 1 };
    set({ view: v });
    if (v === "page") setPos({ kind: "page", n: pageOf(at) });
    else setPos({ kind: "surah", n: at.s });
    setFocus({ r: at, n: Date.now() });
  };

  // ---------------------------------------------------------------- reading position, last read, URL
  useEffect(() => {
    if (!span) return;
    // The focused ayah, else (page view opened by surah / juz / hizb) where that unit starts on this page.
    const f = focus?.r ?? (pos && shown && pos.kind !== shown.kind ? unitSpan(pos.kind, pos.n).from : undefined);
    const inside = f && refs.some((r) => r.s === f.s && r.a === f.a);
    setCur(inside ? f : span.from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [span]);
  useEffect(() => {
    if (s.view !== "scroll" || !ready) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const els = readerRef.current?.querySelectorAll<HTMLElement>("[data-ref]");
        if (!els) return;
        for (const el of els) {
          if (el.getBoundingClientRect().bottom > 96) {
            const r = parseKey(el.dataset.ref ?? "");
            if (r) setCur((c0) => (c0 && c0.s === r.s && c0.a === r.a ? c0 : r));
            break;
          }
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [s.view, ready, span]);
  useEffect(() => {
    const r = sel ?? cur;
    if (r && ready) writeJson(KEYS.last, r);
  }, [sel, cur, ready]);
  useEffect(() => {
    if (!shown) return;
    const q = sel ? `?s=${sel.s}&a=${sel.a}` : shown.kind === "page" ? `?p=${shown.n}` : shown.kind === "surah" ? `?s=${shown.n}` : `?${shown.kind[0]}=${shown.n}`;
    try {
      history.replaceState(history.state, "", location.pathname + q + location.hash);
    } catch {
      /* ignore */
    }
  }, [shown?.kind, shown?.n, sel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!focus || !ready) return;
    const el = readerRef.current?.querySelector<HTMLElement>(`[data-ref="${refKey(focus.r)}"]`);
    if (el) el.scrollIntoView({ block: s.view === "page" ? "center" : "start" });
  }, [focus, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Arrow keys turn pages like a printed mushaf: left = next page, right = previous page.
  useEffect(() => {
    if (s.view !== "page") return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.altKey || e.ctrlKey || e.metaKey || (el && (el.closest("input, textarea, select, [contenteditable=true], [role=listbox], [role=slider]") || el.isContentEditable))) return;
      if (e.key === "ArrowLeft") step(1);
      else if (e.key === "ArrowRight") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s.view, step]);

  // ---------------------------------------------------------------- bookmarks, copy, share
  const marked = (r: Ref) => marks.some((m) => m.k === refKey(r));
  const toggleMark = (r: Ref) => {
    const k = refKey(r);
    const next = marked(r) ? marks.filter((m) => m.k !== k) : [{ k, at: Date.now() }, ...marks];
    setMarks(next);
    writeJson(KEYS.bookmarks, next);
  };
  const say = (msg: string) => {
    setFlash(msg);
    window.setTimeout(() => setFlash((f) => (f === msg ? "" : f)), 1800);
  };
  const ayahText = (r: Ref) => {
    const trText = tr && trOf(r) ? trWithNotes(trOf(r), notesAt(r)) : "";
    return `${arOf(r)}${trText ? `\n${trText}` : ""}\n\n${refLabel(r.s, r.a)}\n${attributionText(tr ? tr.name : null, t)}`;
  };
  const link = (r: Ref) => location.origin + toolLink("quran", `?s=${r.s}&a=${r.a}`);
  const copyAyah = async (r: Ref) => {
    await copyText(ayahText(r));
    say(c.copied);
  };
  const share = async (r: Ref) => {
    const url = link(r);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: refLabel(r.s, r.a), text: ayahText(r), url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    await copyText(`${ayahText(r)}\n${url}`);
    say(t.linkCopied);
  };

  // ---------------------------------------------------------------- navigation pickers
  const curRef = sel ?? cur ?? span?.from ?? { s: 1, a: 1 };
  const unitLabel = (kind: UnitKind, n: number) => (kind === "surah" ? `${num(n, lang)}. ${surahMeta(n).name}` : fmt(t[`${kind}N`], { n: num(n, lang) }));
  const unitOptions = useMemo(() => {
    if (navBy === "surah") return surahOptions(t, lang);
    return Array.from({ length: UNIT_COUNT[navBy] }, (_, i) => {
      const f = unitSpan(navBy, i + 1).from;
      return { value: String(i + 1), label: unitLabel(navBy, i + 1), description: `${refLabel(f.s, f.a)}${navBy !== "page" ? ` · ${fmt(t.pageN, { n: num(pageOf(f), lang) })}` : ""}` };
    });
  }, [navBy, lang, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const submitGoto = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = goto.trim();
    const pm = /^(?:p|page|ص)\s*\.?\s*(\d{1,3})$/i.exec(raw);
    if (pm) {
      setGotoErr(false);
      set({ view: "page" });
      go("page", +pm[1]);
      return;
    }
    const r = parseRef(raw);
    if (!r) return setGotoErr(true);
    setGotoErr(false);
    if (r.a) go("surah", r.s, { s: r.s, a: r.a });
    else go("surah", r.s);
  };

  const style = { "--ar": font, fontSize: `${s.size}px`, ...(s.tone === "paper" ? PAPER : null) } as CSSProperties;
  const pageInfo = shown && span ? (shown.kind === "page" ? fmt(t.pageOf, { n: num(shown.n, lang), total: num(604, lang) }) : unitLabel(shown.kind, shown.n)) : "";
  const juzInfo = span ? `${fmt(t.juzN, { n: num(juzOf(span.from), lang) })} · ${fmt(t.hizbN, { n: num(hizbOf(span.from), lang) })}` : "";

  const ayahProps = (r: Ref) => ({
    "data-ref": refKey(r),
    role: "button" as const,
    tabIndex: 0,
    "aria-pressed": !!sel && sel.s === r.s && sel.a === r.a,
    "aria-label": refLabel(r.s, r.a),
    onClick: () => setSel((x) => (x && x.s === r.s && x.a === r.a ? null : r)),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setSel((x) => (x && x.s === r.s && x.a === r.a ? null : r));
      }
    },
  });
  const isSel = (r: Ref) => !!sel && sel.s === r.s && sel.a === r.a;

  const unitMarker = (r: Ref) => {
    if (!s.markers) return null;
    const m = startsAt(r);
    const parts = [m.juz && fmt(t.juzN, { n: num(m.juz, lang) }), m.hizb && fmt(t.hizbN, { n: num(m.hizb, lang) }), m.quarter && fmt(t[`quarter_${(m.quarter - 1) % 4}`], { n: num(Math.ceil(m.quarter / 4), lang) })].filter(Boolean);
    if (!parts.length || (r.a === 1 && !m.juz && !m.hizb)) return null;
    return parts.join(" · ");
  };

  const renderPage = () => (
    <div
      className="space-y-3"
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const st = touch.current;
        touch.current = null;
        if (!st) return;
        const dx = e.changedTouches[0].clientX - st.x;
        const dy = e.changedTouches[0].clientY - st.y;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx > 0 ? 1 : -1);
      }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border pb-1 text-xs text-text-tertiary" dir="rtl">
        <span lang="ar" className="text-base text-text-secondary">
          {blocks.map((b) => surahMeta(b.s).ar).join(" · ")}
        </span>
        <span dir="auto">{juzInfo}</span>
      </div>
      {blocks.map((b) => {
        const first = b.refs[0];
        const split = first.a === 1 ? splitBasmala(first.s, 1, arOf(first)) : null;
        return (
          <Fragment key={b.s}>
            {first.a === 1 && <SurahHeader s={b.s} t={t} lang={lang} className="text-[1rem]" />}
            {split?.basmala && <Basmala text={split.basmala} />}
            <p lang="ar" dir="rtl" className="text-justify leading-[2.3] text-text-primary [overflow-wrap:anywhere]">
              {b.refs.map((r) => (
                <span key={r.a} {...ayahProps(r)} className={cn("cursor-pointer rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-primary", isSel(r) && "bg-brand-primary-light")}>
                  {r.a === 1 && split?.basmala ? split.rest : arOf(r)}
                  <AyahMark a={r.a} marked={marked(r)} />{" "}
                </span>
              ))}
            </p>
          </Fragment>
        );
      })}
      <p className="pt-1 text-center text-sm text-text-tertiary" dir="rtl" lang="ar">
        {shown ? num(shown.n, "ar-EG") : ""}
      </p>
      {tr && (
        <div className="space-y-1.5 border-t border-border pt-3 text-sm leading-relaxed text-text-secondary" style={{ fontSize: "0.875rem" }}>
          {refs.map((r) => (
            <div key={refKey(r)}>
              <p lang={tr.lang} dir={tr.dir} style={trFont(tr.lang)}>
                <span className="me-1.5 text-xs tabular-nums text-text-tertiary" dir="ltr">
                  {r.s}:{r.a}
                </span>
                {trOf(r)}
              </p>
              <TrNotes tr={tr} notes={notesAt(r)} t={t} />
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderScroll = () => (
    <div className="space-y-4">
      {blocks.map((b) => {
        const first = b.refs[0];
        const split = first.a === 1 ? splitBasmala(first.s, 1, arOf(first)) : null;
        return (
          <div key={b.s} className="space-y-3">
            {first.a === 1 ? <SurahHeader s={b.s} t={t} lang={lang} className="text-[1rem]" /> : <p className="text-center text-xs text-text-tertiary" style={{ fontSize: "0.75rem" }}>{refLabel(b.s, first.a)}</p>}
            {split?.basmala && <Basmala text={split.basmala} />}
            {b.refs.map((r) => {
              const marker = unitMarker(r);
              return (
                <Fragment key={r.a}>
                  {marker && (
                    <p className="text-center" style={{ fontSize: "0.75rem" }}>
                      <span className="rounded-full border border-border px-2 py-0.5 text-text-tertiary">{marker}</span>
                    </p>
                  )}
                  <div {...ayahProps(r)} className={cn("cursor-pointer scroll-mt-24 space-y-1.5 rounded-lg border-b border-border px-1 pb-3 outline-none transition-colors last:border-0 focus-visible:ring-2 focus-visible:ring-brand-primary", isSel(r) && "bg-brand-primary-light")}>
                    <p lang="ar" dir="rtl" className="text-start leading-[2.2] text-text-primary [overflow-wrap:anywhere]">
                      {r.a === 1 && split?.basmala ? split.rest : arOf(r)}
                      <AyahMark a={r.a} marked={marked(r)} />
                    </p>
                    {tr && trOf(r) && (
                      <p lang={tr.lang} dir={tr.dir} className="leading-relaxed text-text-secondary" style={{ fontSize: "0.9rem", ...trFont(tr.lang) }}>
                        <span className="me-1.5 text-xs tabular-nums text-text-tertiary" dir="ltr">
                          {r.s}:{r.a}
                        </span>
                        {trOf(r)}
                      </p>
                    )}
                  </div>
                  {tr && <TrNotes tr={tr} notes={notesAt(r)} t={t} className="px-1" />}
                </Fragment>
              );
            })}
          </div>
        );
      })}
    </div>
  );

  const prevNext = (bottom: boolean) =>
    shown && (
      <div className={cn("flex items-center justify-between gap-2", bottom && "border-t border-border pt-3")} dir={s.view === "page" ? "rtl" : undefined}>
        <Button type="button" size="sm" variant="secondary" className="gap-1" disabled={shown.n <= 1} onClick={() => step(-1)}>
          {s.view === "page" ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" className="rtl:rotate-180" />}
          <span className="max-sm:sr-only">{t[`prev_${shown.kind}`]}</span>
        </Button>
        <span className="truncate text-center text-xs text-text-tertiary" dir="auto">
          {pageInfo}
        </span>
        <Button type="button" size="sm" variant={bottom ? "primary" : "secondary"} className="gap-1" disabled={shown.n >= UNIT_COUNT[shown.kind]} onClick={() => step(1)}>
          <span className="max-sm:sr-only">{t[`next_${shown.kind}`]}</span>
          {s.view === "page" ? <ChevronLeft size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" />}
        </Button>
      </div>
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start [&_[lang=ar]]:[font-family:var(--ar)]" style={{ "--ar": font } as CSSProperties}>
      <div className="min-w-0 space-y-4">
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <Segmented label={t.navBy} value={navBy} onChange={setNavBy} options={KINDS.map((k) => ({ value: k, label: t[`by_${k}`] }))} />
            <Segmented label={t.view} value={s.view} onChange={switchView} options={[{ value: "page", label: t.view_page }, { value: "scroll", label: t.view_scroll }]} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label={t[`by_${navBy}`]} value={String(unitOf(navBy, curRef))} onChange={(v) => go(navBy, +v)} options={unitOptions} searchable />
            <form onSubmit={submitGoto} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input label={t.goTo} value={goto} onChange={(e) => setGoto(e.target.value)} placeholder={t.goToPlaceholder} dir="auto" error={gotoErr ? t.goToError : undefined} />
              </div>
              <Button type="submit" size="md" variant="secondary" className={gotoErr ? "mb-6" : ""}>
                {t.go}
              </Button>
            </form>
          </div>
          {last && span && !(refs.some((r) => r.s === last.s && r.a === last.a)) && (
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => go("surah", last.s, last)}>
              <History size={15} aria-hidden="true" />
              {fmt(t.continueAt, { ref: refLabel(last.s, last.a) })}
            </Button>
          )}
        </div>

        <section ref={readerRef} className={cn("panel space-y-4 [overflow-wrap:anywhere]", s.tone === "night" && "dark text-text-primary")} aria-label={pageInfo} aria-busy={!ready && !error} style={style}>
          <div style={{ fontSize: "1rem" }}>{prevNext(false)}</div>
          {error && <ErrorText msg={fmt(t.loadError, { e: error })} className="mt-0" />}
          {!ready && !error && <div className="h-96 skeleton rounded-xl" />}
          {ready && (s.view === "page" ? renderPage() : renderScroll())}
          {ready && <div style={{ fontSize: "1rem" }}>{prevNext(true)}</div>}
          {sel && ready && (
            <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-1 rounded-xl border border-border bg-surface-card p-2 shadow-elevated" style={{ fontSize: "1rem" }} role="toolbar" aria-label={refLabel(sel.s, sel.a)}>
              <span className="me-auto px-1 text-sm font-medium text-text-primary" dir="ltr">
                {refLabel(sel.s, sel.a)}
              </span>
              <span className="sr-only" aria-live="polite">
                {flash}
              </span>
              {flash && <span className="px-1 text-xs text-semantic-success">{flash}</span>}
              <IconButton label={marked(sel) ? t.unbookmark : t.bookmark} active={marked(sel)} onClick={() => toggleMark(sel)}>
                {marked(sel) ? <Bookmark size={16} /> : <BookmarkPlus size={16} />}
              </IconButton>
              <IconButton label={t.copyAyah} onClick={() => copyAyah(sel)}>
                {flash === c.copied ? <Check size={16} /> : <Copy size={16} />}
              </IconButton>
              <IconButton label={t.share} onClick={() => share(sel)}>
                <Share2 size={16} />
              </IconButton>
              <IconButton label={t.listen} onClick={() => (location.href = toolLink("quran-recitation", `?s=${sel.s}&a=${sel.a}`))}>
                <Headphones size={16} />
              </IconButton>
              <IconButton label={t.memorise} onClick={() => (location.href = toolLink("quran-memorization", `?s=${sel.s}&a=${sel.a}`))}>
                <Sparkles size={16} />
              </IconButton>
              <IconButton label={t.closeBar} onClick={() => setSel(null)}>
                <Close size={16} />
              </IconButton>
            </div>
          )}
          <div style={{ fontSize: "1rem" }}>
            <Sources ar={anyDoc?.arDoc} tr={tr ? anyDoc?.trDoc : null} t={t} />
          </div>
        </section>
        <Note icon={<Info size={15} />}>{s.view === "page" ? t.pageHint : t.scrollHint}</Note>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
          <Segmented label={t.tone} showLabel size="sm" value={s.tone} onChange={(v) => set({ tone: v })} options={[{ value: "auto", label: t.tone_auto }, { value: "paper", label: t.tone_paper }, { value: "night", label: t.tone_night }]} />
          <Slider label={t.size} value={s.size} onChange={(v) => set({ size: v })} min={18} max={56} step={2} showValue formatValue={(v) => `${v}px`} />
          <Select
            label={t.translation}
            value={tr ? tr.id : "none"}
            onChange={(v) => set({ tr: v })}
            options={[{ value: "none", label: t.noTranslation }, ...translations.map((x) => ({ value: x.id, label: x.name, description: `${x.lang} · ${x.license}` }))]}
          />
          <Toggle label={t.markers} hint={t.markersHint} v={s.markers} set={(v) => set({ markers: v })} />
        </Group>
        <Group title={t.bookmarks}>
          {marks.length === 0 ? (
            <p className="text-xs text-text-tertiary">{t.noBookmarks}</p>
          ) : (
            <ul className="space-y-1">
              {marks.map((m) => {
                const r = parseKey(m.k)!;
                return (
                  <li key={m.k} className="flex items-center gap-1">
                    <button type="button" className="min-w-0 flex-1 truncate rounded-md px-1.5 py-1 text-start text-sm text-text-secondary hover:bg-surface-section hover:text-text-primary" onClick={() => go("surah", r.s, r)}>
                      <Bookmark size={13} aria-hidden="true" className="me-1.5 inline text-brand-primary" />
                      <span dir="ltr">{refLabel(r.s, r.a)}</span>
                    </button>
                    <IconButton size="sm" variant="danger" label={fmt(t.removeBookmark, { ref: refLabel(r.s, r.a) })} onClick={() => toggleMark(r)}>
                      <Trash2 size={14} />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
          )}
        </Group>
        <Note icon={<BookOpen size={15} />}>{t.textNote}</Note>
      </SettingsPanel>
    </div>
  );
}
