"use client";
// Command palette: Cmd/Ctrl+K or "/" opens a search over every tool and category.
// The index (/<locale>/search.json) is fetched on first open so it never weighs on page loads.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Bookmark as BookmarkIcon, CornerDownLeft, FileText, Globe, Search, Tag } from "@/components/icons";
import ToolIcon from "@/components/ToolIcon";
import CategoryBadge from "@/components/CategoryBadge";
import { Kbd } from "@/components/ui/Kbd";
import VoiceSearch from "@/components/VoiceSearch";
import { LOCALES, type Locale } from "@/lib/i18n";
import { useFavourites } from "@/lib/favourites";
import { useBookmarks } from "@/lib/bookmarks";
import type { Messages } from "@/lib/messages";
import { CATEGORIES, TOOLS, type Category } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { normalize, prepare, search } from "@/lib/search";
import { getPrefs } from "@/lib/prefs";

type Index = { tools: [string, Category, string, string, string, string?][]; categories: [Category, string][]; tags?: [string, string, string][] };
type Item = { kind: "tool" | "cat" | "tag" | "bookmark" | "page" | "lang"; slug: string; category: Category; name: string; desc?: string; href: string; external?: boolean };

// English names of the language options, so "german" or "spanish" finds them in any locale.
const LANG_EN: Record<string, string> = { en: "English", ar: "Arabic", bho: "Bhojpuri", de: "German", es: "Spanish", fr: "French", hi: "Hindi", ja: "Japanese", kn: "Kannada", ko: "Korean", mai: "Maithili", pl: "Polish", pt: "Portuguese", ta: "Tamil", te: "Telugu", ur: "Urdu", vi: "Vietnamese", zh: "Chinese" };
// Site pages the palette can open: [path, ui key, English name and extra search words].
const PAGES: [string, string, string][] = [
  ["settings", "settings", "settings preferences theme language analytics"],
  ["bookmarks", "bmTitle", "bookmarks bookmark manager links"],
  ["start", "startLink", "start page new tab home"],
  ["privacy", "privacy", "privacy data storage offline"],
  ["contact", "contact", "contact feedback email"],
  ["sponsor", "becomeSponsor", "sponsor advertise"],
];

const RECENT_KEY = "toolkit:recent";
const indexCache = new Map<string, Promise<Index>>();
export type { Index as SearchIndex };
/** The locale's search index (static JSON), fetched once and shared by the palette and the home shelf. */
export function loadIndex(locale: string): Promise<Index> {
  let p = indexCache.get(locale);
  if (!p) {
    p = fetch(`/${locale}/search.json`).then((r) => r.json() as Promise<Index>);
    p.catch(() => indexCache.delete(locale));
    indexCache.set(locale, p);
  }
  return p;
}
/** Turn the search index into the ranked engine the palette uses (shared with the Start page search). */
export function prepareIndex(index: Index) {
  const catName = Object.fromEntries(index.categories);
  const seen: Partial<Record<Category, number>> = {};
  const tools = index.tools.map(([slug, category, name, desc, alt, tags]) => {
    const i = (seen[category] = (seen[category] ?? -1) + 1);
    return { slug, category, name, desc, alt, tags, cat: catName[category], rank: 1 - Math.min(i, 40) / 40 };
  });
  return { tools, engine: prepare(tools), cats: index.categories, tags: index.tags ?? [] };
}
export type PreparedIndex = ReturnType<typeof prepareIndex>;
const OPEN_EVENT = "toolkit:cmdk";
/** Open the command palette from anywhere (e.g. the home hero search). */
export const openPalette = (opts?: { voice?: boolean }) => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: opts ?? {} }));
export function readRecentTools(): string[] {
  return readRecent();
}
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

/** Remember a tool visit (called from tool pages). */
export function rememberTool(slug: string) {
  if (!getPrefs().recentTools) return;
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") as string[];
    localStorage.setItem(RECENT_KEY, JSON.stringify([slug, ...list.filter((s) => s !== slug)].slice(0, 6)));
  } catch {}
}
function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((s) => typeof s === "string") : [];
  } catch {
    return [];
  }
}

// The first tool of each category is its most popular one.
const POPULAR = CATEGORIES.map((c) => TOOLS.find((t) => t.category === c)!.slug).slice(0, 8);

