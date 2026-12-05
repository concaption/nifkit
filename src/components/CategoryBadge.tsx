import * as Icons from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import { CATEGORY_STYLE } from "@/lib/categories";
import type { Category } from "@/lib/tools";
import { cn } from "@/lib/utils";

const SIZES = { sm: ["h-8 w-8 rounded-[9px]", 16], md: ["h-11 w-11 rounded-xl", 21], lg: ["h-16 w-16 rounded-2xl", 30], xl: ["h-24 w-24 rounded-[28px]", 44] } as const;

/** A category's mark: solid two-hue gradient tile with a white icon. Tools use the pale ToolIcon tile instead, so the two never read alike. */
export default function CategoryBadge({ category, size = "md", className }: { category: Category; size?: keyof typeof SIZES; className?: string }) {
  const { icon, color, color2 } = CATEGORY_STYLE[category];
  const Icon = (Icons as unknown as Record<string, IconComponent>)[icon];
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
      <Icon size={px} strokeWidth={size === "lg" || size === "xl" ? 1.6 : undefined} className="relative drop-shadow-[0_1px_1px_rgb(0_0_0/0.15)]" />
    </span>
  );
}
