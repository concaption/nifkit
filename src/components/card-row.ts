// Shared by ToolDirectory (server, builds the rows) and CardGrid (client, draws them). A plain module: constants
// exported from a "use client" file reach server components as client references, not values.
import type { ReactNode } from "react";
import type { Category } from "@/lib/tools";

/** Attribute badge bits in a row's `flags`. */
export const CARD_WEB = 1, CARD_CLOUD = 2, CARD_DEVICE_ONLY = 4, CARD_DEVICE_BEST = 8, CARD_PAID = 16;

/**
 * One card: [slug, name, desc, category, tile, flags, tagIds, href].
 * `tile` is the sprite key of the tool's tile icon, or the whole server-drawn tile (brand logos, which have no
 * sprite glyph). `href` is 0 when it is the default `/<locale>/<slug>/`.
 */
export type CardRow = [string, string, string, Category, string | ReactNode, number, string[] | 0, string | 0];

/** Sprite keys for the star and the badge icons. */
export type CardIconKeys = { star: string; web: string; cloud: string; device: string; paid: string };
