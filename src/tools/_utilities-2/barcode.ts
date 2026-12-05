// EAN-13 / UPC-A / EAN-8 encoding and rendering (SVG + PNG), no dependencies.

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

export type Encoded = { bits: string; digits: string; kind: "ean13" | "upca" | "ean8" };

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
