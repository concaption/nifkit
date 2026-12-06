import Link from "next/link";
import type { Category } from "@/lib/tools";
import CategoryArt from "./CategoryArt";
import { CATEGORY_STYLE } from "@/lib/categories";

/**
 * Category card: generated cover art on top, name, tool count and a one-line description.
 * `sprite`: draw the art's icons from the page's IconSprite (the page must include categoryArtKeys(category)).
 */
export default function CategoryCard({ href, category, name, desc, count, sprite }: { href: string; category: Category; name: string; desc: string; count: string; sprite?: boolean }) {
  return (
    <Link
      href={href}
      prefetch={false}
      style={{ "--accent": CATEGORY_STYLE[category].color } as React.CSSProperties}
      className="tool-card group ccard"
    >
      <CategoryArt category={category} badge="md" sprite={sprite} className="ccard-art" />
      <div className="relative p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[15px] font-semibold text-text-primary group-hover:text-brand-primary">{name}</span>
          <span className="shrink-0 text-xs tabular-nums text-text-tertiary">{count}</span>
        </div>
        <p className="mt-1 line-clamp-2 text-[13px] leading-[18px] text-text-secondary">{desc}</p>
      </div>
    </Link>
  );
}
