import Link from "next/link";
import type { Category } from "@/lib/tools";
import { CATEGORY_STYLE } from "@/lib/categories";
import { pricingOf, runtimeOf } from "@/lib/tool-meta";
import { deviceOf } from "@/lib/device-meta";
import ToolAttrBadges from "./ToolAttrBadges";
import ToolIcon from "./ToolIcon";
import FavouriteButton from "./FavouriteButton";

/**
 * Tool card: thumbnail, name, two-line description, favourite star in the corner.
 * Free + local is the default and is not badged on cards; web, cloud or paid tools get a small badge.
 * `tags` (optional): a quiet "#tag" line, used in filtered directory results to show why a tool is listed.
 */
export default function ToolCard({ href, name, desc, slug, category, tags }: { href: string; name: string; desc: string; slug: string; category: Category; tags?: { id: string; name: string; on?: boolean }[] }) {
  const runtime = runtimeOf(slug);
  const paid = pricingOf(slug) === "paid";
  return (
    <div className="group/card relative min-w-0" style={{ "--accent": CATEGORY_STYLE[category].color } as React.CSSProperties}>
      <Link
        href={href}
        prefetch={false}
        className="tool-card group relative flex h-full items-start gap-3.5 rounded-2xl border border-border bg-surface-card p-4 shadow-xs transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-px focus-visible:shadow-focus focus-visible:outline-none active:translate-y-0 active:scale-[0.99] motion-reduce:hover:translate-y-0"
      >
        <ToolIcon slug={slug} category={category} className="tool-card-icon" />
        <span className="min-w-0 flex-1 pe-6">
          <span className="block truncate text-sm font-semibold text-text-primary group-hover:text-brand-primary">{name}</span>
          <span className="mt-0.5 line-clamp-2 text-[13px] leading-[18px] text-text-secondary">{desc}</span>
          <ToolAttrBadges runtime={runtime} paid={paid} device={deviceOf(slug)?.d} />
          {tags && tags.length > 0 && (
            <span className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[11.5px] leading-4 text-text-tertiary">
              {tags.map((t) => (
                <span key={t.id} className={t.on ? "font-medium text-brand-primary-ink" : undefined}>
                  #{t.name}
                </span>
              ))}
            </span>
          )}
        </span>
      </Link>
      <FavouriteButton slug={slug} name={name} className="absolute end-2 top-2" />
    </div>
  );
}
