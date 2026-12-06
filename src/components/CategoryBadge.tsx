import { CATEGORY_STYLE } from "@/lib/categories";
import { categoryIcon } from "@/lib/category-icons";
import type { Category } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { SpriteIcon, spriteKey } from "@/components/icons/sprite";

const SIZES = { sm: ["h-8 w-8 rounded-lg", 16], md: ["h-11 w-11 rounded-xl", 21], lg: ["h-16 w-16 rounded-2xl", 30], xl: ["h-24 w-24 rounded-3xl", 44] } as const;

/** Sprite key of the badge icon at a sprite-drawn size (sm, md), for the page's IconSprite. */
export const categoryBadgeKey = (category: Category) => spriteKey(categoryIcon(category), "d");

/** A category's mark: solid two-hue gradient tile with a white icon. Tools use the pale ToolIcon tile instead, so the two never read alike. */
export default function CategoryBadge({ category, size = "md", className, sprite }: { category: Category; size?: keyof typeof SIZES; className?: string; sprite?: boolean }) {
  const { color, color2 } = CATEGORY_STYLE[category];
  const Icon = categoryIcon(category);
  const [box, px] = SIZES[size];
  return (
    <span
      aria-hidden="true"
      className={cn("relative grid shrink-0 place-items-center overflow-hidden text-white", box, className)}
      style={{
        backgroundImage: `linear-gradient(135deg, ${color} 0%, ${color2} 100%)`,
        boxShadow: `0 1px 0 0 rgb(255 255 255 / 0.25) inset, 0 6px 16px -6px color-mix(in oklab, ${color} 60%, transparent)`,
      }}
    >
      <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
      {sprite && (size === "sm" || size === "md") ? (
        <SpriteIcon icon={Icon} size={px} className="relative drop-shadow-[0_1px_1px_rgb(0_0_0/0.15)]" />
      ) : (
        <Icon size={px} strokeWidth={size === "lg" || size === "xl" ? 1.6 : undefined} className="relative drop-shadow-[0_1px_1px_rgb(0_0_0/0.15)]" />
      )}
    </span>
  );
}
