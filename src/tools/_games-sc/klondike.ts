// Klondike solitaire rules. Suits: 0 spades, 1 hearts, 2 diamonds, 3 clubs. Ranks 1 (ace) .. 13 (king).
export type Card = { s: number; r: number; up: boolean };
export type Game = { stock: Card[]; waste: Card[]; found: Card[][]; tab: Card[][]; score: number; recycles: number };
export type Src = { pile: "waste" } | { pile: "found"; i: number } | { pile: "tab"; i: number; k: number };

export const red = (c: Card) => c.s === 1 || c.s === 2;

export function deal(rnd: (n: number) => number): Game {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ s, r, up: false });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tab: Card[][] = [];
  let p = 0;
  for (let i = 0; i < 7; i++) {
    tab.push(deck.slice(p, p + i + 1).map((c, k) => ({ ...c, up: k === i })));
    p += i + 1;
  }
  return { stock: deck.slice(p), waste: [], found: [[], [], [], []], tab, score: 0, recycles: 0 };
}

const clone = (g: Game): Game => ({ ...g, stock: g.stock.slice(), waste: g.waste.slice(), found: g.found.map((f) => f.slice()), tab: g.tab.map((t) => t.map((c) => ({ ...c }))) });

/** Draw 1 or 3 from the stock; when empty, turn the waste back over. */
export function draw(g: Game, n: 1 | 3): Game {
  const out = clone(g);
  if (!out.stock.length) {
    if (!out.waste.length) return g;
    out.stock = out.waste.reverse().map((c) => ({ ...c, up: false }));
    out.waste = [];
    out.recycles++;
    if (n === 1) out.score = Math.max(0, out.score - 100);
    return out;
  }
  for (let k = 0; k < n && out.stock.length; k++) out.waste.push({ ...out.stock.pop()!, up: true });
  return out;
}

/** The cards picked up by a source (a run for tableau, the top card otherwise). */
export function cardsAt(g: Game, src: Src): Card[] {
  if (src.pile === "waste") return g.waste.length ? [g.waste[g.waste.length - 1]] : [];
  if (src.pile === "found") return g.found[src.i].length ? [g.found[src.i][g.found[src.i].length - 1]] : [];
  const col = g.tab[src.i];
  if (src.k < 0 || src.k >= col.length || !col[src.k].up) return [];
  return col.slice(src.k);
}

export function canFound(g: Game, c: Card, f: number): boolean {
  const pile = g.found[f];
  if (!pile.length) return c.r === 1;
  const top = pile[pile.length - 1];
  return top.s === c.s && c.r === top.r + 1;
}

export function canTab(g: Game, c: Card, i: number): boolean {
  const col = g.tab[i];
  if (!col.length) return c.r === 13;
  const top = col[col.length - 1];
  return top.up && red(top) !== red(c) && c.r === top.r - 1;
}

/** Move to a destination; returns the new game or null when illegal. */
export function moveTo(g: Game, src: Src, dest: { pile: "found" | "tab"; i: number }): Game | null {
  const cards = cardsAt(g, src);
  if (!cards.length) return null;
  if (dest.pile === "found") {
    if (cards.length !== 1 || !canFound(g, cards[0], dest.i)) return null;
    if (src.pile === "found" && src.i === dest.i) return null;
  } else {
    if (src.pile === "tab" && src.i === dest.i) return null;
    if (!canTab(g, cards[0], dest.i)) return null;
  }
  const out = clone(g);
  if (src.pile === "waste") out.waste.pop();
  else if (src.pile === "found") out.found[src.i].pop();
  else {
    out.tab[src.i].splice(src.k);
    const col = out.tab[src.i];
    if (col.length && !col[col.length - 1].up) {
      col[col.length - 1].up = true;
      out.score += 5;
    }
  }
  const moved = cards.map((c) => ({ ...c, up: true }));
  if (dest.pile === "found") out.found[dest.i].push(moved[0]);
  else out.tab[dest.i].push(...moved);
  // Windows-style scoring.
  if (dest.pile === "found" && src.pile !== "found") out.score += 10;
  if (dest.pile === "tab" && src.pile === "waste") out.score += 5;
  if (dest.pile === "tab" && src.pile === "found") out.score = Math.max(0, out.score - 15);
  return out;
}

/** Send a card to whichever foundation accepts it. */
export function toFoundation(g: Game, src: Src): Game | null {
  for (let f = 0; f < 4; f++) {
    const r = moveTo(g, src, { pile: "found", i: f });
    if (r) return r;
  }
  return null;
}

/** First legal destination for a source, preferring foundations then non-empty columns. */
export function autoDest(g: Game, src: Src): Game | null {
  const cards = cardsAt(g, src);
  if (cards.length === 1 && src.pile !== "found") {
    const f = toFoundation(g, src);
    if (f) return f;
  }
  const order = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => Number(!g.tab[a].length) - Number(!g.tab[b].length));
  for (const i of order) {
    // A king that already heads a column does not need to hop to another empty one.
    if (src.pile === "tab" && src.k === 0 && !g.tab[i].length) continue;
    const r = moveTo(g, src, { pile: "tab", i });
    if (r) return r;
  }
  return null;
}

export const isWon = (g: Game) => g.found.every((f) => f.length === 13);
export const canAutoComplete = (g: Game) => !g.stock.length && !g.waste.length && g.tab.every((col) => col.every((c) => c.up)) && !isWon(g);

/** One auto-complete step: the lowest card that can go to a foundation. */
export function autoStep(g: Game): Game | null {
  let best: { src: Src; r: number } | null = null;
  g.tab.forEach((col, i) => {
    if (!col.length) return;
    const c = col[col.length - 1];
    if ([0, 1, 2, 3].some((f) => canFound(g, c, f)) && (!best || c.r < best.r)) best = { src: { pile: "tab", i, k: col.length - 1 }, r: c.r };
  });
  return best ? toFoundation(g, (best as { src: Src }).src) : null;
}
