// Life-like cellular automata: rule parsing, RLE / plaintext patterns, and the CPU stepper. Pure, no DOM.

export type Rule = { born: number; survive: number };

/** Bitmask of neighbour counts from a digit string ("36" -> bits 3 and 6). */
const mask = (digits: string) => [...digits].reduce((m, d) => m | (1 << Number(d)), 0);

/** Parse "B3/S23", "b36s23", "B3/S", or the old "23/3" (survive/born) notation. Null when invalid. */
export function parseRule(s: string): Rule | null {
  const x = s.trim().replace(/\s+/g, "");
  let m = /^B([0-8]*)\/?S([0-8]*)$/i.exec(x);
  if (m) return { born: mask(m[1]), survive: mask(m[2]) };
  m = /^S([0-8]*)\/?B([0-8]*)$/i.exec(x);
  if (m) return { born: mask(m[2]), survive: mask(m[1]) };
  m = /^([0-8]*)\/([0-8]*)$/.exec(x);
  if (m) return { born: mask(m[2]), survive: mask(m[1]) };
  return null;
}

export function ruleString(r: Rule): string {
  const d = (m: number) => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => m & (1 << i)).join("");
  return `B${d(r.born)}/S${d(r.survive)}`;
}

export const RULES: { id: string; rule: string }[] = [
  { id: "life", rule: "B3/S23" },
  { id: "highlife", rule: "B36/S23" },
  { id: "daynight", rule: "B3678/S34678" },
  { id: "seeds", rule: "B2/S" },
  { id: "lwod", rule: "B3/S012345678" },
  { id: "maze", rule: "B3/S12345" },
  { id: "replicator", rule: "B1357/S1357" },
  { id: "twobytwo", rule: "B36/S125" },
  { id: "diamoeba", rule: "B35678/S5678" },
  { id: "morley", rule: "B368/S245" },
  { id: "anneal", rule: "B4678/S35678" },
  { id: "coral", rule: "B3/S45678" },
];

export type Pattern = { w: number; h: number; cells: Uint8Array; name?: string; rule?: string; comments?: string[] };

