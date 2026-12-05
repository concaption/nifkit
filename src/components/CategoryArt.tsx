import * as Icons from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import { CATEGORY_STYLE } from "@/lib/categories";
import { TOOL_ICONS } from "@/lib/tool-icons";
import { toolsIn, type Category } from "@/lib/tools";
import { cn } from "@/lib/utils";
import CategoryBadge from "./CategoryBadge";

// Satellite tiles around the badge: [x%, y%, rotation, scale, opacity]. Hand placed for balance at 16:10 and 4:3.
const SPOTS: [number, number, number, number, number][] = [
  [14, 24, -8, 1, 1],
  [84, 20, 7, 0.9, 0.95],
  [10, 74, 6, 0.85, 0.85],
  [88, 72, -6, 1, 1],
  [33, 88, -4, 0.75, 0.7],
  [66, 10, 5, 0.75, 0.7],
];

const lookup = (name: string) => (Icons as unknown as Record<string, IconComponent>)[name];

/**
 * Generated cover art for a category: its two-hue gradient, a dot grid, the category badge in the middle,
 * and the icons of its most popular tools floating around it. Pure markup, so it themes and scales for free.
 */
export default function CategoryArt({ category, className, badge = "lg", satellites = true }: { category: Category; className?: string; badge?: "md" | "lg" | "xl"; satellites?: boolean }) {
  const { color, color2, icon } = CATEGORY_STYLE[category];
  // Distinct tool icons from the top of the registry, skipping the category's own icon.
  const seen = new Set<string>([icon]);
  const picks: IconComponent[] = [];
  for (const t of toolsIn(category)) {
    const name = TOOL_ICONS[t.slug];
    if (!name || seen.has(name) || !lookup(name)) continue;
    seen.add(name);
    picks.push(lookup(name));
    if (picks.length === SPOTS.length) break;
  }
  return (
    <div
      aria-hidden="true"
      className={cn("relative isolate overflow-hidden", className)}
      style={{
        backgroundColor: `color-mix(in oklab, ${color} 10%, rgb(var(--fx-surface-card)))`,
        backgroundImage: [
          `radial-gradient(60% 70% at 50% 50%, color-mix(in oklab, ${color2} 28%, transparent), transparent 70%)`,
          `linear-gradient(135deg, color-mix(in oklab, ${color} 18%, transparent), color-mix(in oklab, ${color2} 14%, transparent))`,
        ].join(","),
      }}
    >
      <div
        className="absolute inset-0 -z-10 opacity-60"
        style={{
          backgroundImage: `radial-gradient(color-mix(in oklab, ${color} 35%, transparent) 1px, transparent 1.2px)`,
          backgroundSize: "14px 14px",
          maskImage: "radial-gradient(70% 70% at 50% 50%, black, transparent)",
          WebkitMaskImage: "radial-gradient(70% 70% at 50% 50%, black, transparent)",
        }}
      />
      {satellites &&
        picks.map((Icon, i) => {
          const [x, y, r, sc, op] = SPOTS[i];
          return (
            <span
              key={i}
              className="cat-sat absolute grid h-[22%] max-h-12 min-h-7 aspect-square place-items-center rounded-[28%] border bg-surface-card/90 shadow-sm backdrop-blur-sm"
              style={{
                left: `${x}%`,
                ["--dx" as string]: `${(x - 50) / 9}px`,
                ["--dy" as string]: `${(y - 50) / 9}px`,
                top: `${y}%`,
                transform: `translate(-50%, -50%) rotate(${r}deg) scale(${sc})`,
                opacity: op,
                color,
                borderColor: `color-mix(in oklab, ${color} 25%, var(--color-border))`,
              }}
            >
              <Icon size={18} />
            </span>
          );
        })}
      <div className="absolute inset-0 grid place-items-center">
        <CategoryBadge category={category} size={badge} className="cat-badge" />
      </div>
    </div>
  );
}
