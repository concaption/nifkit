"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Eye, EyeOff, RefreshCw } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, ErrorText, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { CATEGORIES } from "./_games-sc/words";
import { pick } from "./_games-sc/rng";
import { Banner, useSaved } from "./_games-sc/ui";

const MAX = 6;
const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

function Gallows({ wrong }: { wrong: number }) {
  const parts = [
    <circle key="h" cx="140" cy="62" r="16" />,
    <line key="b" x1="140" y1="78" x2="140" y2="130" />,
    <line key="la" x1="140" y1="92" x2="118" y2="114" />,
    <line key="ra" x1="140" y1="92" x2="162" y2="114" />,
    <line key="ll" x1="140" y1="130" x2="120" y2="160" />,
    <line key="rl" x1="140" y1="130" x2="160" y2="160" />,
  ];
  return (
    <svg viewBox="0 0 200 190" className="h-44 w-auto text-text-primary" role="img" aria-label={`${wrong} / ${MAX}`}>
      <g fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round">
        <line x1="20" y1="180" x2="110" y2="180" />
        <line x1="50" y1="180" x2="50" y2="20" />
        <line x1="50" y1="20" x2="140" y2="20" />
        <line x1="140" y1="20" x2="140" y2="46" />
        <line x1="50" y1="50" x2="80" y2="20" />
      </g>
      <g fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" className="text-semantic-error">
        {parts.slice(0, wrong)}
      </g>
    </svg>
  );
}

