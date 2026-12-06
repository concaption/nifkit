import Link from "next/link";
import type { Category } from "@/lib/tools";
import { ArrowUpRight } from "@/components/icons";
import ToolIcon, { toolIconKey } from "./ToolIcon";
import { SpriteIcon, spriteKey } from "./icons/sprite";
import { CATEGORY_STYLE } from "@/lib/categories";

/** Sprite keys a featured card draws when rendered with `sprite` (add them to the page's <IconSprite>). */
export function featuredIconKeys(slug: string, category: Category) {
  return [toolIconKey(slug, category), spriteKey(ArrowUpRight, "d")];
}

/** Larger card for a category's most popular tools. `sprite`: icons from the page's <IconSprite>. */
export default function FeaturedToolCard({ href, name, desc, slug, category, rank, sprite }: { href: string; name: string; desc: string; slug: string; category: Category; rank?: number; sprite?: boolean }) {
  return (
    <Link
      href={href}
      prefetch={false}
      style={{ "--accent": CATEGORY_STYLE[category].color } as React.CSSProperties}
      className="tool-card group tcard-lg"
    >
      <div className="flex items-center justify-between">
        <ToolIcon slug={slug} category={category} size="lg" className="tool-card-icon" sprite={sprite} />
        {rank != null && (
          <span className="text-xs font-semibold tabular-nums text-text-muted" aria-hidden="true">
            #{rank}
          </span>
        )}
      </div>
      <span className="text-base font-semibold text-text-primary group-hover:text-brand-primary">{name}</span>
      <span className="line-clamp-3 text-[13px] leading-[19px] text-text-secondary">{desc}</span>
      {sprite ? (
        <SpriteIcon icon={ArrowUpRight} size={16} className="tcard-arrow absolute bottom-4 end-4" />
      ) : (
        <ArrowUpRight size={16} aria-hidden="true" className="tcard-arrow absolute bottom-4 end-4" />
      )}
    </Link>
  );
}
