"use client";
// The heavy half of the tool directory, loaded only once someone filters: turns the locale's search index into the
// directory's items (the same fields lib/directory.ts builds on the server), and draws the filtered results with
// the client tool card. See ToolDirectory.tsx and DirectoryFilter.tsx.
import { X } from "@/components/icons";
import ToolCard from "./ToolCard";
import { prepare, search } from "@/lib/search";
import type { SearchIndex } from "@/lib/palette";
import type { Category } from "@/lib/tools";
import type { DirScope, DirUi } from "./DirectoryFilter";

export type Hit = { slug: string; name: string; desc: string; href: string; alt?: string; tags?: string; tagIds: string[]; kw?: string; rank: number; category: Category; cat: string };

/** Items for this scope, in registry order, with the fields buildDirectory() gives the server list. */
export function buildHits(index: SearchIndex, locale: string, scope: DirScope, catNames: Partial<Record<Category, string>>) {
  const tags = index.tags ?? [];
  const tagNames: Record<string, string> = {};
  for (const [id, name] of tags) tagNames[id] = name;
  const seen: Record<string, number> = {};
  const hits: Hit[] = [];
  for (const [slug, category, name, desc, en, tagIdx, kw] of index.tools) {
    const i = (seen[category] = (seen[category] ?? -1) + 1);
    if (!(category in catNames)) continue;
    if (scope.category && category !== scope.category) continue;
    const ids = (tagIdx ?? []).map((n) => tags[n]?.[0]).filter(Boolean) as string[];
    if (scope.tag && !ids.includes(scope.tag)) continue;
    hits.push({
      slug,
      name,
      desc,
      href: `/${locale}/${slug}/`,
      alt: locale === "en" ? undefined : en || name,
      tags: (tagIdx ?? [])
        .map((n) => tags[n])
        .filter(Boolean)
        .map(([, tn, ten]) => (locale === "en" ? tn : `${tn} ${ten || tn}`))
        .join(" "),
      tagIds: ids,
      kw: kw || undefined,
      rank: 1 - Math.min(i, 40) / 40,
      category,
      cat: catNames[category] ?? category,
    });
  }
  // Category by category (the page's group order), registry order inside each, like the server list.
  const order = Object.keys(catNames);
  hits.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  return { hits, tagNames };
}

export type Engine = ReturnType<typeof prepare<Hit>>;
export const prepareHits = (hits: Hit[]) => prepare(hits);
export const searchHits = (e: Engine, q: string) => search(e, q);

type Pill = { label: string; onRemove: () => void };

/** The filtered view: count, active-filter pills, then the cards (or an empty state). */
export function DirectoryResults({
  results,
  pills,
  showClear,
  onClear,
  cardTags,
  ui,
}: {
  results: Hit[];
  pills: Pill[];
  showClear: boolean;
  onClear: () => void;
  cardTags: (ids: string[]) => { id: string; name: string; on?: boolean }[];
  ui: DirUi;
}) {
  return (
    <section className="pt-5" aria-live="polite">
      <div className="mb-3 flex min-h-8 flex-wrap items-center gap-1.5">
        <span className="me-1 text-sm text-text-tertiary">{ui.results.replace("{count}", String(results.length))}</span>
        {pills.map((p) => (
          <ActivePill key={p.label} label={p.label} onRemove={p.onRemove} removeLabel={ui.removeFilter} />
        ))}
        {showClear && (
          <button type="button" onClick={onClear} className="ms-1 text-[13px] font-medium text-brand-primary-ink hover:underline">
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
          {showClear && (
            <button type="button" onClick={onClear} className="mt-3 text-sm font-medium text-brand-primary-ink hover:underline">
              {ui.clearFilters}
            </button>
          )}
        </div>
      )}
    </section>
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
