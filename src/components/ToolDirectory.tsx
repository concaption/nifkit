// Tool browser: search, category chips, tag filters (AND, with live counts), sort, and active-filter pills.
// State lives in the URL (?q, cat, tags, sort) so any filtered view can be shared or bookmarked.
//
// Server component. The default view (category previews on home, the full list on category and tag pages) is
// static markup, so every tool link is in the HTML with no client props per tool. DirectoryFilter (client) draws
// the toolbar and, once someone filters, swaps in results built from /<locale>/search.json, fetched on first use.
import Link from "next/link";
import { ArrowRight } from "@/components/icons";
import { Cloud, CreditCard, Globe, Monitor, Star } from "@/components/icons";
import ToolIcon, { toolIconOf, toolIconKey } from "./ToolIcon";
import CardGrid from "./CardGrid";
import { CARD_CLOUD, CARD_DEVICE_BEST, CARD_DEVICE_ONLY, CARD_PAID, CARD_WEB, type CardRow } from "./card-row";
import { IconSprite, spriteKey } from "./icons/sprite";
import { pricingOf, runtimeOf } from "@/lib/tool-meta";
import { deviceOf } from "@/lib/device-meta";
import type { Category } from "@/lib/tools";
import CategoryBadge, { categoryBadgeKey } from "./CategoryBadge";
import DirectoryFilter, { type DirScope, type DirUi } from "./DirectoryFilter";
import { cardIconKeys, type CardUi } from "./StaticToolBits";
import type { DirGroup, DirItem } from "@/lib/directory";
import type { Messages } from "@/lib/messages";

const PREVIEW = 9;
const GRID = "stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";

/** A card's data for CardGrid. Brand logos (no sprite glyph) send their server-drawn tile instead of a key. */
function rowOf(i: DirItem, category: Category, locale: string, tagIds: string[] | 0): CardRow {
  const runtime = runtimeOf(i.slug);
  const device = deviceOf(i.slug)?.d;
  const flags = (runtime === "web" ? CARD_WEB : 0) | (runtime === "cloud" ? CARD_CLOUD : 0) | (device === "only" ? CARD_DEVICE_ONLY : device ? CARD_DEVICE_BEST : 0) | (pricingOf(i.slug) === "paid" ? CARD_PAID : 0);
  const key = toolIconKey(i.slug, category);
  const tile = key && !toolIconOf(i.slug, category).brand ? key : <ToolIcon key={i.slug} slug={i.slug} category={category} className="tool-card-icon" sprite />;
  return [i.slug, i.name, i.desc, category, tile, flags, tagIds, i.href === `/${locale}/${i.slug}/` ? 0 : i.href];
}

const DIR_UI_KEYS = ["quickFilters", "searchPlaceholder", "filters", "all", "tags", "sortBy", "sortRelevance", "sortPopular", "sortAZ", "sortZA", "moreTags", "fewerTags", "results", "removeFilter", "clearFilters", "noResults"] as const;

export default function ToolDirectory({
  groups,
  tagNames,
  ui,
  cardUi,
  locale,
  flat = false,
  hideTag,
  quickTags,
  scope = {},
  iconKeys = [],
}: {
  groups: DirGroup[];
  tagNames: Record<string, string>;
  ui: Messages["ui"];
  /** Strings for the static card stars and badges (cardUiOf(m)). */
  cardUi: CardUi;
  locale: string;
  /** Always show one flat grid (category and tag pages). */
  flat?: boolean;
  /** The page's own tag (tag pages): not offered as a filter. */
  hideTag?: string;
  /** One-click tag toggles shown above the search (category pages). */
  quickTags?: string[];
  /** Which tools the client-side results draw from (must match the `groups` the page built). */
  scope?: DirScope;
  /** More sprite keys for static icons elsewhere on the page (e.g. featuredIconKeys), so the page has one sprite. */
  iconKeys?: (string | null)[];
}) {
  const u = ui as unknown as Record<string, string>;
  const dirUi = Object.fromEntries(DIR_UI_KEYS.map((k) => [k, u[k]])) as DirUi;
  const lite = groups.map((g) => ({ key: g.key, name: g.name, href: g.href, n: g.items.length }));
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  // Default card tags (flat lists): the tool's first topic tags, not free / runs locally / the page's own tag.
  const cardTags = (ids: string[]) => ids.filter((t) => t !== hideTag && t !== "free" && t !== "local").slice(0, 3);

  // One sprite for every icon the static cards draw (each glyph once), outside the part that hides while filtering.
  const shown = flat ? groups.flatMap((g) => g.items.map((i) => [i.slug, g.key] as const)) : groups.flatMap((g) => g.items.slice(0, PREVIEW).map((i) => [i.slug, g.key] as const));
  const groupBadges = flat ? [] : groups.map((g) => categoryBadgeKey(g.key));
  const keys = { star: spriteKey(Star, "r")!, web: spriteKey(Globe, "r")!, cloud: spriteKey(Cloud, "r")!, device: spriteKey(Monitor, "r")!, paid: spriteKey(CreditCard, "r")! };
  const flatRows = flat ? groups.flatMap((g) => g.items.map((i) => rowOf(i, g.key, locale, cardTags(i.tagIds)))) : [];
  // Only the tag names the cards show travel to the client.
  const shownTags = Object.fromEntries([...new Set(flatRows.flatMap((r) => r[6] || []))].map((id) => [id, tagNames[id] ?? id]));
  const sprite = <IconSprite keys={[...iconKeys, ...groupBadges, ...shown.flatMap(([slug, cat]) => cardIconKeys(slug, cat))]} />;

  return (
    <>
    {sprite}
    <DirectoryFilter
      groups={lite}
      ui={dirUi}
      locale={locale}
      flat={flat}
      hideTag={hideTag}
      quickTags={quickTags?.map((t) => [t, tagNames[t] ?? t] as [string, string])}
      scope={scope}
    >
      {flat ? (
        <section className="pt-5" aria-live="polite">
          <div className="mb-3 flex min-h-8 flex-wrap items-center gap-1.5">
            <span className="me-1 text-sm text-text-tertiary">{ui.results.replace("{count}", String(total))}</span>
          </div>
          <CardGrid rows={flatRows} locale={locale} ui={cardUi} keys={keys} tagNames={shownTags} className={GRID} />
        </section>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="pt-8">
            <h2 className="mb-3 flex items-center gap-2.5 text-base font-semibold text-text-primary">
              <CategoryBadge category={g.key} size="sm" sprite />
              <Link href={g.href} prefetch={false} className="hover:text-brand-primary">
                {g.name}
              </Link>
              <span className="text-xs font-normal text-text-muted">{g.items.length}</span>
            </h2>
            <CardGrid rows={g.items.slice(0, PREVIEW).map((i) => rowOf(i, g.key, locale, 0))} locale={locale} ui={cardUi} keys={keys} tagNames={{}} className={GRID} />
            {g.items.length > PREVIEW && (
              <Link href={g.href} prefetch={false} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-primary-ink hover:underline">
                {ui.seeAll.replace("{count}", String(g.items.length))}
                <ArrowRight size={14} className="rtl:rotate-180" aria-hidden="true" />
              </Link>
            )}
          </section>
        ))
      )}
    </DirectoryFilter>
    </>
  );
}
