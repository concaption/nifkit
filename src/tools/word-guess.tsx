"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ArrowLeft, Check as CheckIcon, RefreshCw } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, CopyButton, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import ANSWERS from "./_games-sc/answers5";
import { dayNumber, hashSeed, randInt, seeded, todayKey } from "./_games-sc/rng";
import { Banner, load, save, useSaved } from "./_games-sc/ui";

type Mark = "hit" | "near" | "miss";
const ROWS = 6;
const LEN = 5;
const KEYS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

/** Standard scoring: exact letters first, then present letters limited by remaining counts. */
function score(guess: string, answer: string): Mark[] {
  const out: Mark[] = Array(LEN).fill("miss");
  const left: Record<string, number> = {};
  for (let i = 0; i < LEN; i++) {
    if (guess[i] === answer[i]) out[i] = "hit";
    else left[answer[i]] = (left[answer[i]] ?? 0) + 1;
  }
  for (let i = 0; i < LEN; i++) {
    if (out[i] === "hit") continue;
    if (left[guess[i]]) {
      out[i] = "near";
      left[guess[i]]--;
    }
  }
  return out;
}

let validSet: Set<string> | null = null;
async function loadValid() {
  if (validSet) return validSet;
  const packed = (await import("./_games-sc/valid5")).default;
  const s = new Set<string>(ANSWERS);
  for (let i = 0; i < packed.length; i += LEN) s.add(packed.slice(i, i + LEN));
  validSet = s;
  return s;
}

function dailyAnswer(date: string) {
  // Seeded shuffle position per day so consecutive days are not alphabetical neighbours.
  const r = seeded(hashSeed("word-guess:" + date));
  return ANSWERS[r(ANSWERS.length)];
}

type Stats = { played: number; won: number; streak: number; best: number; dist: number[] };
const EMPTY: Stats = { played: 0, won: 0, streak: 0, best: 0, dist: [0, 0, 0, 0, 0, 0] };

const TILE: Record<Mark, string> = {
  hit: "border-transparent bg-semantic-success text-white",
  near: "border-transparent bg-semantic-warning text-white",
  miss: "border-transparent bg-text-muted text-surface-card",
};