export default function CommandPalette({ locale, ui }: { locale: Locale; ui: Messages["ui"] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState<Index | null>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [mac, setMac] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const id = useId();

  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)), []);

  const [voice, setVoice] = useState(false);
  const show = useCallback((e?: Event) => {
    setVoice(!!(e as CustomEvent<{ voice?: boolean }> | undefined)?.detail?.voice);
    opener.current = document.activeElement as HTMLElement | null;
    setRecent(readRecent());
    setQ("");
    setActive(0);
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    opener.current?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey) && !e.altKey) {
        e.preventDefault();
        if (open) close();
        else show();
      } else if (e.key === "/" && !typing && !open && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, show);
    };
  }, [open, show, close]);

  useEffect(() => {
    if (!open) return;
    loadIndex(locale).then(setIndex).catch(() => {});
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => input.current?.focus());
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, locale]);

  const prepared = useMemo(() => (index ? prepareIndex(index) : null), [index]);
  const { favs } = useFavourites();
  const bookmarks = useBookmarks();

  const groups = useMemo(() => {
    if (!prepared) return [] as { label: string; items: Item[] }[];
    const tool = (t: (typeof prepared.tools)[number]): Item => ({ kind: "tool", slug: t.slug, category: t.category, name: t.name, desc: t.desc, href: `/${locale}/${t.slug}/` });
    const bySlug = new Map(prepared.tools.map((t) => [t.slug, t]));
    const nq = normalize(q);
    if (!nq) {
      const fav = favs.slice(0, 6).map((s) => bySlug.get(s)).filter(Boolean).map((t) => tool(t!));
      const rec = recent.filter((s) => !favs.slice(0, 6).includes(s)).map((s) => bySlug.get(s)).filter(Boolean).map((t) => tool(t!));
      const pop = POPULAR.filter((s) => !recent.includes(s) && !favs.includes(s)).map((s) => bySlug.get(s)).filter(Boolean).map((t) => tool(t!));
      const cats = prepared.cats.map(([c, name]): Item => ({ kind: "cat", slug: c, category: c, name, href: `/${locale}/c/${c}/` }));
      return [
        { label: ui.favourites, items: fav },
        { label: ui.cmdRecent, items: rec },
        { label: ui.cmdPopular, items: pop },
        { label: ui.cmdCategories, items: cats },
      ].filter((g) => g.items.length);
    }
    const tools = search(prepared.engine, q, 40).map(tool);
    const cats = prepared.cats
      .filter(([c, name]) => normalize(name).startsWith(nq) || c.startsWith(nq))
      .map(([c, name]): Item => ({ kind: "cat", slug: c, category: c, name, href: `/${locale}/c/${c}/` }));
    const tags = prepared.tags
      .filter(([id, name, enName]) => [normalize(name), normalize(enName), id].some((x) => x && x.startsWith(nq)))
      .slice(0, 4)
      .map(([id, name]): Item => ({ kind: "tag", slug: id, category: "utilities", name: "#" + name, href: `/${locale}/t/${id}/` }));
    // Favourite tools that match come first among tools.
    const favSet = new Set(favs);
    tools.sort((a, b) => Number(favSet.has(b.slug)) - Number(favSet.has(a.slug)));
    const words = nq.split(" ").filter(Boolean);
    const hit = (hay: string) => words.every((w) => hay.includes(w));
    const marks = bookmarks.items
      .filter((b) => hit(normalize(`${b.title} ${b.url} ${b.tags.join(" ")}`)))
      .slice(0, 6)
      .map((b): Item => ({ kind: "bookmark", slug: b.id, category: "utilities", name: b.title || b.url, desc: b.url.replace(/^https?:\/\//, ""), href: b.url, external: true }));
    const uiText = ui as unknown as Record<string, string>;
    const pages = PAGES.filter(([, key, extra]) => hit(normalize(`${uiText[key]} ${extra}`))).map(([path, key]): Item => ({ kind: "page", slug: path, category: "utilities", name: uiText[key], href: `/${locale}/${path}/` }));
    const langs = LOCALES.filter((l) => l.code !== locale && hit(normalize(`${l.name} ${LANG_EN[l.code] ?? ""} ${l.code} language`))).map((l): Item => ({ kind: "lang", slug: l.code, category: "utilities", name: l.name, desc: LANG_EN[l.code], href: `/${l.code}/` }));
    return [
      { label: ui.cmdCategories, items: cats },
      { label: ui.cmdTools, items: tools },
      { label: ui.bmTitle, items: marks },
      { label: ui.cmdPages, items: pages },
      { label: ui.cmdLanguages, items: langs },
      { label: ui.tags, items: tags },
    ].filter((g) => g.items.length);
  }, [prepared, q, recent, favs, bookmarks, locale, ui]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (it: Item) => {
    if (it.kind === "tool") rememberTool(it.slug);
    setOpen(false);
    if (it.external) {
      window.open(it.href, "_blank", "noopener,noreferrer");
      return;
    }
    router.push(it.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (flat.length ? (a + 1) % flat.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (flat.length ? (a - 1 + flat.length) % flat.length : 0));
    } else if (e.key === "Home" && !q) {
      setActive(0);
    } else if (e.key === "End" && !q) {
      setActive(flat.length - 1);
    } else if (e.key === "Enter") {
      const it = flat[active];
      if (it) {
        e.preventDefault();
        if (e.metaKey || e.ctrlKey) window.open(it.href, "_blank", "noopener");
        else go(it);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      e.preventDefault(); // keep focus in the dialog; arrows move the selection
    }
  };

  const count = TOOLS.length;
  let i = -1;
  return (
    <>
      <button
        type="button"
        onClick={() => show()}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K /"
        aria-label={ui.cmdSearch}
        className="flex h-9 items-center gap-2 rounded-lg border border-border bg-surface-card px-2.5 text-sm text-text-tertiary shadow-xs transition-colors hover:border-border-hover hover:text-text-secondary focus-visible:shadow-focus focus-visible:outline-none sm:w-56 lg:w-64"
      >
        <Search size={16} aria-hidden="true" />
        <span className="hidden flex-1 truncate text-start sm:inline">{ui.cmdSearch}</span>
        <Kbd className="hidden sm:inline-flex">{mac ? "⌘K" : "Ctrl K"}</Kbd>
      </button>
      {open &&
        createPortal(
          <div className="animate-fade-in fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-3 pt-[12vh] backdrop-blur-[2px] sm:px-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
            <div role="dialog" aria-modal="true" aria-label={ui.cmdSearch} className="animate-pop-in flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-surface-card shadow-2xl" onKeyDown={onKeyDown}>
              <div className="relative flex items-center gap-3 border-b border-border px-4">
                <Search size={18} className="shrink-0 text-text-tertiary" aria-hidden="true" />
                <input
                  ref={input}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={ui.cmdPlaceholder.replace("{count}", String(count))}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={`${id}-list`}
                  aria-activedescendant={flat[active] ? `${id}-${active}` : undefined}
                  aria-autocomplete="list"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-14 min-w-0 flex-1 bg-transparent text-base text-text-primary outline-none placeholder:text-text-tertiary"
                />
                <VoiceSearch
                  locale={locale}
                  ui={ui}
                  autoStart={voice}
                  onText={(text, final) => {
                    setQ(text);
                    setActive(0);
                    if (final) input.current?.focus();
                  }}
                />
                <button type="button" onClick={close} className="shrink-0" aria-label={ui.cmdClose}>
                  <Kbd>Esc</Kbd>
                </button>
              </div>
              <div ref={list} id={`${id}-list`} role="listbox" aria-label={ui.cmdSearch} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
                {!index ? (
                  <div className="space-y-2 p-2" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((k) => (
                      <div key={k} className="skeleton h-12 rounded-xl" />
                    ))}
                  </div>
                ) : !flat.length ? (
                  <p className="px-3 py-10 text-center text-sm text-text-tertiary" role="status">
                    {ui.noResults}
                  </p>
                ) : (
                  groups.map((g) => (
                    <div key={g.label} role="group" aria-label={g.label} className="mb-1">
                      <div className="px-3 pb-1 pt-2 text-xs font-medium text-text-tertiary">{g.label}</div>
                      {g.items.map((it) => {
                        i++;
                        const n = i;
                        return (
                          <a
                            key={it.kind + it.slug}
                            href={it.href}
                            id={`${id}-${n}`}
                            data-i={n}
                            role="option"
                            aria-selected={n === active}
                            tabIndex={-1}
                            onMouseMove={() => n !== active && setActive(n)}
                            onClick={(e) => {
                              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
                              e.preventDefault();
                              go(it);
                            }}
                            className={cn("flex items-center gap-3 rounded-xl px-3 py-2 outline-none", n === active ? "bg-surface-section" : "")}
                          >
                            {it.kind === "bookmark" || it.kind === "page" || it.kind === "lang" ? (
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-border bg-surface-section text-text-secondary" aria-hidden="true">
                                {it.kind === "bookmark" ? <BookmarkIcon size={17} /> : it.kind === "lang" ? <Globe size={17} /> : <FileText size={17} />}
                              </span>
                            ) : it.kind === "tag" ? (
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-border bg-surface-section text-text-secondary" aria-hidden="true">
                                <Tag size={17} />
                              </span>
                            ) : it.kind === "cat" ? (
                              <CategoryBadge category={it.category} size="md" className="h-9 w-9 rounded-[10px]" />
                            ) : (
                              <ToolIcon slug={it.slug} category={it.category} size="sm" />
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-text-primary">{it.name}</span>
                              {it.desc && <span className="block truncate text-xs text-text-tertiary">{it.desc}</span>}
                            </span>
                            {n === active && <CornerDownLeft size={15} className="shrink-0 text-text-tertiary rtl:-scale-x-100" aria-hidden="true" />}
                          </a>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
              <div className="hidden items-center gap-4 border-t border-border px-4 py-2.5 text-xs text-text-tertiary sm:flex">
                <span className="flex items-center gap-1.5">
                  <Kbd><ArrowUp size={12} aria-hidden="true" /></Kbd>
                  <Kbd><ArrowDown size={12} aria-hidden="true" /></Kbd>
                  {ui.cmdNavigate}
                </span>
                <span className="flex items-center gap-1.5">
                  <Kbd><CornerDownLeft size={12} aria-hidden="true" /></Kbd>
                  {ui.cmdOpen}
                </span>
                <span className="flex items-center gap-1.5">
                  <Kbd>Esc</Kbd>
                  {ui.cmdClose}
                </span>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Drop on a tool page so it shows under "Recent" in the palette. */
export function RememberVisit({ slug }: { slug: string }) {
  useEffect(() => rememberTool(slug), [slug]);
  return null;
}
