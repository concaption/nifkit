"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check as CheckIcon, Shuffle } from "@/components/icons";
import { Controls, CopyButton, fmt, type ToolProps } from "./kit";
import { randInt } from "./_random/rng";
import { useSaved } from "./_life-sc/store";

type Idea = { min: number; max: number; moods: string; places: string; text: string; i: number };
const MOODS = ["any", "e", "r", "c", "s", "p", "l"] as const;
const PLACES = ["any", "h", "o", "w"] as const;

/** Lines look like "15-60|rc|h|Idea text": minutes it fits, mood letters, place letters (a = anywhere). */
function parseIdeas(raw: string | undefined): Idea[] {
  return (raw ?? "")
    .split("\n")
    .map((l, i) => {
      const [mins, moods, places, ...rest] = l.split("|");
      const [a, b] = (mins ?? "").split("-").map(Number);
      return { min: a || 5, max: b || a || 600, moods: moods ?? "", places: places ?? "a", text: rest.join("|").trim(), i };
    })
    .filter((x) => x.text);
}

export default function FreeTimeIdeas({ t, c }: ToolProps) {
  const ideas = useMemo(() => parseIdeas(t.ideas), [t.ideas]);
  const [mins, setMins] = useState(30);
  const [mood, setMood] = useState<string>("any");
  const [place, setPlace] = useState<string>("any");
  const [pick, setPick] = useState<Idea | null>(null);
  const [done, setDone] = useSaved<number[]>("free-time-done", []);

  const fits = useMemo(
    () =>
      ideas.filter(
        (x) => x.min <= mins && (mood === "any" || x.moods.includes(mood)) && (place === "any" || x.places.includes(place) || x.places.includes("a")),
      ),
    [ideas, mins, mood, place],
  );
  const roll = () => {
    if (!fits.length) return setPick(null);
    // Prefer ideas not marked done and not the current one.
    const fresh = fits.filter((x) => !done.includes(x.i) && x !== pick);
    const pool = fresh.length ? fresh : fits.filter((x) => x !== pick).length ? fits.filter((x) => x !== pick) : fits;
    setPick(pool[randInt(pool.length)]);
  };

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-72">
          <Slider label={t.time} min={5} max={240} step={5} value={mins} onChange={setMins} formatValue={(v) => (v >= 60 ? fmt(t.hm, { h: Math.floor(v / 60), m: v % 60 }) : fmt(t.m, { m: v }))} />
        </div>
        <Select label={t.mood} value={mood} onChange={setMood} containerClassName="w-full sm:w-52" options={MOODS.map((m) => ({ value: m, label: t[`mood_${m}`] }))} />
        <Select label={t.place} value={place} onChange={setPlace} containerClassName="w-full sm:w-52" options={PLACES.map((p) => ({ value: p, label: t[`place_${p}`] }))} />
        <Button variant="primary" className="gap-1.5" onClick={roll}>
          <Shuffle size={16} aria-hidden="true" />
          {pick ? t.another : t.suggest}
        </Button>
      </Controls>
      <p className="text-xs text-text-tertiary" aria-live="polite">
        {fmt(t.matching, { n: fits.length })}
      </p>
      {pick ? (
        <div aria-live="polite" className="rounded-2xl border border-brand-primary/30 bg-brand-primary-light/40 px-5 py-8 text-center shadow-xs sm:px-8 sm:py-10">
          <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-secondary">{fmt(t.fits, { m: pick.min })}</div>
          <div className="text-balance text-xl font-semibold leading-8 text-text-primary sm:text-2xl sm:leading-9" dir="auto">
            {pick.text}
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button size="sm" variant={done.includes(pick.i) ? "primary" : "secondary"} className="gap-1.5" onClick={() => setDone((d) => (d.includes(pick.i) ? d.filter((x) => x !== pick.i) : [...d, pick.i]))}>
              <CheckIcon size={15} aria-hidden="true" />
              {done.includes(pick.i) ? t.doneYes : t.done}
            </Button>
            <CopyButton text={pick.text} c={c} />
          </div>
        </div>
      ) : (
        <p className="text-sm text-text-tertiary">{fits.length ? t.start : t.noMatch}</p>
      )}
      {done.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-tertiary">
          <span>{fmt(t.doneCount, { n: done.length })}</span>
          <Button size="sm" variant="ghost" onClick={() => setDone([])}>
            {t.resetDone}
          </Button>
        </div>
      )}
    </div>
  );
}
