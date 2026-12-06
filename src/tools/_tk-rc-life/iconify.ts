// Iconify API helpers for icon-search: set list filtered by licence, search URL, SVG assembly.
// Research: memory/discovery/tool-research/icon-search.md.

export const ICONIFY = "https://api.iconify.design";

export type IconSet = {
  name: string;
  total: number;
  author?: { name: string; url?: string };
  license: { title: string; spdx?: string; url?: string };
  category?: string;
  palette?: boolean;
  hidden?: boolean;
};
export type SetMap = Record<string, IconSet>;

/** Permissive licences that need no attribution (shown by default). */
export const PERMISSIVE = new Set(["MIT", "ISC", "Apache-2.0", "CC0-1.0", "BSD-2-Clause", "BSD-3-Clause", "0BSD", "Unlicense"]);
/** Permissive but attribution required (opt-in). */
export const ATTRIBUTION = new Set(["CC-BY-3.0", "CC-BY-4.0"]);
export const UNMAINTAINED = "Archive / Unmaintained";

export type LicenceClass = "free" | "attribution" | "blocked";
export const licenceClass = (s: IconSet): LicenceClass => {
  const id = s.license?.spdx ?? "";
  return PERMISSIVE.has(id) ? "free" : ATTRIBUTION.has(id) ? "attribution" : "blocked";
};

/** Prefixes allowed under the current switches, sorted by name. */
export function allowedSets(sets: SetMap, ccby: boolean, old: boolean): string[] {
  return Object.keys(sets)
    .filter((p) => {
      const s = sets[p];
      if (s.hidden) return false;
      if (!old && s.category === UNMAINTAINED) return false;
      const k = licenceClass(s);
      return k === "free" || (ccby && k === "attribution");
    })
    .sort((a, b) => sets[a].name.localeCompare(sets[b].name));
}

export type Style = "all" | "line" | "solid";

/** Search URL. Iconify searches English keywords; style filter uses its "style:" keyword. */
export function searchUrl(q: string, prefixes: string[], style: Style, limit = 999): string {
  const words = q.trim().replace(/\s+/g, " ");
  const query = style === "line" ? `${words} style:stroke` : style === "solid" ? `${words} style:fill` : words;
  const p = new URLSearchParams({ query, limit: String(limit), prefixes: prefixes.join(",") });
  return `${ICONIFY}/search?${p.toString().replace(/%2C/g, ",").replace(/%3A/g, ":")}`;
}

export const splitName = (full: string): [string, string] => {
  const i = full.indexOf(":");
  return i < 0 ? ["", full] : [full.slice(0, i), full.slice(i + 1)];
};
export const isIconName = (s: string) => /^[a-z0-9]+(-[a-z0-9]+)*:[a-z0-9]+(-[a-z0-9]+)*$/.test(s);

export const iconUrl = (full: string) => {
  const [p, n] = splitName(full);
  return `${ICONIFY}/${p}/${n}.svg`;
};

export type IconData = { body: string; width?: number; height?: number; left?: number; top?: number };
export type IconJson = { prefix: string; width?: number; height?: number; icons: Record<string, IconData>; aliases?: Record<string, { parent: string } & Partial<IconData>>; not_found?: string[] };

/** Resolve an icon (following one level of alias) from a /prefix.json?icons= response. */
export function resolveIcon(j: IconJson, name: string): Required<Pick<IconData, "body" | "width" | "height" | "left" | "top">> | null {
  let d: Partial<IconData> | undefined = j.icons?.[name];
  if (!d && j.aliases?.[name]) {
    const a = j.aliases[name];
    const base = j.icons?.[a.parent];
    if (base) d = { ...base, ...a, body: base.body };
  }
  if (!d?.body) return null;
  return { body: d.body, width: d.width ?? j.width ?? 16, height: d.height ?? j.height ?? 16, left: d.left ?? 0, top: d.top ?? 0 };
}

export type BuildOpts = { colour: string | null; size: number; stroke: number | null };

/** Assemble an SVG string. colour null keeps currentColor (or the palette); stroke replaces stroke-width values. */
export function buildSvg(d: { body: string; width: number; height: number; left: number; top: number }, o: BuildOpts): string {
  let body = d.body;
  if (o.stroke != null) body = body.replace(/stroke-width="[\d.]+"/g, `stroke-width="${o.stroke}"`);
  if (o.colour) body = body.replace(/currentColor/g, o.colour);
  const w = d.width >= d.height ? o.size : Math.round((o.size * d.width) / d.height);
  const h = d.height >= d.width ? o.size : Math.round((o.size * d.height) / d.width);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${d.left} ${d.top} ${d.width} ${d.height}">${body}</svg>`;
}

/** First stroke-width found in the body, or null when the icon is not a line icon. */
export function strokeOf(body: string): number | null {
  const m = body.match(/stroke-width="([\d.]+)"/);
  return m ? Number(m[1]) : null;
}

/** CSS that paints the icon in the element's text colour via a mask. */
export function cssMask(uri: string, cls = "icon"): string {
  return `.${cls} {\n  display: inline-block;\n  width: 1em;\n  height: 1em;\n  background-color: currentColor;\n  -webkit-mask: url("${uri}") no-repeat center / 100% 100%;\n  mask: url("${uri}") no-repeat center / 100% 100%;\n}\n`;
}

/** Attribution line for CC BY sets. */
export const attribution = (iconName: string, s: IconSet) => `"${iconName}" from ${s.name} by ${s.author?.name ?? "its authors"}, ${s.license.title}${s.license.url ? ` (${s.license.url})` : ""}`;

/** Sibling names that share a base (house, house-outline, house-filled...). */
export function variantsOf(all: string[], full: string): string[] {
  const [p, n] = splitName(full);
  const base = n.replace(/-(outline|outlined|filled|fill|solid|rounded|sharp|line|light|bold|duotone|thin|twotone|regular)(?=-|$)/g, "");
  return all.filter((x) => x !== full && splitName(x)[0] === p && splitName(x)[1].startsWith(base)).slice(0, 12);
}
