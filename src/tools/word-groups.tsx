"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RefreshCw, Shuffle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, ErrorText, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { buildPuzzle, parseGroups, type Puzzle } from "./_games-sc/groups";
import { dayNumber, hashSeed, randInt, seeded, shuffle, todayKey } from "./_games-sc/rng";
import { Banner, load, save, useSaved } from "./_games-sc/ui";

const MAX_MISTAKES = 4;
// Group colours are game data (the four difficulty tiers), not UI chrome.
const TONES = [
  { backgroundColor: "#f9df6d", color: "#3b2f00" },
  { backgroundColor: "#a0c35a", color: "#1f2b00" },
  { backgroundColor: "#b0c4ef", color: "#0b1d45" },
  { backgroundColor: "#ba81c5", color: "#2c0b33" },
] as const;

type Mode = "daily" | "random" | "custom";

export default function WordGroups({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("daily");
  const [puzzle, setPuzzle] = useState<Puzzle>(() => buildPuzzle(seeded(hashSeed("word-groups:" + todayKey()))));
  const [tiles, setTiles] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [solved, setSolved] = useState<number[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [tried, setTried] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [customText, setCustomText] = useState("Planets: MARS, VENUS, SATURN, JUPITER\nChess pieces: KING, QUEEN, ROOK, PAWN\nTrees: OAK, MAPLE, BIRCH, WILLOW\nDances: TANGO, SALSA, WALTZ, SAMBA");
  const [customErr, setCustomErr] = useState<string | null>(null);
  const [stats, setStats] = useSaved("word-groups:stats", { played: 0, won: 0, perfect: 0 });
  const [counted, setCounted] = useState(false);
  const [history, setHistory] = useState<number[][]>([]);

  const start = (p: Puzzle, restore?: { solved: number[]; mistakes: number; history: number[][] }) => {
    setPuzzle(p);
    const remaining = p.groups.flatMap((g, gi) => (restore?.solved.includes(gi) ? [] : g.words));
    setTiles(shuffle(remaining));
    setSelected([]);
    setSolved(restore?.solved ?? []);
    setMistakes(restore?.mistakes ?? 0);
    setHistory(restore?.history ?? []);
    setTried([]);
    setMsg(null);
    setCounted(!!restore && (restore.solved.length === 4 || restore.mistakes >= MAX_MISTAKES));
  };

  useEffect(() => {
    if (mode === "daily") {
      const d = todayKey();
      const saved = load<{ date: string; solved: number[]; mistakes: number; history: number[][] } | null>("word-groups:daily", null);
      start(buildPuzzle(seeded(hashSeed("word-groups:" + d))), saved?.date === d ? saved : undefined);
    } else if (mode === "random") start(buildPuzzle(randInt));
    else {
      const g = parseGroups(customText);
      if (g) start({ groups: g });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const won = solved.length === 4;
  const lost = mistakes >= MAX_MISTAKES && !won;
  const over = won || lost;

  const persist = (next: { solved: number[]; mistakes: number; history: number[][] }) => {
    if (mode === "daily") save("word-groups:daily", { date: todayKey(), ...next });
  };

  useEffect(() => {
    if (!over || counted) return;
    setCounted(true);
    setStats((s) => ({ played: s.played + 1, won: s.won + (won ? 1 : 0), perfect: s.perfect + (won && mistakes === 0 ? 1 : 0) }));
  }, [over, counted, won, mistakes, setStats]);

  // On a loss, lay out the remaining groups.
  const shownGroups = lost ? [...solved, ...[0, 1, 2, 3].filter((g) => !solved.includes(g))] : solved;
  const groupOf = (w: string) => puzzle.groups.findIndex((g) => g.words.includes(w));

  const toggle = (w: string) => {
    if (over) return;
    setMsg(null);
    setSelected((s) => (s.includes(w) ? s.filter((x) => x !== w) : s.length < 4 ? [...s, w] : s));
  };

  const submit = () => {
    if (selected.length !== 4 || over) return;
    const key = [...selected].sort().join("|");
    if (tried.includes(key)) return setMsg(t.alreadyTried);
    setTried((x) => [...x, key]);
    const gs = selected.map(groupOf);
    const nextHistory = [...history, gs];
    setHistory(nextHistory);
    const g = gs[0];
    if (gs.every((x) => x === g)) {
      const nextSolved = [...solved, g];
      setSolved(nextSolved);
      persist({ solved: nextSolved, mistakes, history: nextHistory });
      setTiles((ts) => ts.filter((w) => !selected.includes(w)));
      setSelected([]);
      setMsg(null);
      return;
    }
    const counts = gs.reduce<Record<number, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});
    setMsg(Math.max(...Object.values(counts)) === 3 ? t.oneAway : t.notGroup);
    setMistakes(mistakes + 1);
    persist({ solved, mistakes: mistakes + 1, history: nextHistory });
  };

  const shareText = useMemo(() => {
    const head = mode === "daily" ? fmt(t.shareHead, { n: dayNumber() }) : t.shareHeadFree;
    return `${head}\n${history.map((row) => row.map((g) => "ABCD"[g]).join("")).join("\n")}`;
  }, [history, mode, t]);

  const buildCustom = () => {
    const g = parseGroups(customText);
    if (!g) return setCustomErr(t.customInvalid);
    setCustomErr(null);
    start({ groups: g });
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={mode} onChange={setMode} label={t.mode} showLabel options={[{ value: "daily", label: fmt(t.daily, { n: dayNumber() }) }, { value: "random", label: t.random }, { value: "custom", label: t.custom }]} />
        {mode === "random" && (
          <Button variant="secondary" onClick={() => start(buildPuzzle(randInt))} className="gap-1.5">
            <RefreshCw size={15} aria-hidden="true" />
            {t.newPuzzle}
          </Button>
        )}
      </Controls>

      {mode === "custom" && (
        <div className="panel space-y-2">
          <label htmlFor="wg-custom" className="label">{t.customLabel}</label>
          <textarea id="wg-custom" className="code-field min-h-28" dir="auto" value={customText} onChange={(e) => setCustomText(e.target.value)} spellCheck={false} />
          <p className="text-xs text-text-tertiary">{t.customHint}</p>
          <Button variant="primary" onClick={buildCustom}>{t.buildCustom}</Button>
          <ErrorText msg={customErr} />
        </div>
      )}

      <div className="mx-auto max-w-xl space-y-2">
        {shownGroups.map((gi) => (
          <div key={gi} className="rounded-xl px-4 py-3 text-center" style={TONES[gi]}>
            <p className="text-sm font-bold uppercase tracking-wide">{puzzle.groups[gi].name || fmt(t.groupN, { n: gi + 1 })}</p>
            <p className="text-sm">{puzzle.groups[gi].words.join(", ")}</p>
          </div>
        ))}
        {!lost && (
          <div className="grid grid-cols-4 gap-2" role="group" aria-label={t.board}>
            {tiles.map((w) => {
              const on = selected.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => toggle(w)}
                  aria-pressed={on}
                  className={cn(
                    "flex h-16 items-center justify-center rounded-xl px-1 text-center font-bold uppercase leading-tight [overflow-wrap:anywhere] focus-visible:shadow-focus focus-visible:outline-none sm:h-20",
                    w.length > 8 ? "text-[11px] sm:text-sm" : "text-xs sm:text-base",
                    on ? "bg-text-primary text-surface-card" : "bg-surface-section text-text-primary hover:bg-surface-elevated",
                  )}
                >
                  {w}
                </button>
              );
            })}
          </div>
        )}

        {!over && (
          <>
            <div className="flex items-center justify-center gap-2 text-sm text-text-secondary">
              {t.mistakesLeft}
              <span className="flex gap-1" aria-label={fmt(t.mistakesLeftN, { n: MAX_MISTAKES - mistakes })}>
                {Array.from({ length: MAX_MISTAKES }, (_, i) => (
                  <span key={i} className={cn("h-3 w-3 rounded-full", i < MAX_MISTAKES - mistakes ? "bg-text-secondary" : "bg-surface-muted")} />
                ))}
              </span>
            </div>
            {msg && <Banner className="text-center">{msg}</Banner>}
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" onClick={() => setTiles((ts) => shuffle(ts))} className="gap-1.5">
                <Shuffle size={15} aria-hidden="true" />
                {t.shuffle}
              </Button>
              <Button variant="secondary" onClick={() => setSelected([])} disabled={!selected.length}>
                {t.deselect}
              </Button>
              <Button variant="primary" onClick={submit} disabled={selected.length !== 4}>
                {t.submit}
              </Button>
            </div>
          </>
        )}
        {over && (
          <>
            <Banner tone={won ? "win" : "lose"} className="text-center">
              {won ? fmt(t.won, { n: mistakes }) : t.lost}
            </Banner>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <pre dir="ltr" className="rounded-lg bg-surface-section px-3 py-2 font-mono text-xs leading-4 text-text-secondary">{shareText}</pre>
              <CopyButton text={shareText} c={c} label={t.share} />
            </div>
          </>
        )}
      </div>

      <Stats className="sm:grid-cols-3 lg:grid-cols-3">
        <Stat label={t.played} value={stats.played} />
        <Stat label={t.winRate} value={`${stats.played ? Math.round((stats.won / stats.played) * 100) : 0}%`} />
        <Stat label={t.perfect} value={stats.perfect} />
      </Stats>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
