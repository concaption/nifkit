"use client";
// The interactive half of the tool directory (ToolDirectory.tsx): quick tags, search, filter panel and category
// chips, with state in the URL (?q, cat, tags, sort). `children` is the server-rendered default list; it shows
// while no filter is active. The filter data (search.json) and the results view (directory-engine.tsx) are fetched
// on the first sign of use (hover, focus or touch on the toolbar, or filters in the URL), never at page load.
import { intlLocale } from "@/lib/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, LayoutGrid, SlidersHorizontal } from "@/components/icons";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CATEGORY_STYLE } from "@/lib/categories";
import { categoryIcon } from "@/lib/category-icons";
import { loadIndex } from "@/lib/palette";
import type { Category } from "@/lib/tools";
import type { Engine, Hit } from "./directory-engine";

export type DirUi = Record<
  "quickFilters" | "searchPlaceholder" | "filters" | "all" | "tags" | "sortBy" | "sortRelevance" | "sortPopular" | "sortAZ" | "sortZA" | "moreTags" | "fewerTags" | "results" | "removeFilter" | "clearFilters" | "noResults",
  string
>;
/** Which tools the page lists: all, one category, or one tag. */
export type DirScope = { category?: string; tag?: string };
type Sort = "popular" | "az" | "za";
type Mod = typeof import("./directory-engine");
type Data = { mod: Mod; all: Hit[]; tagNames: Record<string, string>; engine: Engine | null };

const TAGS_SHOWN = 12;

