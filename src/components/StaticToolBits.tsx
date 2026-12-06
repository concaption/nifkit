// Shared pieces of the static tool cards (CardGrid, drawn by ToolDirectory): the strings they need and the sprite
// keys of their star and badge icons. Plain module (no "use client"), so the server component can call it.
import { Cloud, CreditCard, Globe, Monitor, Star } from "@/components/icons";
import type { Category } from "@/lib/tools";
import type { DeviceClass } from "@/lib/device-meta";
import { deviceOf } from "@/lib/device-meta";
import type { Messages } from "@/lib/messages";
import { pricingOf, runtimeOf, type Runtime } from "@/lib/tool-meta";
import { spriteKey } from "@/components/icons/sprite";
import { toolIconKey } from "./ToolIcon";

/** The strings a static card needs (the same ones UiProvider gives the client card). */
export type CardUi = { addFavourite: string; web: string; cloud: string; paid: string; deviceOnly: string; deviceBest: string };
export const cardUiOf = (m: Messages): CardUi => ({ addFavourite: m.ui.addFavourite, web: m.tags.web, cloud: m.tags.cloud, paid: m.tags.paid, deviceOnly: m.ui.deviceOnly, deviceBest: m.ui.deviceBest });

/**
 * Sprite keys for a static card's star and badges. Mode "r": like the full icons they replace (marked for
 * IconStyleSync), they follow the theme's icon style.
 */
export function staticCardIconKeys(runtime: Runtime, paid: boolean, device?: DeviceClass | null) {
  return [
    spriteKey(Star, "r"),
    runtime === "web" ? spriteKey(Globe, "r") : null,
    runtime === "cloud" ? spriteKey(Cloud, "r") : null,
    device ? spriteKey(Monitor, "r") : null,
    paid ? spriteKey(CreditCard, "r") : null,
  ];
}

/** Every sprite key one static card draws: its tile, star and badges. */
export function cardIconKeys(slug: string, category: Category) {
  return [toolIconKey(slug, category), ...staticCardIconKeys(runtimeOf(slug), pricingOf(slug) === "paid", deviceOf(slug)?.d)];
}
