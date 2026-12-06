// Classes of the favourite star that change with its state. Shared by FavouriteButton (a client component) and the
// static stars on server-rendered cards, which FavDelegate flips in place (one listener for the whole page).
export const FAV_ON = ["text-star"];
export const FAV_OFF = ["text-text-muted", "hover:text-text-primary"];
/** Card variant only: an unstarred star shows on hover (always on touch screens). */
export const FAV_CARD_OFF = ["opacity-0", "group-hover/card:opacity-100", "[@media(hover:none)]:opacity-100"];
/** The static card star's unstarred look as one shorthand (globals.css @utility fav-card-off = FAV_OFF + FAV_CARD_OFF). */
export const FAV_STATIC_OFF = ["fav-card-off"];
export const FAV_ICON_ON = ["fill-current", "animate-check-pop"];
export const FAV_BASE =
  "fav-btn grid place-items-center rounded-lg transition-[color,background-color,opacity,transform] duration-150 focus-visible:opacity-100 focus-visible:shadow-focus focus-visible:outline-none active:scale-90";