/** Parse RLE (with or without header) or plaintext (.cells: `.` dead, `O`/`*` alive, `!` comments). */
export function parsePattern(text: string): Pattern | null {
  const src = text.replace(/\r/g, "");
  const lines = src.split("\n");
  const comments: string[] = [];
  let name: string | undefined;
  let rule: string | undefined;
  let w = 0,
    h = 0;
  const body: string[] = [];
  let isRle = /(^|\n)\s*x\s*=\s*\d+/.test(src) || (/[bo$]/.test(src) && /!\s*$/.test(src.trim()) && !/[.O*]/.test(src.replace(/^[#!].*$/gm, "")));
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) continue;
    if (l.startsWith("#")) {
      const tag = l[1];
      const rest = l.slice(2).trim();
      if (tag === "N") name = rest;
      else if (tag === "C" || tag === "c" || tag === "O") comments.push(rest);
      continue;
    }
    if (!isRle && l.startsWith("!")) {
      const rest = l.slice(1).trim();
      if (/^Name:/i.test(rest)) name = rest.replace(/^Name:\s*/i, "");
      else comments.push(rest);
      continue;
    }
    const hm = /^x\s*=\s*(\d+)\s*,\s*y\s*=\s*(\d+)(?:\s*,\s*rule\s*=\s*(\S+))?/i.exec(l);
    if (hm) {
      isRle = true;
      w = +hm[1];
      h = +hm[2];
      if (hm[3]) rule = hm[3];
      continue;
    }
    body.push(l);
  }
  if (!body.length) return null;
  if (isRle) {
    const rows: [number, number][][] = [[]];
    let x = 0,
      y = 0,
      n = "";
    const all = body.join("");
    for (const ch of all) {
      if (ch >= "0" && ch <= "9") {
        n += ch;
        continue;
      }
      const k = n ? parseInt(n, 10) : 1;
      n = "";
      if (ch === "b" || ch === ".") x += k;
      else if (ch === "o" || /[A-Za-z]/.test(ch)) {
        // any other letter = a live state (multi-state RLE is flattened to alive)
        for (let i = 0; i < k; i++) rows[y].push([x + i, y]);
        x += k;
      } else if (ch === "$") {
        y += k;
        x = 0;
        while (rows.length <= y) rows.push([]);
      } else if (ch === "!") break;
    }
    const pts = rows.flat();
    const mw = Math.max(w, ...pts.map((p) => p[0] + 1), 1);
    const mh = Math.max(h, y + 1, 1);
    if (mw * mh > 64_000_000) return null;
    const cells = new Uint8Array(mw * mh);
    for (const [px, py] of pts) cells[py * mw + px] = 1;
    return { w: mw, h: mh, cells, name, rule, comments };
  }
  // plaintext
  const rowsTxt = body.filter((l) => /^[.O*o]+$/.test(l));
  if (!rowsTxt.length) return null;
  const pw = Math.max(...rowsTxt.map((r) => r.length));
  const ph = rowsTxt.length;
  const cells = new Uint8Array(pw * ph);
  rowsTxt.forEach((r, yy) => {
    for (let xx = 0; xx < r.length; xx++) if (r[xx] !== ".") cells[yy * pw + xx] = 1;
  });
  return { w: pw, h: ph, cells, name, comments };
}

/** Tight bounding box of live cells, or null when empty. */
export function bounds(cells: Uint8Array, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++)
      if (cells[row + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/** RLE text of the live cells (cropped to their bounding box), lines wrapped at 70 characters. */
export function toRle(cells: Uint8Array, w: number, h: number, rule: string, name?: string): string {
  const b = bounds(cells, w, h);
  const head = (name ? `#N ${name}\n` : "") + `#C Made with Nifkit Game of Life\n`;
  if (!b) return head + `x = 0, y = 0, rule = ${rule}\n!`;
  const bw = b.x1 - b.x0 + 1,
    bh = b.y1 - b.y0 + 1;
  const tokens: string[] = [];
  const push = (n: number, c: string) => n > 0 && tokens.push((n > 1 ? String(n) : "") + c);
  let pendingRows = 0;
  for (let y = b.y0; y <= b.y1; y++) {
    const runs: [number, string][] = [];
    let x = b.x0;
    while (x <= b.x1) {
      const v = cells[y * w + x];
      let k = 1;
      while (x + k <= b.x1 && cells[y * w + x + k] === v) k++;
      runs.push([k, v ? "o" : "b"]);
      x += k;
    }
    if (runs.length && runs[runs.length - 1][1] === "b") runs.pop();
    if (!runs.length) {
      pendingRows++;
      continue;
    }
    if (tokens.length || pendingRows) push(pendingRows + (tokens.length ? 1 : 0), "$");
    pendingRows = 0;
    for (const [k, c] of runs) push(k, c);
  }
  tokens.push("!");
  let out = "",
    line = "";
  for (const tk of tokens) {
    if (line.length + tk.length > 70) {
      out += line + "\n";
      line = "";
    }
    line += tk;
  }
  out += line;
  return head + `x = ${bw}, y = ${bh}, rule = ${rule}\n${out}\n`;
}

/** Rotate a pattern 90 degrees clockwise. */
export function rotate(p: Pattern): Pattern {
  const out = new Uint8Array(p.w * p.h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) out[x * p.h + (p.h - 1 - y)] = p.cells[y * p.w + x];
  return { ...p, w: p.h, h: p.w, cells: out };
}

export function flip(p: Pattern): Pattern {
  const out = new Uint8Array(p.w * p.h);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) out[y * p.w + (p.w - 1 - x)] = p.cells[y * p.w + x];
  return { ...p, cells: out };
}

/**
 * One generation on the CPU. `cur` and `next` are w*h arrays of 0/1. `trail` (optional) decays by `decay` per step
 * and is set to 255 where a cell is alive. Returns the population of the new generation.
 */
export function stepCpu(cur: Uint8Array, next: Uint8Array, w: number, h: number, rule: Rule, wrap: boolean, trail?: Uint8Array, decay = 24): number {
  const B = rule.born,
    S = rule.survive;
  let pop = 0;
  for (let y = 0; y < h; y++) {
    const yu = y === 0 ? (wrap ? h - 1 : -1) : y - 1;
    const yd = y === h - 1 ? (wrap ? 0 : -1) : y + 1;
    const r0 = yu * w,
      r1 = y * w,
      r2 = yd * w;
    for (let x = 0; x < w; x++) {
      const xl = x === 0 ? (wrap ? w - 1 : -1) : x - 1;
      const xr = x === w - 1 ? (wrap ? 0 : -1) : x + 1;
      let n = 0;
      if (yu >= 0) {
        if (xl >= 0) n += cur[r0 + xl];
        n += cur[r0 + x];
        if (xr >= 0) n += cur[r0 + xr];
      }
      if (xl >= 0) n += cur[r1 + xl];
      if (xr >= 0) n += cur[r1 + xr];
      if (yd >= 0) {
        if (xl >= 0) n += cur[r2 + xl];
        n += cur[r2 + x];
        if (xr >= 0) n += cur[r2 + xr];
      }
      const a = cur[r1 + x];
      const v = (a ? S >> n : B >> n) & 1;
      next[r1 + x] = v;
      pop += v;
      if (trail) {
        const i = r1 + x;
        trail[i] = v ? 255 : trail[i] > decay ? trail[i] - decay : 0;
      }
    }
  }
  return pop;
}

export function popCount(cells: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < cells.length; i++) n += cells[i];
  return n;
}

/** Deterministic random soup (mulberry32) so a seed in a link reproduces the same start. */
export function soup(w: number, h: number, density: number, seed: number, frac = 1): Uint8Array {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Uint8Array(w * h);
  const mx = Math.floor((w * (1 - frac)) / 2),
    my = Math.floor((h * (1 - frac)) / 2);
  for (let y = my; y < h - my; y++) for (let x = mx; x < w - mx; x++) out[y * w + x] = rnd() < density ? 1 : 0;
  return out;
}

/**
 * Library of classic public-domain patterns (well-known discoveries documented across the Life literature; RLE written
 * here from the cell layouts). Grouped for the UI.
 */
export const PATTERNS: { id: string; group: "ships" | "osc" | "guns" | "meth" | "still"; rule?: string; rle: string }[] = [
  { id: "glider", group: "ships", rle: "bo$2bo$3o!" },
  { id: "lwss", group: "ships", rle: "bo2bo$o4b$o3bo$4o!" },
  { id: "mwss", group: "ships", rle: "2bo3b$o3bob$5bo$o4bo$b5o!" },
  { id: "hwss", group: "ships", rle: "2b2o3b$o4bob$6bo$o5bo$b6o!" },
  { id: "copperhead", group: "ships", rle: "b2o2b2o$3b2o$3b2o$obo2bobo$o6bo2$o6bo$b2o2b2o$2b4o2$3b2o$3b2o!" },
  { id: "blinker", group: "osc", rle: "3o!" },
  { id: "toad", group: "osc", rle: "b3o$3o!" },
  { id: "beacon", group: "osc", rle: "2o2b$2o2b$2b2o$2b2o!" },
  { id: "pulsar", group: "osc", rle: "2b3o3b3o2b2$o4bobo4bo$o4bobo4bo$o4bobo4bo$2b3o3b3o2b2$2b3o3b3o2b$o4bobo4bo$o4bobo4bo$o4bobo4bo2$2b3o3b3o!" },
  { id: "pentadecathlon", group: "osc", rle: "2bo4bo2b$2ob4ob2o$2bo4bo!" },
  {
    id: "gosper",
    group: "guns",
    rle: "24bo11b$22bobo11b$12b2o6b2o12b2o$11bo3bo4b2o12b2o$2o8bo5bo3b2o14b$2o8bo3bob2o4bobo11b$10bo5bo7bo11b$11bo3bo20b$12b2o!",
  },
  { id: "simkin", group: "guns", rle: "2o5b2o$2o5b2o2$4b2o$4b2o5$22b2ob2o$21bo5bo$21bo6bo2b2o$21b3o3bo3b2o$26bo4$20b2o$20bo$21b3o$23bo!" },
  { id: "rpent", group: "meth", rle: "b2o$2o$bo!" },
  { id: "acorn", group: "meth", rle: "bo5b$3bo3b$2o2b3o!" },
  { id: "diehard", group: "meth", rle: "6bob$2o6b$bo3b3o!" },
  { id: "replicator", group: "meth", rule: "B36/S23", rle: "2b3o$bo2bo$o3bo$o2bo$3o!" },
  { id: "block", group: "still", rle: "2o$2o!" },
  { id: "beehive", group: "still", rle: "b2o$o2bo$b2o!" },
  { id: "loaf", group: "still", rle: "b2o$o2bo$bobo$2bo!" },
];
