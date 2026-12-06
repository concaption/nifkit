"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ArrowUpDown, RefreshCw, Undo2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, EmptyState, ErrorText, Segmented, fmt, type ToolProps } from "./kit";
import { B, Chess, K, N, P, Q, R, sqName, type Move } from "./_games-sc/chess";
import { Banner } from "./_games-sc/ui";

// Filled glyphs for both colours (styled white/black), U+FE0E keeps them as text, not emoji.
const GLYPH: Record<number, string> = { [K]: "♚︎", [Q]: "♛︎", [R]: "♜︎", [B]: "♝︎", [N]: "♞︎", [P]: "♟︎" };
const PIECE_KEY: Record<number, string> = { [K]: "king", [Q]: "queen", [R]: "rook", [B]: "bishop", [N]: "knight", [P]: "pawn" };
const VALUE: Record<number, number> = { [P]: 1, [N]: 3, [B]: 3, [R]: 5, [Q]: 9, [K]: 0 };
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

// Board and piece colours are game data (classic wood board), not UI chrome: they stay fixed across themes.
const BOARD = {
  light: "#f0d9b5",
  dark: "#b58863",
  lastLight: "#cdd26a",
  lastDark: "#aaa23a",
  selected: "#829769",
  check: "#e5484d",
  focus: "#2563eb",
} as const;
const PIECE = {
  white: "#fff",
  black: "#111",
  whiteOutline: "0 0 1px #000, 0 0 1px #000, 1px 1px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000",
  blackOutline: "0 0 1px #fff8",
} as const;

function PieceGlyph({ v, className }: { v: number; className?: string }) {
  const white = v > 0;
  return (
    <span
      aria-hidden="true"
      className={cn("pointer-events-none select-none leading-none", className)}
      style={{
        color: white ? PIECE.white : PIECE.black,
        textShadow: white ? PIECE.whiteOutline : PIECE.blackOutline,
        fontFamily: '"Segoe UI Symbol", "Noto Sans Symbols 2", "DejaVu Sans", "Apple Symbols", serif',
      }}
    >
      {GLYPH[Math.abs(v)]}
    </span>
  );
}

