"use client";
// Tool browser: search, category chips, tag filters (AND, with live counts), sort, and active-filter pills.
// State lives in the URL (?q, cat, tags, sort) so any filtered view can be shared or bookmarked.
import { intlLocale } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, SlidersHorizontal, X } from "@/components/icons";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import ToolCard from "./ToolCard";
import CategoryBadge from "./CategoryBadge";
import * as Icons from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import { CATEGORY_STYLE } from "@/lib/categories";
import type { DirGroup, DirItem } from "@/lib/directory";
import type { Messages } from "@/lib/messages";
import type { Category } from "@/lib/tools";
import { prepare, search } from "@/lib/search";

type Sort = "popular" | "az" | "za";
type Hit = DirItem & { category: Category; cat: string };

const PREVIEW = 9;
const TAGS_SHOWN = 12;

export default function ToolDirectory({
  groups,
  tagNames,
  ui,
  locale,
  flat = false,
  hideTag,
  quickTags,
}: {
  groups: DirGroup[];
  tagNames: Record<string, string>;
  ui: Messages["ui"];
  locale: string;
  /** Always show one flat grid (category and tag pages). */
  flat?: boolean;
  /** The page's own tag (tag pages): not offered as a filter. */
  hideTag?: string;
  /** One-click tag toggles shown above the search (category pages). */
  quickTags?: string[];
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | "all">("all");
  const [tags, setTags] = useState<string[]>([]);
  const [sort, setSort] = useState<Sort>("popular");
  const [open, setOpen] = useState(false);
  const [moreTags, setMoreTags] = useState(false);
  const showCats = groups.length > 1;

  // Read filters from the URL once, then keep the URL in sync (replaceState: no history spam).
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const known = new Set(Object.keys(tagNames));
    if (p.get("q")) setQ(p.get("q")!);
    const c = p.get("cat") as Category | null;
    if (c && groups.some((g) => g.key === c)) setCat(c);
    const t = (p.get("tags") ?? "").split(",").filter((x) => known.has(x));
    if (t.length) {
      setTags(t);
      setOpen(true);
    }
    const s = p.get("sort");
    if (s === "az" || s === "za") setSort(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const u = new URL(location.href);
    const set = (k: string, v: string) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
    set("q", q.trim());
    set("cat", cat === "all" ? "" : cat);
    set("tags", tags.join(","));
    set("sort", sort === "popular" ? "" : sort);
    if (u.href !== location.href) history.replaceState(history.state, "", u);
  }, [q, cat, tags, sort]);

  const all: Hit[] = useMemo(() => groups.flatMap((g) => g.items.map((i) => ({ ...i, cat: g.name, category: g.key }))), [groups]);
  const searching = q.trim().length > 0;
  // The engine is built on the first search, not on page load (it costs tens of ms on a phone for 1,500 tools).
  const engine = useRef<{ all: Hit[]; e: ReturnType<typeof prepare<Hit>> } | null>(null);
  const matched = useMemo(() => {
    if (!searching) return all;
    if (engine.current?.all !== all) engine.current = { all, e: prepare(all) };
    return search(engine.current.e, q);
  }, [q, searching, all]);
  const withTags = useMemo(() => (tags.length ? matched.filter((h) => tags.every((t) => h.tagIds.includes(t))) : matched), [matched, tags]);
  const results = useMemo(() => {
    const list = cat === "all" ? withTags : withTags.filter((h) => h.category === cat);
    if (sort === "popular") return list;
    const coll = new Intl.Collator(intlLocale(locale));
    return [...list].sort((a, b) => coll.compare(a.name, b.name) * (sort === "az" ? 1 : -1));
  }, [withTags, cat, sort, locale]);

  // Facet counts: categories count after search + tags; tags count after search + category + other tags.
  const catCounts = useMemo(() => {
    const n: Partial<Record<Category, number>> = {};
    for (const h of withTags) n[h.category] = (n[h.category] ?? 0) + 1;
    return n;
  }, [withTags]);
  const tagFacets = useMemo(() => {
    const base = (cat === "all" ? matched : matched.filter((h) => h.category === cat)).filter((h) => tags.every((t) => h.tagIds.includes(t)));
    const n = new Map<string, number>();
    for (const h of base) for (const t of h.tagIds) if (t !== hideTag) n.set(t, (n.get(t) ?? 0) + 1);
    const list = [...n].filter(([t, c]) => c > 0 && !tags.includes(t)).sort((a, b) => b[1] - a[1]);
    return [...tags.map((t) => [t, base.length] as [string, number]), ...list];
  }, [matched, cat, tags, hideTag]);

  const filtered = searching || tags.length > 0 || cat !== "all" || sort !== "popular" || flat;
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
      .map((id) => ({ id, name: tagNames[id] ?? id, on: tags.includes(id) }));
  const visibleTags = moreTags ? tagFacets : tagFacets.slice(0, TAGS_SHOWN);
  const pill = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none";

  return (
    <div>
      {quickTags && quickTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pb-3 pt-2" role="group" aria-label={ui.quickFilters}>
          <span className="me-1 text-xs text-text-tertiary">{ui.quickFilters}</span>
          {quickTags.map((t) => {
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
                {tagNames[t] ?? t}
              </button>
            );
          })}
        </div>
      )}
      <div className="sticky top-14 z-10 border-b border-border bg-surface-page/90 py-3 backdrop-blur">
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
            {[{ key: "all" as const, name: ui.all, n: withTags.length }, ...groups.map((g) => ({ key: g.key, name: g.name, n: catCounts[g.key] ?? 0 }))].map((g) => {
              const Icon = g.key === "all" ? Icons.LayoutGrid : (Icons as unknown as Record<string, IconComponent>)[CATEGORY_STYLE[g.key].icon];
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
                    {tagNames[t] ?? t}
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

      {filtered ? (
        <section className="pt-5" aria-live="polite">
          <div className="mb-3 flex min-h-8 flex-wrap items-center gap-1.5">
            <span className="me-1 text-sm text-text-tertiary">{ui.results.replace("{count}", String(results.length))}</span>
            {cat !== "all" && showCats && <ActivePill label={groups.find((g) => g.key === cat)?.name ?? cat} onRemove={() => setCat("all")} removeLabel={ui.removeFilter} />}
            {tags.map((t) => (
              <ActivePill key={t} label={`#${tagNames[t] ?? t}`} onRemove={() => toggleTag(t)} removeLabel={ui.removeFilter} />
            ))}
            {sort !== "popular" && <ActivePill label={sortOptions.find((o) => o.value === sort)!.label} onRemove={() => setSort("popular")} removeLabel={ui.removeFilter} />}
            {(active > 0 || searching) && (
              <button type="button" onClick={clearAll} className="ms-1 text-[13px] font-medium text-brand-primary-ink hover:underline">
                {ui.clearFilters}
              </button>
            )}
          </div>
          {results.length ? (
            <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((i) => (
                <ToolCard key={i.slug} href={i.href} name={i.name} desc={i.desc} slug={i.slug} category={i.category} tags={cardTags(i.tagIds)} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center">
              <p className="text-sm text-text-secondary">{ui.noResults}</p>
              {(active > 0 || searching) && (
                <button type="button" onClick={clearAll} className="mt-3 text-sm font-medium text-brand-primary-ink hover:underline">
                  {ui.clearFilters}
                </button>
              )}
            </div>
          )}
        </section>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="pt-8">
            <h2 className="mb-3 flex items-center gap-2.5 text-base font-semibold text-text-primary">
              <CategoryBadge category={g.key} size="sm" />
              <Link href={g.href} prefetch={false} className="hover:text-brand-primary">
                {g.name}
              </Link>
              <span className="text-xs font-normal text-text-muted">{g.items.length}</span>
            </h2>
            <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.items.slice(0, PREVIEW).map((i) => (
                <ToolCard key={i.slug} href={i.href} name={i.name} desc={i.desc} slug={i.slug} category={g.key} />
              ))}
            </div>
            {g.items.length > PREVIEW && (
              <Link href={g.href} prefetch={false} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-primary-ink hover:underline">
                {ui.seeAll.replace("{count}", String(g.items.length))}
                <ArrowRight size={14} className="rtl:rotate-180" aria-hidden="true" />
              </Link>
            )}
          </section>
        ))
      )}
    </div>
  );
}

function ActivePill({ label, onRemove, removeLabel }: { label: string; onRemove: () => void; removeLabel: string }) {
  return (
    <span className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface-section pe-1 ps-2.5 text-xs font-medium text-text-primary">
      {label}
      <button type="button" onClick={onRemove} aria-label={removeLabel.replace("{name}", label)} className="grid h-5 w-5 place-items-center rounded-md text-text-tertiary hover:bg-surface-card hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
        <X size={12} aria-hidden="true" />
      </button>
    </span>
  );
}
