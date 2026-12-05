import Link from "next/link";
import type { Category } from "@/lib/tools";
import CategoryArt from "./CategoryArt";
import { CATEGORY_STYLE } from "@/lib/categories";

/** Category card: generated cover art on top, name, tool count and a one-line description. */
export default function CategoryCard({ href, category, name, desc, count }: { href: string; category: Category; name: string; desc: string; count: string }) {
  return (
    <Link
      href={href}
      prefetch={false}
      style={{ "--accent": CATEGORY_STYLE[category].color } as React.CSSProperties}
      className="tool-card group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 focus-visible:shadow-focus focus-visible:outline-none motion-reduce:hover:translate-y-0"
    >
      <CategoryArt category={category} badge="md" className="aspect-[16/9] border-b border-border transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:group-hover:scale-100" />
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
