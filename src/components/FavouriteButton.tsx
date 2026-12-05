"use client";
import { Star } from "@/components/icons";
import { useFavourites } from "@/lib/favourites";
import { useUi } from "./UiProvider";
import { cn } from "@/lib/utils";

/** Star toggle. "card": small, sits over a card's corner and shows on hover (always when starred). "page": labelled button. */
export default function FavouriteButton({ slug, name, variant = "card", className }: { slug: string; name: string; variant?: "card" | "page"; className?: string }) {
  const { isFav, toggle } = useFavourites();
  const ui = useUi();
  const on = isFav(slug);
  const label = (on ? ui.removeFavourite : ui.addFavourite).replace("{name}", name);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(slug);
      }}
      className={cn(
        "fav-btn grid place-items-center rounded-lg transition-[color,background-color,opacity,transform] duration-150 focus-visible:opacity-100 focus-visible:shadow-focus focus-visible:outline-none active:scale-90",
        variant === "card" ? "h-8 w-8" : "h-10 w-10 border border-border bg-surface-card shadow-xs hover:border-border-hover",
        on ? "text-amber-500" : "text-text-muted hover:text-text-primary",
        variant === "card" && !on && "opacity-0 group-hover/card:opacity-100 [@media(hover:none)]:opacity-100",
        className,
      )}
    >
      <Star size={variant === "card" ? 16 : 18} aria-hidden="true" className={cn(on && "fill-current", "transition-transform", on && "animate-check-pop")} />
    </button>
  );
}
