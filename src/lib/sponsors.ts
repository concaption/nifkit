// Sponsors and sponsor placements. Two paid slots today (FoxReach, Buildberg); every other slot shows an
// "open for bids" card that opens an email (lib/mail.ts). To add a sponsor: add a row here, a logo in public/sponsors/,
// and its tagline key (`sponsor_<id>`) in all 8 locales.
import type { Category } from "@/lib/tools";
import { mailLink } from "./mail";

export type Sponsor = { id: "foxreach" | "buildberg"; name: string; url: string; logo: string; categories: Category[] };

export const SPONSORS: Sponsor[] = [
  { id: "foxreach", name: "FoxReach", url: "https://foxreach.io/", logo: "/sponsors/foxreach.svg", categories: ["social", "business", "text", "media"] },
  { id: "buildberg", name: "Buildberg", url: "https://buildberg.co/", logo: "/sponsors/buildberg.svg", categories: ["developer", "data", "files", "utilities", "pdf", "security"] },
];

export type Placement = "home" | "category" | "tool" | "sponsor-page";

/** Sponsor link with UTM tags so sponsors can see what Nifkit sends them. */
export function sponsorHref(s: Sponsor, placement: Placement, detail?: string) {
  const u = new URL(s.url);
  u.searchParams.set("utm_source", "nifkit");
  u.searchParams.set("utm_medium", "sponsor");
  u.searchParams.set("utm_campaign", placement);
  if (detail) u.searchParams.set("utm_content", detail);
  return u.toString();
}

/** Email link props for an open slot, with the placement in the subject so bids say which spot they want. */
export function bidLink(locale: string, placement: Placement, detail?: string) {
  return mailLink(locale, `Nifkit sponsorship: ${placement}${detail ? ` (${detail})` : ""}`);
}

function hash(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * The sponsor for a tool page: the one whose categories match, otherwise alternating by slug.
 * About one tool in five shows the open slot instead, so the offer to bid is visible across the site.
 */
export function sponsorForTool(slug: string, category: Category): Sponsor | null {
  const h = hash(slug);
  if (h % 5 === 0) return null;
  return SPONSORS.find((s) => s.categories.includes(category)) ?? SPONSORS[h % SPONSORS.length];
}

export function sponsorForCategory(category: Category): Sponsor {
  return SPONSORS.find((s) => s.categories.includes(category)) ?? SPONSORS[0];
}
