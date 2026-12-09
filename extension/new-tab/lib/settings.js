// Settings live in chrome.storage.sync (follow the user across browsers); favourites/recents in storage.local.
export const DEFAULTS = {
  locale: "auto",          // site language for opened tools: "auto" = browser language if Nifkit has it
  openIn: "tab",           // "tab" (new tab next to this one) | "current" (replace the current tab) | "window"
  theme: "auto",           // popup / panel / buttons: "auto" | "light" | "dark"
  floating: true,          // floating Nifkit button on web pages (needs site access)
  floatingSide: "right",   // "right" | "left"
  floatingY: 70,           // vertical position, % of the viewport
  floatingCompact: false,  // half-hidden at the screen edge until hovered
  suggest: true,           // show "for this page" suggestions (pill next to the button + toolbar badge)
  suggestPill: true,       // briefly show the suggestion pill when a page matches (PDF, YouTube, ...)
  imageButtons: true,      // Nifkit button on large images, on hover
  videoButtons: true,      // Nifkit button on YouTube players, on hover
  contextMenus: true,      // right-click menus for selected text, images, links and pages
  badge: true,             // number of suggestions on the toolbar icon
  blockedSites: [],        // hostnames where nothing is shown in the page
  contexts: { youtube: true, pdf: true, image: true, json: true, code: true, social: true, page: true },
};

export const LOCALES = ["en", "ar", "bho", "de", "es", "fr", "hi", "ja", "kn", "ko", "mai", "pl", "pt", "skr", "ta", "te", "ur", "vi", "zh"];

export async function getSettings() {
  const got = await chrome.storage.sync.get(DEFAULTS);
  return { ...DEFAULTS, ...got, contexts: { ...DEFAULTS.contexts, ...(got.contexts || {}) } };
}

export const setSettings = (patch) => chrome.storage.sync.set(patch);

export function siteLocale(s) {
  if (s.locale && s.locale !== "auto" && LOCALES.includes(s.locale)) return s.locale;
  const lang = (chrome.i18n?.getUILanguage?.() || navigator.language || "en").toLowerCase().split("-")[0];
  return LOCALES.includes(lang) ? lang : "en";
}

export const toolUrl = (s, slug, extra = "") => `https://nifkit.com/${siteLocale(s)}/${slug ? slug + "/" : ""}${extra}`;

// ---- favourites and recents (local only) ----
export async function getLists() {
  const { favs = [], recents = [] } = await chrome.storage.local.get({ favs: [], recents: [] });
  return { favs, recents };
}
export async function toggleFav(slug) {
  const { favs } = await getLists();
  const next = favs.includes(slug) ? favs.filter((s) => s !== slug) : [slug, ...favs].slice(0, 60);
  await chrome.storage.local.set({ favs: next });
  return next;
}
export async function pushRecent(slug) {
  const { recents } = await getLists();
  await chrome.storage.local.set({ recents: [slug, ...recents.filter((s) => s !== slug)].slice(0, 12) });
}