export default function Hangman({ t }: ToolProps) {
  const cats = Object.keys(CATEGORIES);
  const [mode, setMode] = useState<"solo" | "friend">("solo");
  const [cat, setCat] = useState("animals");
  const [word, setWord] = useState(() => pick(CATEGORIES.animals));
  const [guessed, setGuessed] = useState<string[]>([]);
  const [secret, setSecret] = useState("");
  const [hideSecret, setHideSecret] = useState(true);
  const [secretErr, setSecretErr] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [stats, setStats] = useSaved("hangman:stats", { won: 0, lost: 0, streak: 0 });
  const [counted, setCounted] = useState(false);

  const letters = word.toLowerCase().split("");
  const wrong = guessed.filter((g) => !letters.includes(g)).length;
  const won = letters.every((ch) => !/[a-z]/.test(ch) || guessed.includes(ch));
  const lost = wrong >= MAX;
  const over = won || lost;

  const newWord = useCallback((c = cat) => {
    setWord(pick(CATEGORIES[c]));
    setGuessed([]);
    setCounted(false);
  }, [cat]);

  useEffect(() => {
    if (!over || counted || waiting) return;
    setCounted(true);
    setStats((s) => (won ? { won: s.won + 1, lost: s.lost, streak: s.streak + 1 } : { won: s.won, lost: s.lost + 1, streak: 0 }));
  }, [over, counted, won, waiting, setStats]);

  const guess = useCallback(
    (ch: string) => {
      if (over || waiting || guessed.includes(ch)) return;
      setGuessed((g) => [...g, ch]);
    },
    [over, waiting, guessed],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement)?.closest?.("input,textarea,[role=listbox]")) return;
      if (/^[a-zA-Z]$/.test(e.key)) guess(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guess]);

  const startFriend = () => {
    const w = secret.trim().toLowerCase().replace(/\s+/g, " ");
    if (!/^[a-z][a-z \-']{1,29}$/.test(w) || !/[a-z].*[a-z]/.test(w)) return setSecretErr(t.secretInvalid);
    setSecretErr(null);
    setWord(w);
    setGuessed([]);
    setCounted(false);
    setSecret("");
    setWaiting(false);
  };

  const switchMode = (m: "solo" | "friend") => {
    setMode(m);
    if (m === "friend") {
      setWaiting(true);
      setGuessed([]);
    } else {
      setWaiting(false);
      newWord();
    }
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={mode} onChange={switchMode} label={t.mode} showLabel options={[{ value: "solo", label: t.solo }, { value: "friend", label: t.friend }]} />
        {mode === "solo" ? (
          <>
            <div className="w-52">
              <Select label={t.category} value={cat} onChange={(v) => { setCat(v); newWord(v); }} options={cats.map((k) => ({ value: k, label: t[`cat_${k}`] ?? k }))} />
            </div>
            <Button variant="primary" onClick={() => newWord()} className="gap-1.5">
              <RefreshCw size={15} aria-hidden="true" />
              {t.newWord}
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => { setWaiting(true); setGuessed([]); }} className="gap-1.5">
            <RefreshCw size={15} aria-hidden="true" />
            {t.newSecret}
          </Button>
        )}
      </Controls>

      {mode === "friend" && waiting ? (
        <div className="panel max-w-md space-y-3">
          <p className="text-sm text-text-secondary">{t.friendIntro}</p>
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Input
                label={t.secretLabel}
                type={hideSecret ? "password" : "text"}
                value={secret}
                autoComplete="off"
                onChange={(e) => setSecret(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && startFriend()}
                maxLength={30}
              />
            </div>
            <IconButton variant="secondary" onClick={() => setHideSecret((h) => !h)} label={hideSecret ? t.show : t.hide} className="mb-0.5">
              {hideSecret ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
            </IconButton>
          </div>
          <ErrorText msg={secretErr} />
          <Button variant="primary" onClick={startFriend} disabled={!secret.trim()}>
            {t.startRound}
          </Button>
        </div>
      ) : (
        <div className="grid items-center gap-4 md:grid-cols-[auto_1fr]">
          <div className="flex justify-center">
            <Gallows wrong={wrong} />
          </div>
          <div className="space-y-4">
            {mode === "solo" && <p className="text-sm text-text-tertiary">{fmt(t.categoryIs, { cat: t[`cat_${cat}`] ?? cat })}</p>}
            <div dir="ltr" className="flex flex-wrap gap-x-4 gap-y-3" aria-label={t.word}>
              {word.split(" ").map((part, wi) => (
                <div key={wi} className="flex gap-1.5">
                  {part.split("").map((ch, i) => {
                    const show = !/[a-z]/.test(ch) || guessed.includes(ch) || lost;
                    return (
                      <span key={i} className={cn("grid h-11 w-8 place-items-end justify-center border-b-2 border-text-primary pb-1 text-2xl font-bold uppercase", show && lost && !guessed.includes(ch) ? "text-semantic-error" : "text-text-primary")}>
                        {show ? ch : ""}
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
            <span className="sr-only" aria-live="polite">
              {word.split("").map((ch) => (!/[a-z]/.test(ch) || guessed.includes(ch) ? ch : "_")).join(" ")}
            </span>
            <p className="text-sm text-text-secondary">{fmt(t.wrongLeft, { n: MAX - wrong })}</p>
            {over && (
              <Banner tone={won ? "win" : "lose"}>
                {won ? fmt(t.won, { word: word.toUpperCase() }) : fmt(t.lost, { word: word.toUpperCase() })}
              </Banner>
            )}
            <div dir="ltr" className="flex flex-wrap gap-1.5" aria-label={t.keyboard}>
              {LETTERS.map((ch) => {
                const used = guessed.includes(ch);
                const hit = used && letters.includes(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => guess(ch)}
                    disabled={used || over}
                    aria-label={used ? fmt(hit ? t.letterHit : t.letterMiss, { l: ch.toUpperCase() }) : ch.toUpperCase()}
                    className={cn(
                      "h-10 w-10 rounded-lg border text-sm font-semibold uppercase focus-visible:shadow-focus focus-visible:outline-none",
                      !used && "border-border bg-surface-card text-text-primary shadow-xs hover:border-border-hover hover:bg-surface-section disabled:opacity-50",
                      hit && "border-transparent bg-semantic-success text-white",
                      used && !hit && "border-transparent bg-surface-muted text-text-muted line-through",
                    )}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <Stats className="sm:grid-cols-3 lg:grid-cols-3">
        <Stat label={t.wins} value={stats.won} />
        <Stat label={t.losses} value={stats.lost} />
        <Stat label={t.streak} value={stats.streak} />
      </Stats>
    </div>
  );
}
