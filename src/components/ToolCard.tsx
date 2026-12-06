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
 * Long server-rendered lists (ToolDirectory) draw the same card with CardGrid instead: static star and badges,
 * icons from the page's sprite, and only each card's data in the RSC payload.
 */

export default function ToolCard({ href, name, desc, slug, category, tags }: { href: string; name: string; desc: string; slug: string; category: Category; tags?: { id: string; name: string; on?: boolean }[] }) {
  const runtime = runtimeOf(slug);
  const paid = pricingOf(slug) === "paid";
  return (
    <div className="group/card relative min-w-0" style={{ "--accent": CATEGORY_STYLE[category].color } as React.CSSProperties}>
      <Link
        href={href}
        prefetch={false}
        className="tool-card group tcard"
      >
        <ToolIcon slug={slug} category={category} className="tool-card-icon" />
        <span className="min-w-0 flex-1 pe-6">
          <span className="tcard-name">{name}</span>
          <span className="tcard-desc">{desc}</span>
          <ToolAttrBadges runtime={runtime} paid={paid} device={deviceOf(slug)?.d} />
          {tags && tags.length > 0 && (
            <span className="tcard-tags">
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
