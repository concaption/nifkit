"use client";
// Command palette: Cmd/Ctrl+K or "/" opens one search over tools, bookmarks, categories, tags, pages,
// languages and quick actions. Filter chips (Tab cycles them) narrow it; "#" searches tags, ">" pages and actions.
// The index (/<locale>/search.json) is fetched on first open so it never weighs on page loads.
import { intlLocale } from "@/lib/i18n";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowRight, ArrowUp, Bookmark as BookmarkIcon, CornerDownLeft, FileText, Globe, History, Home, Monitor, Moon, Search, Sun, Tag, X } from "@/components/icons";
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
import { normalize, prepare, prepareIndex as prepareSearchIndex, search, type SearchIndexData } from "@/lib/search";
import { getPrefs } from "@/lib/prefs";
import { pairEntryHref, type PairEntry } from "@/lib/pair-index";

// tools: [slug, category, name, desc, English name, tag indexes into `tags`, keywords?] (see search.json/route.ts).
type Index = { tools: [string, Category, string, string, string, number[]?, string?][]; categories: [Category, string, string?, number?][]; tags?: [string, string, string, number?][]; pairs?: PairEntry[] };
type Kind = "tool" | "pair" | "cat" | "tag" | "bookmark" | "page" | "lang" | "action" | "query" | "more";
// `base` (pairs): the converter a unit-pair page presets; its icon is shown and it is what "recent tools" remembers.
type Item = { kind: Kind; slug: string; category: Category; name: string; desc?: string; href: string; external?: boolean; run?: () => void; base?: string; nested?: boolean };
type Scope = "all" | "tools" | "bookmarks" | "cats" | "tags" | "go";
const SCOPES: Scope[] = ["all", "tools", "bookmarks", "cats", "tags", "go"];
type Group = { label: string; scope: Scope; items: Item[]; total?: number };

// English names of the language options, so "german" or "spanish" finds them in any locale.
const LANG_EN: Record<string, string> = { en: "English", ar: "Arabic", bho: "Bhojpuri", de: "German", es: "Spanish", fr: "French", hi: "Hindi", ja: "Japanese", kn: "Kannada", ko: "Korean", mai: "Maithili", pl: "Polish", pt: "Portuguese", skr: "Saraiki", ta: "Tamil", te: "Telugu", ur: "Urdu", vi: "Vietnamese", zh: "Chinese" };
// Site pages the palette can open: [path, ui key, English name and extra search words].
const PAGES: [string, string, string][] = [
  ["", "nfHome", "home homepage main page front page all tools directory"],
  ["settings", "settings", "settings preferences theme language analytics"],
  ["bookmarks", "bmTitle", "bookmarks bookmark manager links"],
  ["start", "startLink", "start page new tab home"],
  ["privacy", "privacy", "privacy data storage offline"],
  ["contact", "contact", "contact feedback email"],
  ["sponsor", "becomeSponsor", "sponsor advertise"],
  ["sitemap", "sitemap", "sitemap site map all tools list index every tool page directory"],
];

const RECENT_KEY = "toolkit:recent";
const QUERIES_KEY = "toolkit:recent-queries";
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
/** Turn the search index into the ranked engine the palette uses (shared with the Start page and 404 search). */
export function prepareIndex(index: Index) {
  const p = prepareSearchIndex<Category>(index as unknown as SearchIndexData);
  return { ...p, cats: index.categories, tags: index.tags ?? [] };
}
export type PreparedIndex = ReturnType<typeof prepareIndex>;
const OPEN_EVENT = "toolkit:cmdk";
/** Open the command palette from anywhere (e.g. the home hero search). */
export const openPalette = (opts?: { voice?: boolean; tags?: string[] }) => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: opts ?? {} }));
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

/** Past searches (this device only, never sent anywhere). Same "recent tools" preference gates them. */
function readQueries(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(QUERIES_KEY) || "[]");
    return Array.isArray(v) ? v.filter((s) => typeof s === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}
function rememberQuery(q: string) {
  const t = q.trim();
  if (t.length < 2 || !getPrefs().recentTools) return;
  try {
    localStorage.setItem(QUERIES_KEY, JSON.stringify([t, ...readQueries().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 5)));
  } catch {}
}
function forgetQueries() {
  try {
    localStorage.removeItem(QUERIES_KEY);
  } catch {}
}

