"use client";
import { Star } from "@/components/icons";
import { useFavourites } from "@/lib/favourites";
import { useUi } from "./UiProvider";
import { cn } from "@/lib/utils";
import { FAV_BASE, FAV_CARD_OFF, FAV_ICON_ON, FAV_OFF, FAV_ON } from "./fav-star";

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
        FAV_BASE,
        variant === "card" ? "h-8 w-8" : "h-10 w-10 border border-border bg-surface-card shadow-xs hover:border-border-hover",
        on ? FAV_ON : FAV_OFF,
        variant === "card" && !on && FAV_CARD_OFF,
        className,
      )}
    >
      <Star size={variant === "card" ? 16 : 18} aria-hidden="true" className={cn(on && FAV_ICON_ON[0], "transition-transform", on && FAV_ICON_ON[1])} />
    </button>
  );
}
