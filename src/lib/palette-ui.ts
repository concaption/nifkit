// The site strings the command palette (and its voice search) reads. The header passes only these to the client,
// not the whole `ui` table (about 70 KB), because the header is on every page.
import type { Messages } from "@/lib/messages";

const KEYS = [
  "all", "bmTitle", "cmdCategories", "cmdClose", "cmdNavigate", "cmdOpen", "cmdPages", "cmdPlaceholder", "cmdPopular", "cmdRecent", "cmdSearch", "cmdTools",
  "favourites", "noResults", "setTheme", "tags", "themeDark", "themeLight", "themeSystem", "toolsCount",
  "cmdFilter", "cmdFilterHint", "cmdRecentSearches", "cmdRefine", "cmdRemoveTag", "cmdSearchEverywhere", "cmdSearchIn", "cmdSearchTagged", "cmdShowAll",
  // Pages the palette can open (CommandPalette PAGES).
  "nfHome", "settings", "startLink", "privacy", "contact", "becomeSponsor", "sitemap",
  // VoiceSearch.
  "voiceCancel", "voiceCloudNote", "voiceCloudOk", "voiceDenied", "voiceDownloading", "voiceFailed", "voiceListening", "voiceNothing", "voiceSearch", "voiceStop",
] as const;

export type PaletteUi = Pick<Messages["ui"], (typeof KEYS)[number] & keyof Messages["ui"]> & { picker?: { clear?: string } };

export function paletteUi(ui: Messages["ui"]): PaletteUi {
  const u = ui as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of KEYS) if (u[k] !== undefined) out[k] = u[k];
  const clear = (ui as unknown as { picker?: { clear?: string } }).picker?.clear;
  if (clear) out.picker = { clear };
  return out as PaletteUi;
}
