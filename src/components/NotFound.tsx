"use client";
// The 404 experience. One static HTML file (out/404.html) serves every missing URL in every language, so the
// server renders English and this component, in the browser, reads the locale from the URL (else the browser's
// languages, else English), loads /<locale>/search.json (tool names, categories, tags and the 404 strings),
// turns the bad slug into search words and ranks tools with the command palette's engine.
// Nothing about the bad URL is sent anywhere: matching happens on this device.
import { intlLocale } from "@/lib/i18n";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Compass, Flag, LayoutGrid, Map as MapIcon, Search as SearchIcon, Sparkles } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import ToolIcon from "@/components/ToolIcon";
import CategoryBadge from "@/components/CategoryBadge";
import { loadIndex, type SearchIndex } from "@/lib/palette";
import { prepareIndex } from "@/lib/palette-index";
import { search } from "@/lib/search";
import { CATEGORY_STYLE } from "@/lib/categories";
import { localeDir, type Locale } from "@/lib/i18n";
import { pathWords, pickLocale, strongMatch, type NotFoundUi, type StrongMatch } from "@/lib/not-found";
import type { Category } from "@/lib/tools";
import MARK from "@/lib/brand-mark.json";
import { pairEntryHref } from "@/lib/pair-index";

type Index = SearchIndex & { ui?: Partial<NotFoundUi> };
type ToolRef = { slug: string; category: Category; name: string };
type CatRef = { id: Category; name: string; count: number };

const SUGGESTIONS = 5;
type Engine = ReturnType<typeof prepareIndex>["engine"];

/**
 * The palette's ranking, made forgiving for URL words: the palette needs every word to match, but a bad URL often
 * carries extra ones ("blog how to split pdf"). Try the whole phrase, then only the words that match something on
 * their own, then the tools hit by the most single words (at
 * least two of them).
 */
function relaxedSearch(engine: Engine, q: string, limit: number) {
  const full = search(engine, q, limit);
  if (full.length) return full;
  const words = q.split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => search(engine, w, 1).length);
  if (kept.length && kept.length < words.length) {
    const r = search(engine, kept.join(" "), limit);
    if (r.length) return r;
  }
  const hits = new Map<string, { t: Engine["docs"][number]; n: number; best: number }>();
  for (const w of kept)
    search(engine, w, 40).forEach((t, i) => {
      const h = hits.get(t.slug) ?? { t, n: 0, best: i };
      h.n++;
      h.best = Math.min(h.best, i);
      hits.set(t.slug, h);
    });
  // Several words: only tools that more than one of them agrees on (single fuzzy hits are mostly noise).
  return [...hits.values()]
    .filter((h) => kept.length < 2 || h.n >= 2)
    .sort((a, b) => b.n - a.n || a.best - b.best)
    .slice(0, limit)
    .map((h) => h.t);
}
const link = "rounded-md text-text-secondary transition-colors hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none";

