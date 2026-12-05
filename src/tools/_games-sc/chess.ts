// Chess rules and a small alpha-beta engine (0x88 board). White pieces are positive, black negative:
// 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king. Square index = rank * 16 + file, rank 0 = rank 1.
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
export type Move = { from: number; to: number; piece: number; captured: number; promo: number; flags: number };
export const F_EP = 1, F_CASTLE = 2, F_DOUBLE = 4;

type Undo = { move: Move; castling: number; ep: number; half: number; hash: string };

const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14];
const KING = [1, -1, 16, -16, 17, 15, -17, -15];
const BISHOP = [17, 15, -17, -15];
const ROOK = [1, -1, 16, -16];

export const sq = (name: string) => (name.charCodeAt(1) - 49) * 16 + (name.charCodeAt(0) - 97);
export const sqName = (s: number) => String.fromCharCode(97 + (s & 7)) + String.fromCharCode(49 + (s >> 4));

const LETTER = ".pnbrqk";

export class Chess {
  board = new Int8Array(128);
  turn = 1;
  castling = 0; // 1 WK, 2 WQ, 4 BK, 8 BQ
  ep = -1;
  half = 0;
  full = 1;
  history: Undo[] = [];
  positions: string[] = [];

  constructor(fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1") {
    this.load(fen);
  }

