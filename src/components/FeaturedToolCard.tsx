import Link from "next/link";
import type { Category } from "@/lib/tools";
import { ArrowUpRight } from "@/components/icons";
import ToolIcon from "./ToolIcon";
import { CATEGORY_STYLE } from "@/lib/categories";

/** Larger card for a category's most popular tools. */
export default function FeaturedToolCard({ href, name, desc, slug, category, rank }: { href: string; name: string; desc: string; slug: string; category: Category; rank?: number }) {
  return (
    <Link
      href={href}
      prefetch={false}
      style={{ "--accent": CATEGORY_STYLE[category].color } as React.CSSProperties}
      className="tool-card group relative flex h-full flex-col gap-3 rounded-2xl border border-border bg-surface-card p-5 shadow-xs transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 focus-visible:shadow-focus focus-visible:outline-none active:translate-y-0 motion-reduce:hover:translate-y-0"
    >
      <div className="flex items-center justify-between">
        <ToolIcon slug={slug} category={category} size="lg" className="tool-card-icon" />
        {rank != null && (
          <span className="text-xs font-semibold tabular-nums text-text-muted" aria-hidden="true">
            #{rank}
          </span>
        )}
      </div>
      <span className="text-base font-semibold text-text-primary group-hover:text-brand-primary">{name}</span>
      <span className="line-clamp-3 text-[13px] leading-[19px] text-text-secondary">{desc}</span>
      <ArrowUpRight size={16} aria-hidden="true" className="absolute bottom-4 end-4 text-text-muted opacity-0 transition-opacity duration-150 group-hover:opacity-100 rtl:-scale-x-100" />
    </Link>
  );
}