export default function NotFound({ en, popular, categories, siteName, standalone = false }: { en: NotFoundUi; popular: ToolRef[]; categories: CatRef[]; siteName: string; standalone?: boolean }) {
  const [locale, setLocale] = useState<Locale>("en");
  const [path, setPath] = useState("");
  const [index, setIndex] = useState<Index | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");

  // Locale, words and index all come from the URL, which only exists in the browser.
  useEffect(() => {
    const l = pickLocale(location.pathname, navigator.languages ?? [navigator.language]);
    setLocale(l);
    setPath(location.pathname + location.search);
    setQ(pathWords(location.pathname));
    if (standalone) {
      document.documentElement.lang = l;
      document.documentElement.dir = localeDir(l);
    }
    loadIndex(l)
      .then((ix) => setIndex(ix as Index))
      .catch(() => (l === "en" ? setFailed(true) : loadIndex("en").then((ix) => setIndex(ix as Index)).catch(() => setFailed(true))));
  }, [standalone]);

  // Missing keys fall back to the English copies rendered into the HTML.
  const s = useMemo(() => ({ ...en, ...Object.fromEntries(Object.entries(index?.ui ?? {}).filter(([, v]) => v)) }) as NotFoundUi, [en, index]);
  useEffect(() => {
    if (index) document.title = `${s.nfTitle} | ${siteName}`;
  }, [index, s.nfTitle, siteName]);

  const prepared = useMemo(() => (index ? prepareIndex(index) : null), [index]);
  const byslug = useMemo(() => new Map(prepared?.tools.map((t) => [t.slug, t]) ?? []), [prepared]);
  const catName = useMemo(() => Object.fromEntries((index?.categories ?? []).map(([c, n]) => [c, n])) as Record<string, string>, [index]);

  const strong: StrongMatch | null = useMemo(() => {
    if (!index || !path) return null;
    return strongMatch(
      path.split("?")[0],
      index.tools.map((t) => t[0]),
      index.categories.map((c) => c[0]),
      (index.tags ?? []).filter((t) => t[3] !== 0).map((t) => t[0]),
      (index.pairs ?? []).map((p) => p[0]),
    );
  }, [index, path]);

  const results = useMemo(() => {
    if (!prepared || !q.trim()) return [];
    return relaxedSearch(prepared.engine, q, SUGGESTIONS + 1)
      .filter((t) => !(strong?.kind === "tool" && strong.id === t.slug))
      .slice(0, SUGGESTIONS);
  }, [prepared, q, strong]);

  const nf = new Intl.NumberFormat(intlLocale(locale));
  const href = (p: string) => `/${locale}/${p}`;
  const count = (n: number) => s.toolsCount.replace("{count}", nf.format(n));

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = (e.currentTarget.querySelector("input")?.value ?? q).trim();
    location.assign(v ? `${href("")}?q=${encodeURIComponent(v)}` : href(""));
  };

  const best = strong && index ? bestCard(strong) : null;
  function bestCard(m: StrongMatch) {
    if (m.kind === "pair") {
      const e = index!.pairs?.find((p) => p[0] === m.id);
      const b = e && byslug.get(e[1]);
      if (!e || !b) return null;
      return { href: pairEntryHref(locale, e), name: e[2], desc: b.name, icon: <ToolIcon slug={b.slug} category={b.category} size="lg" /> };
    }
    if (m.kind === "tool") {
      const t = byslug.get(m.id);
      if (!t) return null;
      return { href: href(`${t.slug}/`), name: t.name, desc: t.desc, icon: <ToolIcon slug={t.slug} category={t.category} size="lg" /> };
    }
    if (m.kind === "category") {
      const c = index!.categories.find(([id]) => id === m.id);
      if (!c) return null;
      return { href: href(`c/${c[0]}/`), name: c[1], desc: c[3] ? count(c[3]) : "", icon: <CategoryBadge category={c[0]} size="lg" /> };
    }
    const g = index!.tags?.find(([id]) => id === m.id);
    if (!g) return null;
    return { href: href(`t/${g[0]}/`), name: `#${g[1]}`, desc: g[3] ? count(g[3]) : "", icon: <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-brand-primary/10 text-brand-primary"><SearchIcon size={24} aria-hidden="true" /></span> };
  }

  return (
    <div className={standalone ? "flex min-h-dvh flex-col" : ""}>
      {standalone && (
        <header className="border-b border-border bg-surface-card/70 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
            <a href={href("")} className="inline-flex items-center gap-2 rounded-md text-base font-semibold tracking-tight text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
              <svg width="22" height="22" viewBox={MARK.viewBox} aria-hidden="true">
                <path d={MARK.stem} className="fill-text-primary" />
                <path d={MARK.shoulder} className="fill-brand-primary" />
                <path d={MARK.leg} className="fill-text-primary" />
              </svg>
              {siteName}
            </a>
            <a href={href("")} className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${link}`}>
              <LayoutGrid size={15} aria-hidden="true" />
              {s.allTools}
            </a>
          </div>
        </header>
      )}

      <main className={standalone ? "flex-1" : ""}>
        <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-12 sm:px-6 sm:pt-20">
          <section className="flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-card px-3 py-1 text-xs font-semibold tabular-nums text-text-secondary shadow-xs">
              <Compass size={14} className="text-brand-primary" aria-hidden="true" />
              404
            </span>
            <h1 className="mt-5 text-balance text-[30px] font-semibold leading-9 tracking-tight text-text-primary sm:text-[40px] sm:leading-[48px]">{s.nfHeading}</h1>
            <p className="mt-3 max-w-xl text-pretty text-[15.5px] leading-7 text-text-secondary">{s.nfBody}</p>
            {path && (
              <p className="mt-4 max-w-full truncate rounded-lg border border-border bg-surface-section px-3 py-1.5 font-mono text-xs text-text-tertiary" dir="ltr" title={path}>
                {path}
              </p>
            )}
          </section>

          {best && (
            <section className="mt-10" aria-labelledby="nf-best">
              <h2 id="nf-best" className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-text-tertiary">
                <Sparkles size={14} className="text-brand-primary" aria-hidden="true" />
                {s.nfBest}
              </h2>
              <a
                href={best.href}
                className="group flex items-center gap-4 rounded-2xl border border-brand-primary/40 bg-surface-card p-4 shadow-card transition-colors hover:border-brand-primary focus-visible:shadow-focus focus-visible:outline-none sm:p-5"
              >
                {best.icon}
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold text-text-primary">{best.name}</span>
                  {best.desc && <span className="mt-0.5 line-clamp-2 block text-[13px] leading-5 text-text-secondary">{best.desc}</span>}
                </span>
                <span className="hidden shrink-0 items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 py-2 text-[13px] font-semibold text-brand-on-primary sm:inline-flex">
                  {s.nfOpen.replace("{name}", best.name)}
                  <ArrowRight size={15} className="rtl:rotate-180" aria-hidden="true" />
                </span>
                <ArrowRight size={18} className="shrink-0 text-brand-primary sm:hidden rtl:rotate-180" aria-hidden="true" />
              </a>
            </section>
          )}

          <form role="search" onSubmit={onSubmit} className="mt-10 flex gap-2">
            <SearchInput value={q} onChange={setQ} debounceMs={150} placeholder={s.searchPlaceholder} ariaLabel={s.nfSearchLabel} className="min-w-0 flex-1" />
            <Button type="submit" variant="secondary">
              {s.nfSearch}
            </Button>
          </form>

          <section className="mt-6" aria-labelledby="nf-dym" aria-live="polite">
            <h2 id="nf-dym" className="mb-2 text-[13px] font-semibold text-text-tertiary">
              {s.nfDidYouMean}
            </h2>
            {!index && !failed ? (
              <ul className="space-y-2" aria-hidden="true">
                {Array.from({ length: 3 }, (_, i) => (
                  <li key={i} className="h-[62px] animate-pulse rounded-xl border border-border bg-surface-section/60 motion-reduce:animate-none" />
                ))}
              </ul>
            ) : results.length ? (
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
                {results.map((t) => (
                  <li key={t.slug}>
                    <a href={href(`${t.slug}/`)} className="group flex items-center gap-3 px-3.5 py-3 transition-colors hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none">
                      <ToolIcon slug={t.slug} category={t.category} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14.5px] font-medium text-text-primary">{t.name}</span>
                        <span className="block truncate text-xs text-text-tertiary">{t.desc}</span>
                      </span>
                      <ArrowRight size={16} className="shrink-0 text-text-muted transition-colors group-hover:text-brand-primary rtl:rotate-180" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-text-secondary">{s.nfNoMatch}</p>
            )}
          </section>

          <section className="mt-10" aria-labelledby="nf-pop">
            <h2 id="nf-pop" className="mb-3 text-[13px] font-semibold text-text-tertiary">
              {s.cmdPopular}
            </h2>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {popular.map((p) => {
                const t = byslug.get(p.slug);
                return (
                  <li key={p.slug}>
                    <a href={href(`${p.slug}/`)} className="flex items-center gap-3 rounded-xl border border-border bg-surface-card p-2.5 shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none">
                      <ToolIcon slug={p.slug} category={p.category} size="sm" />
                      <span className="min-w-0 truncate text-[14px] font-medium text-text-primary">{t?.name ?? p.name}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>

          <nav className="mt-10" aria-labelledby="nf-cats">
            <h2 id="nf-cats" className="mb-3 text-[13px] font-semibold text-text-tertiary">
              {s.cmdCategories}
            </h2>
            <ul className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <li key={c.id}>
                  <a href={href(`c/${c.id}/`)} className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-surface-card px-3 text-[13px] text-text-secondary shadow-xs transition-colors hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: CATEGORY_STYLE[c.id].color }} aria-hidden="true" />
                    {catName[c.id] ?? c.name}
                    <span className="text-[11px] tabular-nums text-text-tertiary">{nf.format(c.count)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <section className="mt-12 rounded-2xl border border-border bg-surface-section/60 p-5" aria-labelledby="nf-lost">
            <h2 id="nf-lost" className="text-[15px] font-semibold text-text-primary">
              {s.nfLost}
            </h2>
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[14px]">
              <li>
                <a href={href("")} className={`inline-flex items-center gap-1.5 ${link}`}>
                  <LayoutGrid size={15} aria-hidden="true" />
                  {s.nfHome}
                </a>
              </li>
              <li>
                <a href={href("sitemap/")} className={`inline-flex items-center gap-1.5 ${link}`}>
                  <MapIcon size={15} aria-hidden="true" />
                  {s.sitemap}
                </a>
              </li>
              <li>
                <a href={href("contact/")} className={`inline-flex items-center gap-1.5 ${link}`}>
                  <Flag size={15} aria-hidden="true" />
                  {s.nfReport}
                </a>
              </li>
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