export default function DirectoryFilter({
  groups,
  ui,
  locale,
  flat,
  hideTag,
  quickTags,
  scope,
  children,
}: {
  groups: { key: Category; name: string; href: string; n: number }[];
  ui: DirUi;
  locale: string;
  flat: boolean;
  hideTag?: string;
  /** [id, localised name] */
  quickTags?: [string, string][];
  scope: DirScope;
  children: React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | "all">("all");
  const [tags, setTags] = useState<string[]>([]);
  const [sort, setSort] = useState<Sort>("popular");
  const [open, setOpen] = useState(false);
  const [moreTags, setMoreTags] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const showCats = groups.length > 1;

  const started = useRef(false);
  const want = useCallback(() => {
    if (started.current) return;
    started.current = true;
    const names = Object.fromEntries(groups.map((g) => [g.key, g.name])) as Partial<Record<Category, string>>;
    Promise.all([loadIndex(locale), import("./directory-engine")])
      .then(([index, mod]) => {
        const { hits, tagNames } = mod.buildHits(index, locale, scope, names);
        setData({ mod, all: hits, tagNames, engine: null });
      })
      .catch(() => (started.current = false));
    // groups and scope are fixed for the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  // Read filters from the URL once, then keep the URL in sync (replaceState: no history spam).
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    if (p.get("q")) setQ(p.get("q")!);
    const c = p.get("cat") as Category | null;
    if (c && groups.some((g) => g.key === c)) setCat(c);
    const t = (p.get("tags") ?? "").split(",").filter(Boolean);
    if (t.length) {
      setTags(t);
      setOpen(true);
    }
    const s = p.get("sort");
    if (s === "az" || s === "za") setSort(s);
    if (p.get("q") || c || t.length || s) want();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Tags from the URL are checked against the real list once it is here.
  useEffect(() => {
    if (data && tags.some((t) => !(t in data.tagNames))) setTags((cur) => cur.filter((t) => t in data.tagNames));
  }, [data, tags]);
  useEffect(() => {
    const u = new URL(location.href);
    const set = (k: string, v: string) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
    set("q", q.trim());
    set("cat", cat === "all" ? "" : cat);
    set("tags", tags.join(","));
    set("sort", sort === "popular" ? "" : sort);
    if (u.href !== location.href) history.replaceState(history.state, "", u);
  }, [q, cat, tags, sort]);

  const searching = q.trim().length > 0;
  const pristine = !searching && !tags.length && cat === "all" && sort === "popular";
  useEffect(() => {
    if (!pristine || open) want();
  }, [pristine, open, want]);

  const all = data?.all;
  // The engine is built on the first search, not on load (it costs tens of ms on a phone for 1,500 tools).
  const matched = useMemo(() => {
    if (!data || !all) return null;
    if (!searching) return all;
    data.engine ??= data.mod.prepareHits(all);
    return data.mod.searchHits(data.engine, q);
  }, [q, searching, all, data]);
  const withTags = useMemo(() => (matched && tags.length ? matched.filter((h) => tags.every((t) => h.tagIds.includes(t))) : matched), [matched, tags]);
  const results = useMemo(() => {
    if (!withTags) return null;
    const list = cat === "all" ? withTags : withTags.filter((h) => h.category === cat);
    if (sort === "popular") return list;
    const coll = new Intl.Collator(intlLocale(locale));
    return [...list].sort((a, b) => coll.compare(a.name, b.name) * (sort === "az" ? 1 : -1));
  }, [withTags, cat, sort, locale]);

  // Facet counts: categories count after search + tags; tags count after search + category + other tags.
  const catCounts = useMemo(() => {
    const n: Partial<Record<Category, number>> = {};
    if (!withTags) for (const g of groups) n[g.key] = g.n;
    else for (const h of withTags) n[h.category] = (n[h.category] ?? 0) + 1;
    return n;
  }, [withTags, groups]);
  const allCount = withTags ? withTags.length : groups.reduce((n, g) => n + g.n, 0);
  const tagFacets = useMemo(() => {
    if (!matched) return [] as [string, number][];
    const base = (cat === "all" ? matched : matched.filter((h) => h.category === cat)).filter((h) => tags.every((t) => h.tagIds.includes(t)));
    const n = new Map<string, number>();
    for (const h of base) for (const t of h.tagIds) if (t !== hideTag) n.set(t, (n.get(t) ?? 0) + 1);
    const list = [...n].filter(([t, c]) => c > 0 && !tags.includes(t)).sort((a, b) => b[1] - a[1]);
    return [...tags.map((t) => [t, base.length] as [string, number]), ...list];
  }, [matched, cat, tags, hideTag]);

  const quickNames = useMemo(() => Object.fromEntries(quickTags ?? []), [quickTags]);
  const tagName = (t: string) => data?.tagNames[t] ?? quickNames[t] ?? t;
  const active = tags.length + (cat !== "all" && showCats ? 1 : 0) + (sort !== "popular" ? 1 : 0);
  const toggleTag = (t: string) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  const clearAll = () => {
    setTags([]);
    setCat("all");
    setSort("popular");
    setQ("");
  };
  const sortOptions = [
    { value: "popular", label: searching ? ui.sortRelevance : ui.sortPopular },
    { value: "az", label: ui.sortAZ },
    { value: "za", label: ui.sortZA },
  ];
  // A few tags on each result card: active filters first, then the tool's first topic tags (not free / runs locally).
  const cardTags = (ids: string[]) =>
    [...tags.filter((t) => ids.includes(t)), ...ids.filter((t) => !tags.includes(t) && t !== hideTag && t !== "free" && t !== "local")]
      .slice(0, 3)
      .map((id) => ({ id, name: tagName(id), on: tags.includes(id) }));
  const visibleTags = moreTags ? tagFacets : tagFacets.slice(0, TAGS_SHOWN);
  const pill = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none";
  // Signs someone is about to filter: fetch the data now so the first keystroke has it.
  const intent = { onPointerEnter: want, onFocusCapture: want, onTouchStartCapture: want };
  const showResults = !pristine && !!results && !!data;
  const pills = [
    ...(cat !== "all" && showCats ? [{ label: groups.find((g) => g.key === cat)?.name ?? cat, onRemove: () => setCat("all") }] : []),
    ...tags.map((t) => ({ label: `#${tagName(t)}`, onRemove: () => toggleTag(t) })),
    ...(sort !== "popular" ? [{ label: sortOptions.find((o) => o.value === sort)!.label, onRemove: () => setSort("popular") }] : []),
  ];

  return (
    <div>
      {quickTags && quickTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pb-3 pt-2" role="group" aria-label={ui.quickFilters} {...intent}>
          <span className="me-1 text-xs text-text-tertiary">{ui.quickFilters}</span>
          {quickTags.map(([t, name]) => {
            const on = tags.includes(t);
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => toggleTag(t)}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                  on ? "border-brand-primary-strong bg-brand-primary-strong text-brand-on-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
                )}
              >
                {name}
              </button>
            );
          })}
        </div>
      )}
      <div className="sticky top-14 z-10 border-b border-border bg-surface-page/90 py-3 backdrop-blur" {...intent}>
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <SearchInput value={q} onChange={setQ} placeholder={ui.searchPlaceholder} debounceMs={80} />
          </div>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="tool-filters"
            aria-label={ui.filters}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium shadow-xs transition-colors focus-visible:shadow-focus focus-visible:outline-none",
              open || active ? "border-brand-primary text-brand-primary-ink" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
            )}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{ui.filters}</span>
            {active > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand-primary px-1 text-[11px] font-semibold text-brand-on-primary tabular-nums">{active}</span>}
          </button>
        </div>
        {showCats && (
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]" role="toolbar" aria-label={ui.all}>
            {[{ key: "all" as const, name: ui.all, n: allCount }, ...groups.map((g) => ({ key: g.key, name: g.name, n: catCounts[g.key] ?? 0 }))].map((g) => {
              const Icon = g.key === "all" ? LayoutGrid : categoryIcon(g.key);
              return (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={cat === g.key}
                  onClick={() => setCat(g.key)}
                  className={cn(
                    pill,
                    cat === g.key ? "border-brand-primary-strong bg-brand-primary-strong text-brand-on-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
                    g.n === 0 && cat !== g.key && "opacity-45",
                  )}
                >
                  <Icon size={14} aria-hidden="true" style={cat === g.key || g.key === "all" ? undefined : { color: CATEGORY_STYLE[g.key].color }} />
                  {g.name}
                  <span className={cn("text-[11px] tabular-nums", cat === g.key ? "" : "text-text-muted")}>{g.n}</span>
                </button>
              );
            })}
          </div>
        )}
        {open && (
          <div id="tool-filters" className="mt-3 max-h-[45vh] overflow-y-auto border-t border-border pt-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-tertiary">{ui.tags}</span>
              <div className="w-44">
                <Select size="sm" options={sortOptions} value={sort} onChange={(v) => setSort(v as Sort)} aria-label={ui.sortBy} />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={ui.tags}>
              {visibleTags.map(([t, n]) => {
                const on = tags.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleTag(t)}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                      on ? "border-brand-primary-strong bg-brand-primary-strong text-brand-on-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
                    )}
                  >
                    <span className={on ? "" : "text-text-muted"} aria-hidden="true">
                      #
                    </span>
                    {tagName(t)}
                    {!on && <span className="text-[11px] tabular-nums text-text-muted">{n}</span>}
                  </button>
                );
              })}
              {tagFacets.length > TAGS_SHOWN && (
                <button type="button" onClick={() => setMoreTags((v) => !v)} className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-brand-primary-ink hover:underline">
                  {moreTags ? ui.fewerTags : ui.moreTags.replace("{count}", String(tagFacets.length - TAGS_SHOWN))}
                  <ChevronDown size={14} className={cn("transition-transform", moreTags && "rotate-180")} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* The server list stays mounted (hidden) while filtering, so clearing the filters is instant. */}
      <div hidden={showResults}>{children}</div>
      {showResults && data && (
        <data.mod.DirectoryResults results={results!} pills={pills} showClear={active > 0 || searching} onClear={clearAll} cardTags={cardTags} ui={ui} />
      )}
    </div>
  );
}
