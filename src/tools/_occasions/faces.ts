// Fonts for cards and invitations, fetched only when a text needs them.
import { FONT, faceFor, type FaceName, type FontId } from "./card";

export const FONT_NAMES: Record<FontId, string> = { pacifico: "Pacifico", caveat: "Caveat", "playfair-display": "Playfair Display", montserrat: "Montserrat", comfortaa: "Comfortaa", righteous: "Righteous", "bebas-neue": "Bebas Neue" };

const LATIN = "/data/fonts/logo/";
const MORE = "/data/fonts/card/";
const RANGE = {
  "latin-ext": "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C0",
  vietnamese: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB",
};
const added = new Set<FaceName>();
/** Tell the browser where a card font's files are. Each file is fetched only once its letters are used. */
function addFace(f: FaceName) {
  if (added.has(f)) return;
  added.add(f);
  const w = f === "patrick-hand" ? 400 : FONT[f][0];
  const one = (url: string, unicodeRange?: string) => document.fonts.add(new FontFace(`nk-card-${f}`, `url(${url}) format("woff")`, { weight: "400 900", ...(unicodeRange && { unicodeRange }) }));
  one(f === "patrick-hand" ? `${MORE}patrick-hand-latin-400.woff` : `${LATIN}${f}-${w}.woff`, "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215");
  one(`${MORE}${f}-latin-ext-${w}.woff`, RANGE["latin-ext"]);
  if (f !== "caveat" && f !== "righteous" && f !== "bebas-neue") one(`${MORE}${f}-vietnamese-${w}.woff`, RANGE.vietnamese);
}
/** Load what a text needs in a font. Resolves to true if something was still missing; a failed load leaves the fallback. */
export async function loadFace(f: FontId, s: string): Promise<boolean> {
  const face = faceFor(f, s);
  if (!face || !s.trim()) return false;
  addFace(face);
  const css = `400 40px "nk-card-${face}"`;
  if (document.fonts.check(css, s)) return false;
  await document.fonts.load(css, s).catch(() => {});
  return true;
}