/** Score short fields against query words: every word must start a word (or sit inside one, 3+ letters) of some field. */
function fieldScore(fields: [string, number][], words: string[], whole: string): number {
  let total = 0;
  for (const w of words) {
    let best = 0;
    for (const [f, weight] of fields) {
      if (!f) continue;
      const s = f === w ? 100 : f.startsWith(w) ? 85 : f.split(" ").some((x) => x.startsWith(w)) ? 70 : w.length >= 3 && f.includes(w) ? 45 : 0;
      best = Math.max(best, s * weight);
    }
    if (!best) return 0;
    total += best;
  }
  const lead = fields[0]?.[0] ?? "";
  return total / words.length + (lead.startsWith(whole) ? 20 : 0);
}
const ranked = <T,>(list: T[], score: (x: T) => number) =>
  list
    .map((x) => [x, score(x)] as const)
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([x]) => x);

/** Bold the parts of `text` that match a query word (case-insensitive; accents left as typed). */
function Hl({ text, words }: { text: string; words: string[] }) {
  const ws = words.filter((w) => w.length > 0).sort((a, b) => b.length - a.length);
  if (!ws.length) return <>{text}</>;
  const re = new RegExp(`(${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  const parts = text.split(re);
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i} className="bg-transparent font-semibold text-brand-primary-ink">{p}</mark> : p))}</>;
}

function applyTheme(m: "system" | "light" | "dark") {
  try {
    if (m === "system") localStorage.removeItem("theme");
    else localStorage.setItem("theme", m);
  } catch {}
  document.documentElement.classList.toggle("dark", m === "dark" || (m === "system" && matchMedia("(prefers-color-scheme: dark)").matches));
  window.dispatchEvent(new Event("toolkit:theme"));
}

// The first tool of each category is its most popular one.
const POPULAR = CATEGORIES.map((c) => TOOLS.find((t) => t.category === c)!.slug).slice(0, 8);

export default function CommandPalette({ locale, ui }: { locale: Locale; ui: Messages["ui"] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState<Index | null>(null);
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  // Tag filters (AND): every listed tool carries all of them. Added from the Tags list, "#tag " tokens or openPalette({ tags }).
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [queries, setQueries] = useState<string[]>([]);
  const [mac, setMac] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const id = useId();
  const uiText = ui as unknown as Record<string, string>;
  const tx = (key: string, fallback: string) => uiText[key] || fallback;

  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)), []);

  const [voice, setVoice] = useState(false);
  const show = useCallback((e?: Event) => {
    const detail = (e as CustomEvent<{ voice?: boolean; tags?: string[] }> | undefined)?.detail;
    setVoice(!!detail?.voice);
    opener.current = document.activeElement as HTMLElement | null;
    setRecent(readRecent());
    setQueries(readQueries());
    setQ("");
    setTagFilter(detail?.tags?.length ? detail.tags : []);
    setScope(detail?.tags?.length ? "tools" : "all");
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

  // "#pdf" searches tags, ">dark" searches pages and actions; otherwise the chip decides.
  const prefix = q.startsWith("#") ? "tags" : q.startsWith(">") ? "go" : null;
  const eff: Scope = prefix ?? scope;
  const text = prefix ? q.slice(1) : q;
  const nq = normalize(text);
  const words = useMemo(() => nq.split(" ").filter(Boolean), [nq]);
  const rawWords = useMemo(() => text.trim().split(/\s+/).filter(Boolean), [text]);

  // Every source, fully matched; groups below slice them per scope.
  const pools = useMemo(() => {
    if (!prepared || !index) return null;
    const bySlug = new Map(prepared.tools.map((t) => [t.slug, t]));
    const tool = (t: (typeof prepared.tools)[number]): Item => ({ kind: "tool", slug: t.slug, category: t.category, name: t.name, desc: t.desc, href: `/${locale}/${t.slug}/` });
    const count = (n?: number) => (n ? ui.toolsCount.replace("{count}", new Intl.NumberFormat(intlLocale(locale)).format(n)) : undefined);
    const catItems = index.categories.map(([c, name, en, n]) => ({ item: { kind: "cat", slug: c, category: c, name, desc: count(n), href: `/${locale}/c/${c}/` } as Item, f: [[normalize(name), 1], [normalize(en ?? ""), 0.9], [c, 0.8]] as [string, number][] }));
    const tagItems = (index.tags ?? []).filter(([, , , n]) => n !== 0).map(([tid, name, en, n]) => ({ item: { kind: "tag", slug: tid, category: "utilities", name: "#" + name, desc: count(n), href: `/${locale}/t/${tid}/` } as Item, f: [[normalize(name), 1], [normalize(en), 0.9], [tid.replace(/-/g, " "), 0.8]] as [string, number][] }));
    // Categories and tags go through the same engine as tools (typos, synonyms, English names in every locale).
    const catEngine = prepare(index.categories.map(([c, name, en]) => ({ slug: c, name, alt: en || undefined, desc: "" })));
    const tagEngine = prepare((index.tags ?? []).filter(([, , , n]) => n !== 0).map(([tid, name, en]) => ({ slug: tid, name, alt: en || undefined, kw: tid.replace(/-/g, " "), desc: "" })));
    const catBy = new Map(catItems.map((x) => [x.item.slug, x.item]));
    const tagBy = new Map(tagItems.map((x) => [x.item.slug, x.item]));
    const tagLabel = (tid: string) => tagBy.get(tid)?.name.slice(1) ?? tid;
    /** "#pdf" or "#Images" (any locale) -> tag id. */
    const resolveTag = (tok: string) => {
      const n = normalize(tok);
      const hit = (index.tags ?? []).find(([tid, name, en]) => tid === tok.toLowerCase() || normalize(name) === n || (en && normalize(en) === n));
      return hit?.[0];
    };
    const folderName = new Map(bookmarks.folders.map((f) => [f.id, f.name]));
    const markItems = bookmarks.items.map((b) => {
      const host = b.url.replace(/^https?:\/\/(www\.)?/, "").split(/[/?#]/)[0];
      const folder = b.folder ? folderName.get(b.folder) : "";
      return {
        b,
        item: { kind: "bookmark", slug: b.id, category: "utilities", name: b.title || host, desc: [host, folder, b.tags.length ? b.tags.map((t) => "#" + t).join(" ") : ""].filter(Boolean).join("  ·  "), href: b.url, external: true } as Item,
        f: [[normalize(b.title), 1], [normalize(host), 0.85], [normalize(b.tags.join(" ")), 0.8], [normalize(folder ?? ""), 0.7], [normalize(b.url), 0.5]] as [string, number][],
      };
    });
    const pageItems = PAGES.map(([path, key, extra]) => ({ item: { kind: "page", slug: path, category: "utilities", name: uiText[key], href: path ? `/${locale}/${path}/` : `/${locale}/` } as Item, f: [[normalize(uiText[key] ?? ""), 1], [extra, 0.8]] as [string, number][] }));
    const themes: ["light" | "dark" | "system", string, string][] = [
      ["light", ui.themeLight, "light mode theme bright day"],
      ["dark", ui.themeDark, "dark mode theme night black"],
      ["system", ui.themeSystem, "system theme auto device mode"],
    ];
    const actionItems = themes.map(([m, label, extra]) => ({
      item: { kind: "action", slug: "theme-" + m, category: "utilities", name: `${ui.setTheme}: ${label}`, href: "#", run: () => applyTheme(m) } as Item,
      f: [[normalize(`${ui.setTheme} ${label}`), 1], [extra, 0.8]] as [string, number][],
    }));
    const langItems = LOCALES.filter((l) => l.code !== locale).map((l) => ({ item: { kind: "lang", slug: l.code, category: "utilities", name: l.name, desc: LANG_EN[l.code], href: `/${l.code}/` } as Item, f: [[normalize(l.name), 1], [normalize(LANG_EN[l.code] ?? ""), 1], [l.code, 0.9], ["language", 0.6]] as [string, number][] }));
    // Unit-pair pages ("cm to inches"): searched separately and only for 2+ word queries, so a single word like
    // "inches" does not flood the list; at most 3, each placed right under its converter.
    const pairDocs = (index.pairs ?? []).map((e) => ({ slug: e[0], name: e[2], alt: e[3], desc: bySlug.get(e[1])?.name ?? "", e }));
    const pairEngine = prepare(pairDocs);
    const pairItem = (d: (typeof pairDocs)[number], nested: boolean): Item => {
      const b = bySlug.get(d.e[1]);
      return { kind: "pair", slug: d.slug, base: d.e[1], category: b?.category ?? "utilities", name: d.name, desc: d.desc, href: pairEntryHref(locale, d.e), nested };
    };
    return { bySlug, tool, catItems, tagItems, markItems, pageItems, actionItems, langItems, pairEngine, pairItem, catEngine, tagEngine, catBy, tagBy, tagLabel, resolveTag };
  }, [prepared, index, bookmarks, locale, ui, uiText]);

  const groups = useMemo((): Group[] => {
    if (!prepared || !pools) return [];
    const { bySlug, tool } = pools;
    const pick = <T extends { item: Item; f: [string, number][] }>(xs: T[]) => ranked(xs, (x) => fieldScore(x.f, words, nq)).map((x) => x.item);
    const scoped = eff !== "all";
    if (tagFilter.length) {
      // Tag filter on: tools carrying every tag (narrowed by the words), plus tags that narrow further.
      const opts = { tags: tagFilter };
      const found = search(prepared.engine, text, Infinity, opts);
      const tagsHere = nq
        ? search(pools.tagEngine, text, 6).map((d) => pools.tagBy.get(d.slug)!).filter((it) => it && !tagFilter.includes(it.slug))
        : (() => {
            const n = new Map<string, number>();
            for (const t of found) for (const id of t.tagIds) if (!tagFilter.includes(id) && id !== "free" && id !== "local") n.set(id, (n.get(id) ?? 0) + 1);
            return [...n]
              .filter(([, c]) => c < found.length)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 8)
              .map(([id, c]) => ({ ...pools.tagBy.get(id)!, desc: ui.toolsCount.replace("{count}", new Intl.NumberFormat(intlLocale(locale)).format(c)) }))
              .filter((it) => it.slug);
          })();
      return [
        { label: nq ? ui.tags : tx("cmdRefine", "Narrow down"), scope: "tags" as Scope, items: tagsHere },
        { label: ui.cmdTools, scope: "tools" as Scope, items: found.slice(0, 120).map(tool), total: found.length > 8 ? found.length : undefined },
      ].filter((g) => g.items.length);
    }
    if (!nq) {
      const fav = favs.slice(0, 6).map((s) => bySlug.get(s)).filter(Boolean).map((t) => tool(t!));
      const rec = recent.filter((s) => !favs.slice(0, 6).includes(s)).map((s) => bySlug.get(s)).filter(Boolean).map((t) => tool(t!));
      const pop = POPULAR.filter((s) => !recent.includes(s) && !favs.includes(s)).map((s) => bySlug.get(s)).filter(Boolean).map((t) => tool(t!));
      const cats = pools.catItems.map((x) => x.item);
      const pins = bookmarks.pins.map((pid) => pools.markItems.find((m) => m.b.id === pid)?.item).filter(Boolean) as Item[];
      const latest = [...pools.markItems].sort((a, b) => b.b.added - a.b.added).map((m) => m.item).filter((it) => !pins.includes(it));
      const go = [...pools.actionItems, ...pools.pageItems, ...pools.langItems].map((x) => x.item);
      const past = queries.map((qq): Item => ({ kind: "query", slug: qq, category: "utilities", name: qq, href: "#" }));
      // Home first when we're not already there (the Start page and zen mode have no header or footer link back).
      const home = pools.pageItems[0].item;
      const away = typeof window !== "undefined" && window.location.pathname.replace(/\/$/, "") !== home.href.replace(/\/$/, "");
      const by: Record<Scope, Group[]> = {
        all: [
          { label: ui.cmdPages, scope: "go", items: away ? [home] : [] },
          { label: tx("cmdRecentSearches", "Recent searches"), scope: "all", items: past },
          { label: ui.favourites, scope: "tools", items: fav },
          { label: ui.cmdRecent, scope: "tools", items: rec },
          { label: ui.cmdPopular, scope: "tools", items: pop },
          { label: ui.cmdCategories, scope: "cats", items: cats },
        ],
        tools: [
          { label: ui.favourites, scope: "tools", items: fav },
          { label: ui.cmdRecent, scope: "tools", items: rec },
          { label: ui.cmdPopular, scope: "tools", items: pop },
        ],
        bookmarks: [{ label: ui.bmTitle, scope: "bookmarks", items: [...pins, ...latest].slice(0, 50) }],
        cats: [{ label: ui.cmdCategories, scope: "cats", items: cats }],
        tags: [{ label: ui.tags, scope: "tags", items: pools.tagItems.map((x) => x.item).slice(0, 60) }],
        go: [{ label: ui.cmdPages, scope: "go", items: go }],
      };
      return by[eff].filter((g) => g.items.length);
    }
    const favSet = new Set(favs);
    const found = search(prepared.engine, text, 120).map(tool);
    found.sort((a, b) => Number(favSet.has(b.slug)) - Number(favSet.has(a.slug)));
    const pairHits = words.length >= 2 ? search(pools.pairEngine, text, 3) : [];
    const tools: Item[] = [];
    const placed = new Set<string>();
    for (const t of found) {
      tools.push(t);
      for (const d of pairHits) if (d.e[1] === t.slug && !placed.has(d.slug)) (placed.add(d.slug), tools.push(pools.pairItem(d, true)));
    }
    // A pair whose converter did not match the words goes first: the query named the pair, not the tool.
    tools.unshift(...pairHits.filter((d) => !placed.has(d.slug)).map((d) => pools.pairItem(d, false)));
    const cats = search(pools.catEngine, text).map((d) => pools.catBy.get(d.slug)!);
    const tags = search(pools.tagEngine, text).map((d) => pools.tagBy.get(d.slug)!);
    const marks = ranked(pools.markItems, (x) => {
      const s = fieldScore(x.f, words, nq);
      return s && s + (bookmarks.pins.includes(x.b.id) ? 5 : 0);
    }).map((x) => x.item);
    const go = [...pick(pools.actionItems), ...pick(pools.pageItems), ...pick(pools.langItems)];
    const all: Group[] = [
      { label: ui.cmdCategories, scope: "cats", items: cats },
      { label: ui.cmdTools, scope: "tools", items: tools },
      { label: ui.bmTitle, scope: "bookmarks", items: marks },
      { label: ui.tags, scope: "tags", items: tags },
      { label: ui.cmdPages, scope: "go", items: go },
    ];
    if (scoped) return all.filter((g) => g.scope === eff && g.items.length);
    // Mixed view: a few of each, with "Show all" jumping to that filter.
    const cap: Record<Scope, number> = { all: 0, cats: 3, tools: 8, bookmarks: 5, tags: 4, go: 4 };
    return all
      .filter((g) => g.items.length)
      .map((g) => {
        const n = cap[g.scope];
        if (g.items.length <= n) return g;
        const more: Item = { kind: "more", slug: "more-" + g.scope, category: "utilities", name: tx("cmdShowAll", "Show all {n}").replace("{n}", new Intl.NumberFormat(intlLocale(locale)).format(g.items.length)), desc: g.label, href: "#", run: () => setScope(g.scope) };
        return { ...g, total: g.items.length, items: [...g.items.slice(0, n), more] };
      });
  }, [prepared, pools, eff, nq, text, words, recent, queries, favs, bookmarks, locale, ui, tagFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Result counts for the chips (only while typing).
  const counts = useMemo(() => {
    if (!pools || !prepared || !nq || tagFilter.length) return null;
    const n = (xs: { f: [string, number][] }[]) => xs.filter((x) => fieldScore(x.f, words, nq) > 0).length;
    return {
      tools: search(prepared.engine, text, 120).length + (words.length >= 2 ? search(pools.pairEngine, text, 3).length : 0),
      bookmarks: n(pools.markItems),
      cats: search(pools.catEngine, text).length,
      tags: search(pools.tagEngine, text).length,
      go: n(pools.actionItems) + n(pools.pageItems) + n(pools.langItems),
    } as Partial<Record<Scope, number>>;
  }, [pools, prepared, nq, text, words, tagFilter]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  useEffect(() => setActive(0), [q, scope, tagFilter]);

  /** Typing: complete "#tag " tokens become tag filters. */
  const typeQuery = (v: string) => {
    if (pools && v.includes("#")) {
      const found: string[] = [];
      const rest = v.replace(/(^|\s)#([^\s#]+)(?=\s)/g, (all, sp: string, tok: string) => {
        const tid = pools.resolveTag(tok);
        if (!tid) return all;
        found.push(tid);
        return sp;
      });
      if (found.length) {
        setTagFilter((f) => [...new Set([...f, ...found])]);
        setScope("tools");
        v = rest.replace(/^\s+/, "");
      }
    }
    setQ(v);
  };
  const addTag = (tid: string) => {
    setTagFilter((f) => (f.includes(tid) ? f : [...f, tid]));
    setScope("tools");
    setQ("");
    input.current?.focus();
  };
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (it: Item, newTab = false) => {
    if (it.kind === "query") {
      typeQuery(it.name + " ");
      input.current?.focus();
      return;
    }
    if (it.kind === "tag" && !newTab) {
      addTag(it.slug);
      return;
    }
    if (it.kind === "more") {
      it.run?.();
      input.current?.focus();
      return;
    }
    rememberQuery([...tagFilter.map((t) => "#" + t), q.replace(/^[#>]/, "")].join(" "));
    if (it.kind === "action") {
      it.run?.();
      close();
      return;
    }
    if (it.kind === "tool") rememberTool(it.slug);
    if (it.kind === "pair" && it.base) rememberTool(it.base);
    if (newTab || it.external) {
      window.open(it.href, "_blank", "noopener,noreferrer");
      if (!newTab) setOpen(false);
      return;
    }
    setOpen(false);
    router.push(it.href);
  };

  const cycle = (dir: 1 | -1) => {
    setScope((s) => SCOPES[(SCOPES.indexOf(prefix ?? s) + dir + SCOPES.length) % SCOPES.length]);
    if (prefix) setQ(q.slice(1));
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
        go(it, (e.metaKey || e.ctrlKey) && it.href !== "#");
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (tagFilter.length) {
        setTagFilter([]);
        setScope("all");
      } else if (scope !== "all" || prefix) {
        setScope("all");
        if (prefix) setQ(q.slice(1));
      } else close();
    } else if (e.key === "Backspace" && !q && tagFilter.length) {
      setTagFilter((f) => f.slice(0, -1));
    } else if (e.key === "Backspace" && !q && scope !== "all") {
      setScope("all");
    } else if (e.key === "Tab") {
      e.preventDefault(); // Tab cycles the filter; arrows move the selection
      cycle(e.shiftKey ? -1 : 1);
    }
  };

  const scopeLabel: Record<Scope, string> = { all: ui.all, tools: ui.cmdTools, bookmarks: ui.bmTitle, cats: ui.cmdCategories, tags: ui.tags, go: ui.cmdPages };
  const count = TOOLS.length;
  const placeholder = tagFilter.length
    ? tx("cmdSearchTagged", "Search tools tagged {tags}...").replace("{tags}", tagFilter.map((t) => "#" + (pools?.tagLabel(t) ?? t)).join(" "))
    : eff === "all" ? ui.cmdPlaceholder.replace("{count}", String(count)) : tx("cmdSearchIn", "Search {scope}...").replace("{scope}", scopeLabel[eff].toLocaleLowerCase(intlLocale(locale)));
  const nf = new Intl.NumberFormat(intlLocale(locale));
  const square = "grid h-9 w-9 shrink-0 place-items-center rounded-[calc(var(--fx-radius-xl)-2px)] border border-border bg-surface-section text-text-secondary";
  let i = -1;
  return (
    <>
      <button
        type="button"
        onClick={() => show()}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K /"
        aria-label={ui.cmdSearch}
        className="flex h-9 items-center gap-2 rounded-xl border border-border bg-surface-card px-2.5 text-sm text-text-tertiary shadow-xs transition-colors hover:border-border-hover hover:text-text-secondary focus-visible:shadow-focus focus-visible:outline-none touch:h-11 max-sm:w-9 max-sm:justify-center max-sm:px-0 max-sm:touch:w-11 sm:w-56 lg:w-64"
      >
        <Search size={16} aria-hidden="true" />
        <span className="hidden flex-1 truncate text-start sm:inline">{ui.cmdSearch}</span>
        <Kbd className="hidden sm:inline-flex">{mac ? "⌘K" : "Ctrl K"}</Kbd>
      </button>
      {open &&
        createPortal(
          <div className="animate-fade-in fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-3 pt-[10vh] backdrop-blur-[2px] sm:px-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
            <div role="dialog" aria-modal="true" aria-label={ui.cmdSearch} className="animate-pop-in flex max-h-[76vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-surface-card shadow-2xl" onKeyDown={onKeyDown}>
              <div className="relative flex items-center gap-3 border-b border-border px-4">
                <Search size={18} className="shrink-0 text-text-tertiary" aria-hidden="true" />
                {tagFilter.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTagFilter((f) => f.filter((x) => x !== t));
                      input.current?.focus();
                    }}
                    className="inline-flex max-w-32 shrink-0 items-center gap-1 rounded-md border border-border bg-surface-section px-2 py-1 text-xs font-medium text-text-primary"
                    aria-label={tx("cmdRemoveTag", "Remove tag {name}").replace("{name}", pools?.tagLabel(t) ?? t)}
                  >
                    <span className="text-text-muted" aria-hidden="true">#</span>
                    <span className="truncate">{pools?.tagLabel(t) ?? t}</span>
                    <X size={12} aria-hidden="true" />
                  </button>
                ))}
                {eff !== "all" && !tagFilter.length && (
                  <button
                    type="button"
                    onClick={() => {
                      setScope("all");
                      if (prefix) setQ(q.slice(1));
                      input.current?.focus();
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-brand-primary/10 px-2 py-1 text-xs font-medium text-brand-primary-ink"
                    aria-label={`${scopeLabel[eff]}: ${ui.cmdClose}`}
                  >
                    {scopeLabel[eff]}
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
                <input
                  ref={input}
                  value={q}
                  onChange={(e) => typeQuery(e.target.value)}
                  placeholder={placeholder}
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
                  onText={(t, final) => {
                    setQ(t);
                    setActive(0);
                    if (final) input.current?.focus();
                  }}
                />
                <button type="button" onClick={close} className="shrink-0" aria-label={ui.cmdClose}>
                  <Kbd>Esc</Kbd>
                </button>
              </div>
              <div role="tablist" aria-label={tx("cmdFilter", "Filter")} className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 py-2 [scrollbar-width:none]">
                {SCOPES.map((s) => {
                  const n = s === "all" ? undefined : counts?.[s];
                  const on = eff === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      tabIndex={-1}
                      onClick={() => {
                        setScope(s);
                        if (prefix) setQ(q.slice(1));
                        input.current?.focus();
                      }}
                      className={cn(
                        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors",
                        on ? "bg-text-primary text-surface-card" : "text-text-secondary hover:bg-surface-section hover:text-text-primary",
                        n === 0 && !on && "opacity-50",
                      )}
                    >
                      {scopeLabel[s]}
                      {n !== undefined && <span className={cn("tabular-nums", on ? "opacity-70" : "text-text-tertiary")}>{nf.format(n)}</span>}
                    </button>
                  );
                })}
              </div>
              <div ref={list} id={`${id}-list`} role="listbox" aria-label={ui.cmdSearch} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
                {!index ? (
                  <div className="space-y-2 p-2" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((k) => (
                      <div key={k} className="skeleton h-12 rounded-xl" />
                    ))}
                  </div>
                ) : !flat.length ? (
                  <div className="px-3 py-10 text-center" role="status">
                    <p className="text-sm text-text-tertiary">{ui.noResults}</p>
                    {eff !== "all" && nq && (
                      <button type="button" onClick={() => setScope("all")} className="mt-3 text-sm font-medium text-brand-primary-ink hover:underline">
                        {tx("cmdSearchEverywhere", "Search everything instead")}
                      </button>
                    )}
                  </div>
                ) : (
                  groups.map((g) => (
                    <div key={g.label + g.scope} role="group" aria-label={g.label} className="mb-1">
                      <div className="flex items-center gap-2 px-3 pb-1 pt-2 text-xs font-medium text-text-tertiary">
                        <span>{g.label}</span>
                        {g.total && <span className="tabular-nums">{nf.format(g.total)}</span>}
                        {g.items[0]?.kind === "query" && (
                          <button
                            type="button"
                            onClick={() => {
                              forgetQueries();
                              setQueries([]);
                              input.current?.focus();
                            }}
                            className="ms-auto rounded-sm px-1 hover:text-text-primary"
                          >
                            {(ui as unknown as { picker?: { clear?: string } }).picker?.clear ?? "Clear"}
                          </button>
                        )}
                      </div>
                      {g.items.map((it) => {
                        i++;
                        const n = i;
                        const sel = n === active;
                        return (
                          <a
                            key={it.kind + it.slug}
                            href={it.href}
                            id={`${id}-${n}`}
                            data-i={n}
                            role="option"
                            aria-selected={sel}
                            tabIndex={-1}
                            onMouseMove={() => n !== active && setActive(n)}
                            onClick={(e) => {
                              if (it.href !== "#" && (e.metaKey || e.ctrlKey || e.shiftKey || e.button)) return;
                              e.preventDefault();
                              go(it);
                            }}
                            className={cn("flex items-center gap-3 rounded-xl px-3 outline-none", it.kind === "more" || it.kind === "query" ? "py-1.5" : "py-2", it.nested && "ps-9", sel ? "bg-surface-section" : "")}
                          >
                            {it.kind === "more" ? (
                              <span className="grid h-6 w-9 shrink-0 place-items-center text-text-tertiary" aria-hidden="true">
                                <ArrowRight size={15} className="rtl:-scale-x-100" />
                              </span>
                            ) : it.kind === "query" ? (
                              <span className="grid h-6 w-9 shrink-0 place-items-center text-text-tertiary" aria-hidden="true">
                                <History size={15} />
                              </span>
                            ) : it.kind === "action" ? (
                              <span className={square} aria-hidden="true">
                                {it.slug === "theme-dark" ? <Moon size={17} /> : it.slug === "theme-light" ? <Sun size={17} /> : <Monitor size={17} />}
                              </span>
                            ) : it.kind === "bookmark" || it.kind === "page" || it.kind === "lang" ? (
                              <span className={square} aria-hidden="true">
                                {it.kind === "bookmark" ? <BookmarkIcon size={17} /> : it.kind === "lang" ? <Globe size={17} /> : it.slug === "" ? <Home size={17} /> : <FileText size={17} />}
                              </span>
                            ) : it.kind === "tag" ? (
                              <span className={square} aria-hidden="true">
                                <Tag size={17} />
                              </span>
                            ) : it.kind === "cat" ? (
                              <CategoryBadge category={it.category} size="md" className="h-9 w-9 rounded-[calc(var(--fx-radius-xl)-2px)]" />
                            ) : (
                              <ToolIcon slug={it.base ?? it.slug} category={it.category} size="sm" />
                            )}
                            <span className="min-w-0 flex-1">
                              <span className={cn("block truncate text-sm", it.kind === "more" ? "font-medium text-brand-primary-ink" : it.kind === "query" ? "text-text-secondary" : "font-medium text-text-primary")}>
                                {it.kind === "more" || it.kind === "query" ? it.name : <Hl text={it.name} words={rawWords} />}
                              </span>
                              {it.desc && it.kind !== "more" && <span className="block truncate text-xs text-text-tertiary">{it.kind === "bookmark" ? <Hl text={it.desc} words={rawWords} /> : it.desc}</span>}
                            </span>
                            {sel && <CornerDownLeft size={15} className="shrink-0 text-text-tertiary rtl:-scale-x-100" aria-hidden="true" />}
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
                  <Kbd>Tab</Kbd>
                  {tx("cmdFilterHint", "to filter")}
                </span>
                <span className="ms-auto flex items-center gap-1.5">
                  <Kbd>#</Kbd>
                  {ui.tags}
                  <Kbd>&gt;</Kbd>
                  {ui.cmdPages}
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
