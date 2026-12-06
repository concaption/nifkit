import * as Icons from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import { CATEGORY_STYLE } from "@/lib/categories";
import { TOOL_ICONS } from "@/lib/tool-icons";
import { toolsIn, type Category } from "@/lib/tools";
import { cn } from "@/lib/utils";
import CategoryBadge, { categoryBadgeKey } from "./CategoryBadge";
import { SpriteIcon, spriteKey } from "./icons/sprite";

// Satellite tiles around the badge. Their spots (position, tilt, scale, opacity, hover drift) are in globals.css
// (.cat-sat:nth-of-type), hand placed for balance at 16:10 and 4:3.
const SPOTS = 6;

const lookup = (name: string) => (Icons as unknown as Record<string, IconComponent>)[name];

/** Distinct tool icons from the top of the registry, skipping the category's own icon. */
function satellitesOf(category: Category): IconComponent[] {
  const seen = new Set<string>([CATEGORY_STYLE[category].icon]);
  const picks: IconComponent[] = [];
  for (const t of toolsIn(category)) {
    const name = TOOL_ICONS[t.slug];
    if (!name || seen.has(name) || !lookup(name)) continue;
    seen.add(name);
    picks.push(lookup(name));
    if (picks.length === SPOTS) break;
  }
  return picks;
}

/** Sprite keys a `sprite` CategoryArt draws from, for the page's IconSprite (the badge only at sm/md sizes). */
export const categoryArtKeys = (category: Category, badge: "md" | "lg" | "xl" = "md") => [
  badge === "md" ? categoryBadgeKey(category) : null,
  ...satellitesOf(category).map((I) => spriteKey(I, "d")),
];

/**
 * Generated cover art for a category: its two-hue gradient, a dot grid, the category badge in the middle,
 * and the icons of its most popular tools floating around it. Pure markup, so it themes and scales for free.
 */
export default function CategoryArt({ category, className, badge = "lg", satellites = true, sprite }: { category: Category; className?: string; badge?: "md" | "lg" | "xl"; satellites?: boolean; sprite?: boolean }) {
  const { color, color2 } = CATEGORY_STYLE[category];
  const picks = satellites ? satellitesOf(category) : [];
  return (
    <div aria-hidden="true" className={cn("cat-art relative isolate overflow-hidden", className)} style={{ "--cc": color, "--cc2": color2 } as React.CSSProperties}>
      <div className="cat-dots absolute inset-0 -z-10 opacity-60" />
      {picks.map((Icon, i) => (
        <span key={i} className="cat-sat cat-sat-box">
          {sprite ? <SpriteIcon icon={Icon} size={18} /> : <Icon size={18} />}
        </span>
      ))}
      <div className="absolute inset-0 grid place-items-center">
        <CategoryBadge category={category} size={badge} className="cat-badge" sprite={sprite} />
      </div>
    </div>
  );
}
