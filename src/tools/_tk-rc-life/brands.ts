// Simple Icons index for brand-logos: pinned version on jsDelivr, typed entries and a local ranked search.

export const SI_VERSION = "16.36.0";
export const SI_BASE = `https://cdn.jsdelivr.net/npm/simple-icons@${SI_VERSION}`;
export const siIconUrl = (slug: string) => `${SI_BASE}/icons/${slug}.svg`;

export type Brand = {
  title: string;
  slug: string;
  hex: string;
  source: string;
  guidelines?: string;
  license?: { type: string; url?: string };
  aliases?: { aka?: string[]; dup?: { title: string }[]; loc?: Record<string, string> };
};

/** Brands shown before anything is typed. */
export const POPULAR = ["github", "google", "apple", "x", "instagram", "youtube", "facebook", "tiktok", "whatsapp", "discord", "figma", "notion", "react", "nextdotjs", "vercel", "stripe", "anthropic", "spotify", "netflix", "paypal", "visa", "mastercard", "android", "googlechrome", "firefoxbrowser", "python", "typescript", "javascript", "docker", "kubernetes", "linux", "ubuntu", "wordpress", "shopify", "telegram", "reddit", "pinterest", "twitch", "medium", "dribbble", "behance", "gmail", "googledrive", "dropbox", "zoom", "tailwindcss", "nodedotjs", "npm", "git", "gitlab", "bitcoin", "ethereum", "airbnb"];

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
const squash = (s: string) => norm(s).replace(/[^a-z0-9+#]/g, "");

function aliasesOf(b: Brand): string[] {
  const a = b.aliases;
  if (!a) return [];
  return [...(a.aka ?? []), ...(a.dup ?? []).map((d) => d.title), ...Object.values(a.loc ?? {})];
}

/** Rank: exact title/slug 0, title starts 1, word starts 2, contains 3, alias 4, hex 5. Ties: popular first, then shorter title. */
export function searchBrands(list: Brand[], q: string): Brand[] {
  const raw = q.trim();
  if (!raw) return [];
  const qq = squash(raw);
  const qn = norm(raw);
  const hex = /^#?[0-9a-f]{6}$/i.test(raw) ? raw.replace("#", "").toUpperCase() : null;
  const scored: [number, Brand][] = [];
  for (const b of list) {
    const t = squash(b.title);
    const tn = norm(b.title);
    let s = -1;
    if (t === qq || b.slug === qq) s = 0;
    else if (qq && t.startsWith(qq)) s = 1;
    else if (tn.split(/[\s.\-/]+/).some((w) => w.startsWith(qn))) s = 2;
    else if (qq && (t.includes(qq) || b.slug.includes(qq))) s = 3;
    else if (aliasesOf(b).some((a) => (qq && squash(a).includes(qq)) || norm(a).includes(qn))) s = 4;
    else if (hex && b.hex.toUpperCase() === hex) s = 5;
    if (s >= 0) scored.push([s, b]);
  }
  const pop = (b: Brand) => {
    const i = POPULAR.indexOf(b.slug);
    return i < 0 ? 999 : i;
  };
  return scored.sort((a, b) => a[0] - b[0] || pop(a[1]) - pop(b[1]) || a[1].title.length - b[1].title.length || a[1].title.localeCompare(b[1].title)).map((x) => x[1]);
}