export default function WordGuess({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"daily" | "free">("daily");
  const [hard, setHard] = useSaved("word-guess:hard", false);
  const [stats, setStats] = useSaved<Stats>("word-guess:stats", EMPTY);
  const [date, setDate] = useState("");
  const [answer, setAnswer] = useState("");
  const [guesses, setGuesses] = useState<string[]>([]);
  const [cur, setCur] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const counted = useRef(false);

  // Start a game for the mode; the daily game resumes from storage.
  const start = useCallback((m: "daily" | "free") => {
    const d = todayKey();
    setDate(d);
    setCur("");
    setMsg(null);
    counted.current = false;
    if (m === "daily") {
      const a = dailyAnswer(d);
      setAnswer(a);
      const saved = load<{ date: string; guesses: string[] } | null>("word-guess:daily", null);
      const g = saved && saved.date === d ? saved.guesses : [];
      setGuesses(g);
      counted.current = g.includes(a) || g.length >= ROWS;
    } else {
      setAnswer(ANSWERS[randInt(ANSWERS.length)]);
      setGuesses([]);
    }
  }, []);
  useEffect(() => start(mode), [mode, start]);

  const won = guesses.includes(answer);
  const over = won || guesses.length >= ROWS;
  const marks = useMemo(() => guesses.map((g) => score(g, answer)), [guesses, answer]);
  const keyState = useMemo(() => {
    const k: Record<string, Mark> = {};
    const rank = { miss: 0, near: 1, hit: 2 };
    guesses.forEach((g, r) => g.split("").forEach((ch, i) => {
      const m = marks[r][i];
      if (!k[ch] || rank[m] > rank[k[ch]]) k[ch] = m;
    }));
    return k;
  }, [guesses, marks]);

  const flash = (m: string) => {
    setMsg(m);
    setShake(true);
    setTimeout(() => setShake(false), 400);
  };

  const submit = useCallback(async () => {
    if (over) return;
    if (cur.length < LEN) return flash(t.tooShort);
    const valid = await loadValid();
    if (!valid.has(cur)) return flash(fmt(t.notWord, { word: cur.toUpperCase() }));
    if (hard && guesses.length) {
      // Hard mode: greens stay in place and yellows must be reused.
      for (let r = 0; r < guesses.length; r++) {
        for (let i = 0; i < LEN; i++) {
          const ch = guesses[r][i];
          if (marks[r][i] === "hit" && cur[i] !== ch) return flash(fmt(t.hardHit, { n: i + 1, letter: ch.toUpperCase() }));
        }
        for (let i = 0; i < LEN; i++) {
          const ch = guesses[r][i];
          if (marks[r][i] === "near" && !cur.includes(ch)) return flash(fmt(t.hardNear, { letter: ch.toUpperCase() }));
        }
      }
    }
    const next = [...guesses, cur];
    setGuesses(next);
    setCur("");
    setMsg(null);
    if (mode === "daily") save("word-guess:daily", { date, guesses: next });
    const done = cur === answer || next.length >= ROWS;
    if (done && !counted.current) {
      counted.current = true;
      const w = cur === answer;
      setStats((s) => {
        const dist = s.dist.slice();
        if (w) dist[next.length - 1]++;
        const streak = w ? s.streak + 1 : 0;
        return { played: s.played + 1, won: s.won + (w ? 1 : 0), streak, best: Math.max(s.best, streak), dist };
      });
    }
  }, [over, cur, hard, guesses, marks, mode, date, answer, t, setStats]);

  const press = useCallback(
    (k: string) => {
      if (over) return;
      if (k === "enter") return void submit();
      if (k === "back") return setCur((s) => s.slice(0, -1));
      if (/^[a-z]$/.test(k)) setCur((s) => (s.length < LEN ? s + k : s));
    },
    [over, submit],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tgt = e.target as HTMLElement | null;
      if (tgt && (tgt.closest("input,textarea,[contenteditable=true]") || (tgt.tagName === "BUTTON" && e.key === "Enter"))) return;
      if (e.key === "Enter") press("enter");
      else if (e.key === "Backspace") press("back");
      else if (/^[a-zA-Z]$/.test(e.key)) press(e.key.toLowerCase());
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  const shareText = useMemo(() => {
    if (!over) return "";
    const head = mode === "daily" ? fmt(t.shareDaily, { n: dayNumber(), score: won ? guesses.length : "X" }) : fmt(t.shareFree, { score: won ? guesses.length : "X" });
    const grid = marks.map((r) => r.map((m) => (m === "hit" ? "G" : m === "near" ? "Y" : "-")).join("")).join("\n");
    return `${head}\n${grid}`;
  }, [over, mode, won, guesses.length, marks, t]);

  const maxDist = Math.max(1, ...stats.dist);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "daily", label: fmt(t.daily, { n: dayNumber() }) }, { value: "free", label: t.unlimited }]} />
        <Check label={t.hardMode} v={hard} set={setHard} disabled={guesses.length > 0 && !over} />
        {mode === "free" && (
          <Button variant="secondary" onClick={() => start("free")} className="gap-1.5">
            <RefreshCw size={15} aria-hidden="true" />
            {t.newWord}
          </Button>
        )}
      </Controls>

      <div className="flex flex-col items-center gap-4">
        <div dir="ltr" role="grid" aria-label={t.board} className="grid gap-1.5" style={{ gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))` }}>
          {Array.from({ length: ROWS }, (_, r) => {
            const word = r < guesses.length ? guesses[r] : r === guesses.length ? cur : "";
            const rowMarks = r < guesses.length ? marks[r] : null;
            return (
              <div key={r} role="row" className={cn("grid grid-cols-5 gap-1.5")}>
                {Array.from({ length: LEN }, (_, i) => {
                  const ch = word[i] ?? "";
                  const m = rowMarks?.[i];
                  return (
                    <div
                      key={i}
                      role="gridcell"
                      aria-label={ch ? `${ch.toUpperCase()}${m ? ", " + t[m] : ""}` : t.empty}
                      className={cn(
                        "grid h-12 w-12 place-items-center rounded-lg border-2 text-xl font-bold uppercase sm:h-14 sm:w-14",
                        m ? TILE[m] : ch ? "border-border-hover bg-surface-card text-text-primary" : "border-border bg-surface-card",
                        !m && r === guesses.length && shake && "border-semantic-error",
                      )}
                    >
                      {ch}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {msg && !over && <Banner>{msg}</Banner>}
        {over && (
          <Banner tone={won ? "win" : "lose"} className="w-full max-w-md text-center">
            {won ? fmt(t.won, { n: guesses.length }) : fmt(t.lost, { word: answer.toUpperCase() })}
            {mode === "daily" && <span className="block text-xs font-normal opacity-80">{t.comeBack}</span>}
          </Banner>
        )}

        <div dir="ltr" className="w-full max-w-lg space-y-1.5" aria-label={t.keyboard}>
          {KEYS.map((row, ri) => (
            <div key={ri} className="flex justify-center gap-1">
              {ri === 2 && (
                <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => press("enter")} className="h-12 min-w-12 rounded-md bg-surface-section px-2 text-xs font-semibold text-text-primary hover:bg-surface-elevated focus-visible:shadow-focus focus-visible:outline-none" aria-label={t.enter}>
                  <CheckIcon size={18} aria-hidden="true" className="mx-auto" />
                </button>
              )}
              {row.split("").map((k) => {
                const s = keyState[k];
                return (
                  <button
                    key={k}
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => press(k)}
                    aria-label={s ? `${k.toUpperCase()}, ${t[s]}` : k.toUpperCase()}
                    className={cn(
                      "h-12 min-w-0 flex-1 rounded-md text-sm font-semibold uppercase focus-visible:shadow-focus focus-visible:outline-none sm:max-w-11",
                      s ? TILE[s] : "bg-surface-section text-text-primary hover:bg-surface-elevated",
                    )}
                  >
                    {k}
                  </button>
                );
              })}
              {ri === 2 && (
                <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => press("back")} className="h-12 min-w-12 rounded-md bg-surface-section px-2 text-text-primary hover:bg-surface-elevated focus-visible:shadow-focus focus-visible:outline-none" aria-label={t.backspace}>
                  <ArrowLeft size={18} aria-hidden="true" className="mx-auto" />
                </button>
              )}
            </div>
          ))}
        </div>

        {over && shareText && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <pre dir="ltr" className="rounded-lg bg-surface-section px-3 py-2 font-mono text-xs leading-4 text-text-secondary">{shareText}</pre>
            <CopyButton text={shareText} c={c} label={t.share} />
          </div>
        )}
      </div>

      <Stats>
        <Stat label={t.played} value={stats.played} />
        <Stat label={t.winRate} value={`${stats.played ? Math.round((stats.won / stats.played) * 100) : 0}%`} />
        <Stat label={t.streak} value={stats.streak} />
        <Stat label={t.bestStreak} value={stats.best} />
      </Stats>
      <div className="panel space-y-1.5">
        <p className="text-sm font-medium text-text-primary">{t.distribution}</p>
        {stats.dist.map((n, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="w-3 text-text-tertiary">{i + 1}</span>
            <div className="h-5 min-w-6 rounded-sm bg-brand-primary px-1.5 text-end font-semibold leading-5 text-brand-on-primary" style={{ width: `${Math.max(6, (n / maxDist) * 100)}%` }}>
              {n}
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-text-tertiary">{t.howTo}</p>
    </div>
  );
}