export default function ChessTool({ t, c }: ToolProps) {
  const game = useRef(new Chess());
  const [, force] = useState(0);
  const refresh = () => force((x) => x + 1);
  const [opp, setOpp] = useState<"ai" | "friend">("ai");
  const [side, setSide] = useState<"w" | "b">("w");
  const [level, setLevel] = useState("3");
  const [flipped, setFlipped] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [cursor, setCursor] = useState(20) // e2;
  const [sans, setSans] = useState<string[]>([]);
  const [promo, setPromo] = useState<{ from: number; to: number } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [fenText, setFenText] = useState("");
  const [fenErr, setFenErr] = useState<string | null>(null);
  const [startFen, setStartFen] = useState(START);
  const worker = useRef<Worker | null>(null);
  const reqId = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);

  const g = game.current;
  const me = side === "w" ? 1 : -1;
  const status = g.status();
  const aiTurn = opp === "ai" && g.turn !== me && !status;
  const legal = useMemo(() => (status ? [] : g.moves()), [g, status, sans.length, startFen]); // eslint-disable-line react-hooks/exhaustive-deps
  const targets = sel == null ? [] : legal.filter((m) => m.from === sel);
  const last = g.history[g.history.length - 1]?.move;
  const checkSq = g.inCheck() ? g.king(g.turn) : -1;

  useEffect(() => () => worker.current?.terminate(), []);

  const play = useCallback((m: Move) => {
    const san = game.current.play(m);
    setSans((s) => [...s, san]);
    setSel(null);
    setPromo(null);
  }, []);

  // Ask the engine (in a worker) for a move when it is its turn.
  useEffect(() => {
    if (!aiTurn) return;
    const id = ++reqId.current;
    setThinking(true);
    if (!worker.current) worker.current = new Worker(new URL("./_games-sc/chess.worker.ts", import.meta.url));
    const w = worker.current;
    const onMsg = (e: MessageEvent<{ id: number; move: { from: number; to: number; promo: number } | null }>) => {
      if (e.data.id !== reqId.current) return;
      setThinking(false);
      const mv = e.data.move && game.current.moves().find((x) => x.from === e.data.move!.from && x.to === e.data.move!.to && x.promo === e.data.move!.promo);
      if (mv) play(mv);
    };
    w.addEventListener("message", onMsg);
    // A short pause so the reply does not feel instant.
    const tm = setTimeout(() => w.postMessage({ id, fen: game.current.fen(), level: Number(level) }), 250);
    return () => {
      clearTimeout(tm);
      w.removeEventListener("message", onMsg);
    };
  }, [aiTurn, sans.length, level, play]);

  const reset = (fen = startFen, asSide = side) => {
    reqId.current++;
    setThinking(false);
    game.current = new Chess(fen);
    setSans([]);
    setSel(null);
    setPromo(null);
    setFlipped(asSide === "b");
    refresh();
  };

  const clickSquare = (s: number) => {
    if (status || aiTurn || promo) return;
    setCursor(s);
    const v = g.board[s];
    if (sel != null) {
      const cands = targets.filter((m) => m.to === s);
      if (cands.length > 1) return setPromo({ from: sel, to: s });
      if (cands.length === 1) return play(cands[0]);
    }
    if (v && Math.sign(v) === g.turn && (opp === "friend" || g.turn === me)) setSel(s === sel ? null : s);
    else setSel(null);
  };

  const undo = () => {
    reqId.current++;
    setThinking(false);
    // Against the computer, take back your move and its reply.
    const n = opp === "ai" ? (g.turn === me ? 2 : 1) : 1;
    for (let i = 0; i < n && g.history.length; i++) g.undoPlay();
    setSans((s) => s.slice(0, g.history.length));
    setSel(null);
    setPromo(null);
    refresh();
  };

  const loadFen = () => {
    const test = new Chess();
    if (!test.load(fenText)) return setFenErr(t.badFen);
    setFenErr(null);
    setStartFen(fenText.trim());
    reset(fenText.trim());
  };

  const pgn = useMemo(() => {
    const parts: string[] = [];
    const firstBlack = startFen.split(" ")[1] === "b";
    let num = Number(startFen.split(" ")[5] ?? 1) || 1;
    sans.forEach((s, i) => {
      const white = firstBlack ? i % 2 === 1 : i % 2 === 0;
      if (white) parts.push(`${num}. ${s}`);
      else {
        if (i === 0) parts.push(`${num}... ${s}`);
        else parts.push(s);
        num++;
      }
    });
    const result = status === "checkmate" ? (g.turn > 0 ? "0-1" : "1-0") : status ? "1/2-1/2" : "*";
    const head = startFen !== START ? `[SetUp "1"]\n[FEN "${startFen}"]\n` : "";
    return `${head}[Result "${result}"]\n\n${parts.join(" ")} ${result}`.trim();
  }, [sans, startFen, status, g.turn]);

  // Material captured, worked out from what is left on the board versus a full set.
  const material = useMemo(() => {
    const full: Record<number, number> = { [P]: 8, [N]: 2, [B]: 2, [R]: 2, [Q]: 1 };
    const count = (sign: number) => {
      const left: Record<number, number> = { [P]: 0, [N]: 0, [B]: 0, [R]: 0, [Q]: 0 };
      for (let s = 0; s < 128; s++) if (!(s & 0x88) && Math.sign(g.board[s]) === sign && Math.abs(g.board[s]) !== K) left[Math.abs(g.board[s])]++;
      return left;
    };
    const w = count(1), b = count(-1);
    const lost = (left: Record<number, number>) => [Q, R, B, N, P].flatMap((p) => Array(Math.max(0, full[p] - left[p])).fill(p));
    const score = (left: Record<number, number>) => [P, N, B, R, Q].reduce((s, p) => s + left[p] * VALUE[p], 0);
    return { whiteLost: lost(w), blackLost: lost(b), diff: score(w) - score(b) };
  }, [g.board, sans.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const ranks = flipped ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

  const onKey = (e: React.KeyboardEvent) => {
    const r = cursor >> 4, f = cursor & 7;
    const dr = flipped ? -1 : 1, df = flipped ? -1 : 1;
    let nr = r, nf = f;
    if (e.key === "ArrowUp") nr = r + dr;
    else if (e.key === "ArrowDown") nr = r - dr;
    else if (e.key === "ArrowRight") nf = f + df;
    else if (e.key === "ArrowLeft") nf = f - df;
    else if (e.key === "Enter" || e.key === " ") return e.preventDefault(), clickSquare(cursor);
    else if (e.key === "Escape") return setSel(null);
    else return;
    e.preventDefault();
    if (nr < 0 || nr > 7 || nf < 0 || nf > 7) return;
    const n = nr * 16 + nf;
    setCursor(n);
    boardRef.current?.querySelector<HTMLElement>(`[data-sq="${n}"]`)?.focus();
  };

  const pieceName = (v: number) => fmt(t.pieceName, { colour: v > 0 ? t.white : t.black, piece: t[PIECE_KEY[Math.abs(v)]] });
  const statusText =
    status === "checkmate" ? fmt(t.checkmate, { who: g.turn > 0 ? t.black : t.white })
    : status === "stalemate" ? t.stalemate
    : status === "fifty" ? t.fifty
    : status === "repetition" ? t.repetition
    : status === "material" ? t.insufficient
    : thinking ? t.thinking
    : fmt(g.inCheck() ? t.toMoveCheck : t.toMove, { who: g.turn > 0 ? t.white : t.black });

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={opp} onChange={(v) => { setOpp(v); reset(startFen, side); }} label={t.opponent} showLabel options={[{ value: "ai", label: t.computer }, { value: "friend", label: t.friend }]} />
        {opp === "ai" && (
          <>
            <Segmented value={side} onChange={(v) => { setSide(v); reset(startFen, v); }} label={t.playAs} showLabel options={[{ value: "w", label: t.white }, { value: "b", label: t.black }]} />
            <div className="w-44">
              <Select label={t.strength} value={level} onChange={setLevel} options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: t[`level${n}`] }))} />
            </div>
          </>
        )}
      </Controls>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,34rem)_1fr]">
        <div className="space-y-2">
          <Banner tone={status === "checkmate" ? (opp === "ai" && g.turn === me ? "lose" : "win") : "info"}>{statusText}</Banner>
          <div className="flex min-h-6 flex-wrap items-center gap-0.5 text-lg" aria-label={t.capturedByBlack}>
            {material.whiteLost.map((p, i) => <PieceGlyph key={i} v={p} />)}
            {material.diff < 0 && <span className="ms-1 text-xs text-text-tertiary">+{-material.diff}</span>}
          </div>
          {/* Square board that always fits: capped by the column width and by 70% of the viewport height, rows and
              columns are minmax(0,1fr) so a tall glyph can never stretch a rank, and glyphs scale with the board
              (container query units), not the viewport. */}
          <div className="relative mx-auto aspect-square w-full max-w-[min(100%,70vh)] @container">
            <div ref={boardRef} dir="ltr" role="grid" aria-label={t.board} onKeyDown={onKey} className="grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-lg border border-border shadow-card">
              {ranks.map((r) =>
                files.map((f) => {
                  const s = r * 16 + f;
                  const v = g.board[s];
                  const dark = (r + f) % 2 === 0;
                  const target = targets.find((m) => m.to === s);
                  const isLast = last && (last.from === s || last.to === s);
                  return (
                    <button
                      key={s}
                      type="button"
                      data-sq={s}
                      role="gridcell"
                      tabIndex={s === cursor ? 0 : -1}
                      onClick={() => clickSquare(s)}
                      aria-label={`${sqName(s)}${v ? ", " + pieceName(v) : ""}${target ? ", " + t.canMoveHere : ""}`}
                      aria-selected={sel === s}
                      className="relative grid min-h-0 min-w-0 place-items-center overflow-hidden focus:outline-none focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-(--sq-focus)"
                      style={{
                        backgroundColor: checkSq === s ? BOARD.check : sel === s ? BOARD.selected : isLast ? (dark ? BOARD.lastDark : BOARD.lastLight) : dark ? BOARD.dark : BOARD.light,
                        ["--sq-focus" as string]: BOARD.focus,
                      }}
                    >
                      {v !== 0 && <PieceGlyph v={v} className="text-[length:9.5cqw]" />}
                      {target && (v ? <span className="absolute inset-0.5 rounded-full border-4 border-black/25" /> : <span className="absolute h-1/4 w-1/4 rounded-full bg-black/25" />)}
                      {f === files[0] && <span className="absolute start-0.5 top-0 text-[10px] font-semibold" style={{ color: dark ? BOARD.light : BOARD.dark }}>{r + 1}</span>}
                      {r === ranks[7] && <span className="absolute bottom-0 end-1 text-[10px] font-semibold" style={{ color: dark ? BOARD.light : BOARD.dark }}>{String.fromCharCode(97 + f)}</span>}
                    </button>
                  );
                }),
              )}
            </div>
            {promo && (
              <div className="absolute inset-0 grid place-items-center rounded-lg bg-black/40" role="dialog" aria-label={t.promoteTo}>
                <div className="panel flex gap-2">
                  {[Q, R, B, N].map((p) => (
                    <Button key={p} variant="secondary" size="lg" aria-label={t[PIECE_KEY[p]]} onClick={() => { const m = targets.find((x) => x.to === promo.to && Math.abs(x.promo) === p); if (m) play(m); }}>
                      <PieceGlyph v={p * g.turn} className="text-3xl" />
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="flex min-h-6 flex-wrap items-center gap-0.5 text-lg" aria-label={t.capturedByWhite}>
            {material.blackLost.map((p, i) => <PieceGlyph key={i} v={-p} />)}
            {material.diff > 0 && <span className="ms-1 text-xs text-text-tertiary">+{material.diff}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => reset()} className="gap-1.5">
              <RefreshCw size={15} aria-hidden="true" />
              {t.newGame}
            </Button>
            <Button variant="secondary" onClick={undo} disabled={!g.history.length} className="gap-1.5">
              <Undo2 size={15} aria-hidden="true" />
              {t.undo}
            </Button>
            <Button variant="secondary" onClick={() => setFlipped((f) => !f)} className="gap-1.5">
              <ArrowUpDown size={15} aria-hidden="true" />
              {t.flip}
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          <div className="panel">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-text-primary">{t.moves}</h3>
              <CopyButton text={pgn} c={c} label={t.copyPgn} />
            </div>
            <ol dir="ltr" className="grid max-h-72 grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-0.5 overflow-auto font-mono text-sm text-text-primary">
              {Array.from({ length: Math.ceil(sans.length / 2) }, (_, i) => (
                <li key={i} className="contents">
                  <span className="text-text-tertiary">{i + 1}.</span>
                  <span>{sans[i * 2]}</span>
                  <span>{sans[i * 2 + 1] ?? ""}</span>
                </li>
              ))}
            </ol>
            {!sans.length && <EmptyState bare compact icon={null} title={t.noMoves} className="py-4" />}
          </div>
          <div className="panel space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-text-primary">FEN</span>
              <CopyButton text={g.fen()} c={c} />
            </div>
            <p dir="ltr" className="break-all font-mono text-xs text-text-secondary">{g.fen()}</p>
            <Input label={t.loadFen} value={fenText} onChange={(e) => setFenText(e.target.value)} dir="ltr" className="font-mono" placeholder={START} />
            <ErrorText msg={fenErr} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={loadFen} disabled={!fenText.trim()}>{t.loadPosition}</Button>
              {startFen !== START && <Button size="sm" variant="ghost" onClick={() => { setStartFen(START); reset(START); }}>{t.standardStart}</Button>}
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.help}</p>
        </div>
      </div>
    </div>
  );
}