  load(fen: string): boolean {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) return false;
    const rows = parts[0].split("/");
    if (rows.length !== 8) return false;
    const b = new Int8Array(128);
    for (let i = 0; i < 8; i++) {
      let f = 0;
      for (const ch of rows[i]) {
        if (/\d/.test(ch)) f += Number(ch);
        else {
          const k = LETTER.indexOf(ch.toLowerCase());
          if (k < 1 || f > 7) return false;
          b[(7 - i) * 16 + f] = ch === ch.toUpperCase() ? k : -k;
          f++;
        }
      }
      if (f !== 8) return false;
    }
    if (!/^[wb]$/.test(parts[1])) return false;
    const kings = [...b].filter((v) => Math.abs(v) === K);
    if (kings.length !== 2 || kings[0] === kings[1]) return false;
    this.board = b;
    this.turn = parts[1] === "w" ? 1 : -1;
    this.castling = (parts[2].includes("K") ? 1 : 0) | (parts[2].includes("Q") ? 2 : 0) | (parts[2].includes("k") ? 4 : 0) | (parts[2].includes("q") ? 8 : 0);
    this.ep = parts[3] !== "-" && /^[a-h][36]$/.test(parts[3]) ? sq(parts[3]) : -1;
    this.half = Number(parts[4] ?? 0) || 0;
    this.full = Number(parts[5] ?? 1) || 1;
    this.history = [];
    this.positions = [this.key()];
    return true;
  }

  fen(): string {
    const rows: string[] = [];
    for (let r = 7; r >= 0; r--) {
      let s = "", e = 0;
      for (let f = 0; f < 8; f++) {
        const v = this.board[r * 16 + f];
        if (!v) e++;
        else {
          if (e) (s += e), (e = 0);
          const l = LETTER[Math.abs(v)];
          s += v > 0 ? l.toUpperCase() : l;
        }
      }
      rows.push(s + (e || ""));
    }
    const c = (this.castling & 1 ? "K" : "") + (this.castling & 2 ? "Q" : "") + (this.castling & 4 ? "k" : "") + (this.castling & 8 ? "q" : "");
    return `${rows.join("/")} ${this.turn > 0 ? "w" : "b"} ${c || "-"} ${this.ep >= 0 ? sqName(this.ep) : "-"} ${this.half} ${this.full}`;
  }

  /** Position key for repetition (placement, side, castling, en passant). */
  key(): string {
    return this.fen().split(" ").slice(0, 4).join(" ");
  }

  king(side: number): number {
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.board[s] === K * side) return s;
    return -1;
  }

  attacked(s: number, by: number): boolean {
    const b = this.board;
    const pawnFrom = by > 0 ? [s - 15, s - 17] : [s + 15, s + 17];
    for (const p of pawnFrom) if (!(p & 0x88) && b[p] === P * by) return true;
    for (const d of KNIGHT) {
      const t = s + d;
      if (!(t & 0x88) && b[t] === N * by) return true;
    }
    for (const d of KING) {
      const t = s + d;
      if (!(t & 0x88) && b[t] === K * by) return true;
    }
    for (const d of BISHOP) {
      for (let t = s + d; !(t & 0x88); t += d) {
        if (b[t]) {
          if (b[t] === B * by || b[t] === Q * by) return true;
          break;
        }
      }
    }
    for (const d of ROOK) {
      for (let t = s + d; !(t & 0x88); t += d) {
        if (b[t]) {
          if (b[t] === R * by || b[t] === Q * by) return true;
          break;
        }
      }
    }
    return false;
  }

  inCheck(side = this.turn): boolean {
    return this.attacked(this.king(side), -side);
  }

  pseudo(capturesOnly = false): Move[] {
    const out: Move[] = [];
    const b = this.board, me = this.turn;
    const add = (from: number, to: number, flags = 0) => {
      const piece = b[from];
      const captured = flags & F_EP ? -me * P : b[to];
      if (Math.abs(piece) === P && (to >> 4 === 7 || to >> 4 === 0)) {
        for (const pr of [Q, R, B, N]) out.push({ from, to, piece, captured, promo: pr * me, flags });
      } else out.push({ from, to, piece, captured, promo: 0, flags });
    };
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) {
        s += 7;
        continue;
      }
      const v = b[s];
      if (!v || Math.sign(v) !== me) continue;
      const a = Math.abs(v);
      if (a === P) {
        const fwd = me > 0 ? 16 : -16;
        const start = me > 0 ? 1 : 6;
        const promoRank = me > 0 ? 6 : 1;
        if (!capturesOnly || s >> 4 === promoRank) {
          const one = s + fwd;
          if (!(one & 0x88) && !b[one]) {
            add(s, one);
            if (!capturesOnly && s >> 4 === start && !b[one + fwd]) add(s, one + fwd, F_DOUBLE);
          }
        }
        for (const d of [fwd + 1, fwd - 1]) {
          const t = s + d;
          if (t & 0x88) continue;
          if (b[t] && Math.sign(b[t]) === -me) add(s, t);
          else if (t === this.ep) add(s, t, F_EP);
        }
      } else if (a === N || a === K) {
        for (const d of a === N ? KNIGHT : KING) {
          const t = s + d;
          if (t & 0x88) continue;
          if (!b[t] ? !capturesOnly : Math.sign(b[t]) === -me) add(s, t);
        }
        if (a === K && !capturesOnly) {
          const home = me > 0 ? 4 : 116;
          if (s === home && !this.attacked(s, -me)) {
            const ks = me > 0 ? 1 : 4, qs = me > 0 ? 2 : 8;
            if (this.castling & ks && !b[s + 1] && !b[s + 2] && b[s + 3] === R * me && !this.attacked(s + 1, -me) && !this.attacked(s + 2, -me)) add(s, s + 2, F_CASTLE);
            if (this.castling & qs && !b[s - 1] && !b[s - 2] && !b[s - 3] && b[s - 4] === R * me && !this.attacked(s - 1, -me) && !this.attacked(s - 2, -me)) add(s, s - 2, F_CASTLE);
          }
        }
      } else {
        const dirs = a === B ? BISHOP : a === R ? ROOK : KING;
        for (const d of dirs) {
          for (let t = s + d; !(t & 0x88); t += d) {
            if (!b[t]) {
              if (!capturesOnly) add(s, t);
              continue;
            }
            if (Math.sign(b[t]) === -me) add(s, t);
            break;
          }
        }
      }
    }
    return out;
  }

  make(m: Move) {
    const b = this.board, me = this.turn;
    this.history.push({ move: m, castling: this.castling, ep: this.ep, half: this.half, hash: "" });
    b[m.to] = m.promo || m.piece;
    b[m.from] = 0;
    if (m.flags & F_EP) b[m.to - (me > 0 ? 16 : -16)] = 0;
    if (m.flags & F_CASTLE) {
      if (m.to > m.from) (b[m.from + 1] = b[m.from + 3]), (b[m.from + 3] = 0);
      else (b[m.from - 1] = b[m.from - 4]), (b[m.from - 4] = 0);
    }
    // Castling rights vanish when a king or rook moves or a rook is captured.
    const lose = (s: number) => (s === 4 ? 3 : s === 116 ? 12 : s === 0 ? 2 : s === 7 ? 1 : s === 112 ? 8 : s === 119 ? 4 : 0);
    this.castling &= ~(lose(m.from) | lose(m.to));
    this.ep = m.flags & F_DOUBLE ? (m.from + m.to) >> 1 : -1;
    this.half = Math.abs(m.piece) === P || m.captured ? 0 : this.half + 1;
    if (me < 0) this.full++;
    this.turn = -me;
  }

  unmake() {
    const u = this.history.pop();
    if (!u) return;
    const m = u.move, b = this.board;
    this.turn = -this.turn;
    const me = this.turn;
    b[m.from] = m.piece;
    b[m.to] = m.flags & F_EP ? 0 : m.captured;
    if (m.flags & F_EP) b[m.to - (me > 0 ? 16 : -16)] = m.captured;
    if (m.flags & F_CASTLE) {
      if (m.to > m.from) (b[m.from + 3] = b[m.from + 1]), (b[m.from + 1] = 0);
      else (b[m.from - 4] = b[m.from - 1]), (b[m.from - 1] = 0);
    }
    this.castling = u.castling;
    this.ep = u.ep;
    this.half = u.half;
    if (me < 0) this.full--;
  }

  moves(capturesOnly = false): Move[] {
    const me = this.turn;
    return this.pseudo(capturesOnly).filter((m) => {
      this.make(m);
      const ok = !this.attacked(this.king(me), -me);
      this.unmake();
      return ok;
    });
  }

  /** Play a move in the game (records the position for repetition). */
  play(m: Move) {
    const san = this.san(m);
    this.make(m);
    this.positions.push(this.key());
    return san;
  }

  undoPlay() {
    if (!this.history.length) return;
    this.unmake();
    this.positions.pop();
  }

  insufficient(): boolean {
    const pcs: number[] = [];
    const bishopsColour: number[] = [];
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) continue;
      const a = Math.abs(this.board[s]);
      if (!a || a === K) continue;
      if (a === P || a === R || a === Q) return false;
      pcs.push(a);
      if (a === B) bishopsColour.push(((s >> 4) + (s & 7)) % 2);
    }
    if (pcs.length <= 1) return true;
    return pcs.every((p) => p === B) && bishopsColour.every((c) => c === bishopsColour[0]);
  }

  status(): "checkmate" | "stalemate" | "fifty" | "repetition" | "material" | null {
    const legal = this.moves();
    if (!legal.length) return this.inCheck() ? "checkmate" : "stalemate";
    if (this.half >= 100) return "fifty";
    if (this.insufficient()) return "material";
    const k = this.key();
    if (this.positions.filter((p) => p === k).length >= 3) return "repetition";
    return null;
  }

  san(m: Move): string {
    const a = Math.abs(m.piece);
    let s: string;
    if (m.flags & F_CASTLE) s = m.to > m.from ? "O-O" : "O-O-O";
    else {
      const cap = m.captured ? "x" : "";
      if (a === P) s = (cap ? sqName(m.from)[0] : "") + cap + sqName(m.to) + (m.promo ? "=" + "NBRQ"[Math.abs(m.promo) - 2] : "");
      else {
        const others = this.moves().filter((o) => o.to === m.to && o.piece === m.piece && o.from !== m.from);
        let dis = "";
        if (others.length) {
          const sameFile = others.some((o) => (o.from & 7) === (m.from & 7));
          const sameRank = others.some((o) => o.from >> 4 === m.from >> 4);
          dis = !sameFile ? sqName(m.from)[0] : !sameRank ? sqName(m.from)[1] : sqName(m.from);
        }
        s = "NBRQK"[a - 2] + dis + cap + sqName(m.to);
      }
    }
    this.make(m);
    const check = this.inCheck();
    const mate = check && this.moves().length === 0;
    this.unmake();
    return s + (mate ? "#" : check ? "+" : "");
  }

  perft(depth: number): number {
    if (depth === 0) return 1;
    let n = 0;
    for (const m of this.moves()) {
      this.make(m);
      n += this.perft(depth - 1);
      this.unmake();
    }
    return n;
  }
}

