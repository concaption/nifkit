// Barcode encoding and rendering (SVG + PNG), no dependencies: EAN-13, UPC-A, EAN-8 (copied from the
// utilities-2 pack), plus Code 128 (auto A/B/C) and Code 39.

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = L.map((p) => [...p].map((b) => (b === "1" ? "0" : "1")).reverse().join(""));
const R = L.map((p) => [...p].map((b) => (b === "1" ? "0" : "1")).join(""));
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** GS1 mod-10 check digit for the digits given (without the check digit). */
export function checkDigit(body: string): number {
  let sum = 0;
  const n = body.length;
  for (let i = 0; i < n; i++) sum += Number(body[n - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10;
}

export type Encoded = { bits: string; digits: string; kind: "ean13" | "upca" | "ean8" | "code128" | "code39" };

/** Encode a complete 13-digit EAN as module bits (1 = bar). */
export function ean13Bits(code: string): string {
  const first = Number(code[0]);
  let bits = "101";
  for (let i = 1; i <= 6; i++) bits += (PARITY[first][i - 1] === "L" ? L : G)[Number(code[i])];
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += R[Number(code[i])];
  return bits + "101";
}

export function ean8Bits(code: string): string {
  let bits = "101";
  for (let i = 0; i < 4; i++) bits += L[Number(code[i])];
  bits += "01010";
  for (let i = 4; i < 8; i++) bits += R[Number(code[i])];
  return bits + "101";
}

export type Validation = { ok: true; full: string } | { ok: false; reason: "digits" | "length" | "check"; expected?: number };

/** Validate or complete a code of `len` digits (accepts len-1 digits and appends the check digit). */
export function complete(input: string, len: number): Validation {
  const d = input.replace(/[\s-]/g, "");
  if (!/^\d*$/.test(d)) return { ok: false, reason: "digits" };
  if (d.length === len - 1) return { ok: true, full: d + checkDigit(d) };
  if (d.length !== len) return { ok: false, reason: "length" };
  const exp = checkDigit(d.slice(0, -1));
  if (exp !== Number(d[len - 1])) return { ok: false, reason: "check", expected: exp };
  return { ok: true, full: d };
}

export type RenderOpts = { module: number; height: number; fg: string; bg: string; text: boolean; quiet: number };

/** Bar layout: guard bars extend below the others. Returns rects in module units plus text positions. */
function layout(e: Encoded) {
  const guards = new Set<number>();
  const n = e.bits.length;
  if (e.kind === "code128" || e.kind === "code39") return { guards, n };
  const mark = (from: number, len: number) => {
    for (let i = from; i < from + len; i++) guards.add(i);
  };
  mark(0, 3);
  mark(n - 3, 3);
  const mid = (n - 5) / 2;
  mark(mid, 5);
  if (e.kind === "upca") {
    // UPC-A: first and last digit bars are also long.
    mark(3, 7);
    mark(n - 10, 7);
  }
  return { guards, n };
}

export function toSvg(e: Encoded, o: RenderOpts): string {
  const { guards, n } = layout(e);
  const m = o.module;
  const textH = o.text ? Math.round(m * 9) : 0;
  const extra = o.text ? Math.round(m * 5) : 0;
  const leftQ = o.quiet * m + (o.text && e.kind !== "ean8" ? 0 : 0);
  const W = (n + o.quiet * 2) * m;
  const H = o.height + (o.text ? textH : 0) + m * 2;
  let rects = "";
  for (let i = 0; i < n; i++) {
    if (e.bits[i] !== "1") continue;
    let j = i;
    while (j + 1 < n && e.bits[j + 1] === "1" && guards.has(j + 1) === guards.has(i)) j++;
    const h = o.height + (guards.has(i) && o.text ? extra : 0);
    rects += `<rect x="${leftQ + i * m}" y="${m}" width="${(j - i + 1) * m}" height="${h}"/>`;
    i = j;
  }
  let text = "";
  if (o.text) {
    const fs = Math.round(m * 8);
    const y = m + o.height + textH - Math.round(m * 1.5);
    const t = (x: number, s: string, anchor = "middle") => `<text x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
    const d = e.digits;
    if (e.kind === "ean13") {
      text += t(leftQ - m * 2, d[0], "end");
      text += t(leftQ + (3 + 21) * m, d.slice(1, 7));
      text += t(leftQ + (3 + 42 + 5 + 21) * m, d.slice(7));
    } else if (e.kind === "upca") {
      text += t(leftQ - m * 2, d[0], "end");
      text += t(leftQ + (10 + 17.5) * m, d.slice(1, 6));
      text += t(leftQ + (3 + 42 + 5 + 17.5) * m, d.slice(6, 11));
      text += t(leftQ + (n + 2) * m, d[11], "start");
    } else if (e.kind === "code128" || e.kind === "code39") {
      text += t(leftQ + (n * m) / 2, d.replace(/[<>&]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[ch]!));
    } else {
      text += t(leftQ + (3 + 14) * m, d.slice(0, 4));
      text += t(leftQ + (3 + 28 + 5 + 14) * m, d.slice(4));
    }
    text = `<g font-family="ui-monospace,Menlo,Consolas,monospace" font-size="${fs}" fill="${o.fg}">${text}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="${o.bg}"/><g fill="${o.fg}">${rects}</g>${text}</svg>`;
}

/** Rasterise an SVG string to a PNG blob at `scale`. */
export async function svgToPng(svg: string, scale = 1): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Code 128: module widths for values 0..106 (106 = stop, 13 modules).
const C128 = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 " +
  "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 " +
  "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 " +
  "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 " +
  "114131 311141 411131 211412 211214 211232 2331112"
).split(" ");

const widthsToBits = (w: string) => [...w].map((d, i) => (i % 2 === 0 ? "1" : "0").repeat(Number(d))).join("");

export type Code128Result = { ok: true; bits: string } | { ok: false; at: number };

/** Encode text as Code 128, switching between sets A, B and C to keep it short. */
export function code128(text: string): Code128Result {
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) if (chars[i].charCodeAt(0) > 127 || chars[i].length > 1) return { ok: false, at: i };
  const s = chars.join("");
  const digitRun = (i: number) => {
    let j = i;
    while (j < s.length && s[j] >= "0" && s[j] <= "9") j++;
    return j - i;
  };
  const isCtl = (ch: string) => ch.charCodeAt(0) < 32;
  const codes: number[] = [];
  let set: "A" | "B" | "C";
  const first = digitRun(0);
  if (first >= 4 || (first === s.length && first >= 2 && first % 2 === 0)) set = "C";
  else set = s.length && isCtl(s[0]) ? "A" : "B";
  codes.push(set === "A" ? 103 : set === "B" ? 104 : 105);
  let i = 0;
  while (i < s.length) {
    if (set === "C") {
      if (digitRun(i) >= 2) {
        codes.push(Number(s.slice(i, i + 2)));
        i += 2;
        continue;
      }
      set = isCtl(s[i]) ? "A" : "B";
      codes.push(set === "A" ? 101 : 100);
      continue;
    }
    const run = digitRun(i);
    const end = i + run === s.length;
    if (run >= (end ? 4 : 6)) {
      if (run % 2) {
        codes.push(s.charCodeAt(i) - 32);
        i++;
      }
      set = "C";
      codes.push(99);
      continue;
    }
    const ch = s.charCodeAt(i);
    if (set === "B" && ch < 32) {
      set = "A";
      codes.push(101);
    } else if (set === "A" && ch >= 96) {
      set = "B";
      codes.push(100);
    }
    codes.push(set === "A" && ch < 32 ? ch + 64 : ch - 32);
    i++;
  }
  let sum = codes[0];
  for (let k = 1; k < codes.length; k++) sum += codes[k] * k;
  codes.push(sum % 103, 106);
  return { ok: true, bits: codes.map((c) => widthsToBits(C128[c])).join("") };
}

// Code 39: 9 elements (bar, space, ...), n = narrow, w = wide.
const C39: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn", "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw", "8": "wnnwnnwnn", "9": "nnwwnnwnn",
  A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn", F: "nnwnwwnnn", G: "nnnnnwwnw", H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn",
  K: "wnnnnnnww", L: "nnwnnnnww", M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn", Q: "nnnnnnwww", R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn",
  U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw", Y: "wwnnwnnnn", Z: "nwwnwnnnn", "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn", "*": "nwnnwnwnn",
  $: "nwnwnwnnn", "/": "nwnwnnnwn", "+": "nwnnnwnwn", "%": "nnnwnwnwn",
};
export const C39_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%";

/** Code 39 with optional mod-43 check character. Wide elements are 3 modules. */
export function code39(text: string, check: boolean): { ok: true; bits: string; full: string } | { ok: false; at: number } {
  const s = text.toUpperCase();
  for (let i = 0; i < s.length; i++) if (!C39_CHARS.includes(s[i])) return { ok: false, at: i };
  let full = s;
  if (check) full += C39_CHARS[[...s].reduce((a, ch) => a + C39_CHARS.indexOf(ch), 0) % 43];
  const sym = (ch: string) => [...C39[ch]].map((e, i) => (i % 2 === 0 ? "1" : "0").repeat(e === "w" ? 3 : 1)).join("");
  return { ok: true, full, bits: ["*", ...full, "*"].map(sym).join("0") };
}