// ---- Engine ----
const VAL = [0, 100, 320, 330, 500, 900, 0];
// Piece-square tables from White's point of view, a8..h8 first row (index = (7 - rank) * 8 + file).
const PST: Record<number, number[]> = {
  [P]: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  [N]: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  [B]: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  [R]: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  [Q]: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  [K]: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
};
const KING_END = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];

function pstIndex(s: number, white: boolean) {
  const r = s >> 4, f = s & 7;
  return white ? (7 - r) * 8 + f : r * 8 + f;
}

/** Static score from the side to move's view. */
export function evaluate(c: Chess): number {
  let score = 0, material = 0;
  for (let s = 0; s < 128; s++) if (!(s & 0x88) && c.board[s] && Math.abs(c.board[s]) !== K) material += VAL[Math.abs(c.board[s])];
  const endgame = material < 2600;
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) continue;
    const v = c.board[s];
    if (!v) continue;
    const a = Math.abs(v), white = v > 0;
    const table = a === K && endgame ? KING_END : PST[a];
    const val = VAL[a] + table[pstIndex(s, white)];
    score += white ? val : -val;
  }
  return score * c.turn;
}

const MATE = 100000;

export type SearchResult = { move: Move | null; score: number; depth: number; nodes: number };

export function search(c: Chess, opts: { maxDepth: number; timeMs: number; rnd?: (n: number) => number; noise?: number }): SearchResult {
  const deadline = Date.now() + opts.timeMs;
  let nodes = 0;
  let stop = false;
  const order = (ms: Move[], first?: Move | null) =>
    ms
      .map((m) => ({ m, k: (first && m.from === first.from && m.to === first.to && m.promo === first.promo ? 1e6 : 0) + (m.captured ? 10 * VAL[Math.abs(m.captured)] - VAL[Math.abs(m.piece)] / 10 + 1000 : 0) + (m.promo ? 800 : 0) }))
      .sort((a, b) => b.k - a.k)
      .map((x) => x.m);

  const quiesce = (alpha: number, beta: number, qd: number): number => {
    nodes++;
    const stand = evaluate(c);
    if (stand >= beta) return beta;
    if (alpha < stand) alpha = stand;
    if (qd > 6) return alpha;
    for (const m of order(c.moves(true))) {
      c.make(m);
      const s = -quiesce(-beta, -alpha, qd + 1);
      c.unmake();
      if (s >= beta) return beta;
      if (s > alpha) alpha = s;
    }
    return alpha;
  };

  const negamax = (depth: number, alpha: number, beta: number, ply: number): number => {
    if ((++nodes & 1023) === 0 && Date.now() > deadline) stop = true;
    if (stop) return 0;
    if (c.half >= 100) return 0;
    const ms = c.moves();
    if (!ms.length) return c.inCheck() ? -MATE + ply : 0;
    if (depth <= 0) return quiesce(alpha, beta, 0);
    let best = -Infinity;
    for (const m of order(ms)) {
      c.make(m);
      const s = -negamax(depth - 1, -beta, -alpha, ply + 1);
      c.unmake();
      if (stop) return 0;
      if (s > best) best = s;
      if (s > alpha) alpha = s;
      if (alpha >= beta) break;
    }
    return best;
  };

  let bestMove: Move | null = null, bestScore = 0, reached = 0;
  const root = c.moves();
  if (!root.length) return { move: null, score: 0, depth: 0, nodes: 0 };
  for (let d = 1; d <= opts.maxDepth; d++) {
    let alpha = -Infinity, curBest: Move | null = null, curScore = -Infinity;
    const scored: { m: Move; s: number }[] = [];
    for (const m of order(root, bestMove)) {
      c.make(m);
      let s = -negamax(d - 1, -Infinity, -alpha, 1);
      c.unmake();
      if (stop) break;
      // Weaker levels add a little noise to each root score so they vary their play.
      if (opts.noise && opts.rnd) s += opts.rnd(opts.noise * 2 + 1) - opts.noise;
      scored.push({ m, s });
      if (s > curScore) [curScore, curBest] = [s, m];
      if (s > alpha) alpha = s;
    }
    if (stop && d > 1) break;
    if (curBest) [bestMove, bestScore, reached] = [curBest, curScore, d];
    if (Math.abs(bestScore) > MATE - 100) break;
  }
  return { move: bestMove ?? root[0], score: bestScore, depth: reached, nodes };
}
