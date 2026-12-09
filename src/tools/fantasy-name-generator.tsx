"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Check as CheckIcon, Copy, Download, Link, Lock, Shuffle, Star, Trash2, Unlock } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, ChipGroup, Controls, CopyButton, MoreOptions, Panel, PaneHeader, Segmented, copyText, download, fmt, useUrlState, type ToolProps } from "./kit";
import { CULTURE_IDS, GUILD_TYPES, SAMPLE_TRAINING, makeNames, trainMarkov, trainingWords, type Gender, type GuildType, type NameKind, type NameLength } from "./_kit-calc/names";
import { newSeed } from "./_kit-calc/rng";

const KINDS: NameKind[] = ["character", "place", "tavern", "ship", "guild"];
const GENDERS: Gender[] = ["any", "m", "f", "n"];
const LENGTHS: NameLength[] = ["short", "medium", "long"];
const FAV_KEY = "nifkit:fantasy-names:favs";
const DEFAULT_SEED = "ember";

function loadFavs(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 500) : [];
  } catch {
    return [];
  }
}

export default function FantasyNameGenerator({ t, c }: ToolProps) {
  const [kind, setKind] = useState<NameKind>("character");
  const [culture, setCulture] = useState("elvish");
  const [gender, setGender] = useState<Gender>("any");
  const [length, setLength] = useState<NameLength>("medium");
  const [surname, setSurname] = useState(true);
  const [guildType, setGuildType] = useState<GuildType>("any");
  const [count, setCount] = useState<number | null>(12);
  const [seed, setSeed] = useState(DEFAULT_SEED);
  const [training, setTraining] = useState(SAMPLE_TRAINING);
  const [order, setOrder] = useState("2");
  const [locked, setLocked] = useState<Record<number, string>>({});
  const [favs, setFavs] = useState<string[]>([]);
  const [flash, setFlash] = useState("");
  const urlSeedSeen = useRef(false);

  const ready = useUrlState({
    k: { value: kind, set: (v) => KINDS.includes(v as NameKind) && setKind(v as NameKind), default: "character" },
    s: { value: culture, set: (v) => (CULTURE_IDS.includes(v) || v === "custom") && setCulture(v), default: "elvish" },
    g: { value: gender, set: (v) => GENDERS.includes(v as Gender) && setGender(v as Gender), default: "any" },
    len: { value: length, set: (v) => LENGTHS.includes(v as NameLength) && setLength(v as NameLength), default: "medium" },
    sur: { value: surname, set: setSurname, default: true },
    gt: { value: guildType, set: (v) => GUILD_TYPES.includes(v as GuildType) && setGuildType(v as GuildType), default: "any" },
    n: { value: count ?? 12, set: (v) => setCount(Math.max(1, Math.min(60, Math.round(v)))), default: 12 },
    seed: {
      value: seed,
      set: (v) => {
        urlSeedSeen.current = true;
        setSeed(v.slice(0, 40));
      },
      sticky: true,
      maxLen: 40,
    },
  });

  // A fresh seed for each visit, unless the link carried one.
  useEffect(() => {
    if (ready && !urlSeedSeen.current && seed === DEFAULT_SEED) setSeed(newSeed());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => setFavs(loadFavs()), []);
  const saveFavs = (next: string[]) => {
    setFavs(next);
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(next));
    } catch {
      /* private mode: favourites last for this visit only */
    }
  };

  const words = useMemo(() => (culture === "custom" ? trainingWords(training) : []), [culture, training]);
  const markov = useMemo(() => (culture === "custom" && words.length >= 3 ? trainMarkov(words, Number(order)) : null), [culture, words, order]);
  const n = Math.max(1, Math.min(60, count ?? 12));

  const names = useMemo(() => {
    const lockArr = Array.from({ length: n }, (_, i) => locked[i] ?? null);
    return makeNames(seed, n, { kind, culture, gender, length, surname, guildType, markov }, lockArr);
  }, [seed, n, kind, culture, gender, length, surname, guildType, markov, locked]);

  const reroll = useCallback(() => setSeed(newSeed()), []);
  const toggleLock = (i: number, name: string) =>
    setLocked((l) => {
      const next = { ...l };
      if (next[i]) delete next[i];
      else next[i] = name;
      return next;
    });
  const toggleFav = (name: string) => saveFavs(favs.includes(name) ? favs.filter((x) => x !== name) : [name, ...favs]);
  const copyOne = (name: string) => {
    copyText(name);
    setFlash(name);
    setTimeout(() => setFlash((x) => (x === name ? "" : x)), 1200);
  };
  const changeKind = (k: NameKind) => {
    setKind(k);
    setLocked({});
  };
  const changeCulture = (v: string) => {
    setCulture(v);
    setLocked({});
  };

  const cultureOptions = [...CULTURE_IDS.map((id) => ({ value: id, label: t[`c_${id}`] ?? id })), { value: "custom", label: t.c_custom }];
  const lockedCount = Object.keys(locked).length;
  const tooFew = culture === "custom" && words.length < 10;

  return (
    <div className="space-y-4">
      <ChipGroup label={t.kind} options={KINDS.map((k) => ({ value: k, label: t[`k_${k}`] }))} value={kind} onChange={changeKind} />
      <Controls>
        <Select label={t.style} value={culture} onChange={changeCulture} options={cultureOptions} containerClassName="w-56 max-sm:w-full" />
        {kind === "character" && culture !== "custom" && <Segmented label={t.gender} showLabel value={gender} onChange={setGender} options={GENDERS.map((g) => ({ value: g, label: t[`g_${g}`] }))} />}
        {kind === "guild" && culture !== "custom" && (
          <Select label={t.guildType} value={guildType} onChange={(v) => setGuildType(v as GuildType)} options={GUILD_TYPES.map((g) => ({ value: g, label: t[`gt_${g}`] }))} containerClassName="w-48 max-sm:w-full" />
        )}
        <Button variant="primary" className="gap-1.5" onClick={reroll} aria-keyshortcuts="Alt+N">
          <Shuffle size={15} aria-hidden="true" />
          {lockedCount ? t.rerollUnlocked : t.newNames}
        </Button>
      </Controls>

      {culture === "custom" && (
        <Panel className="space-y-3">
          <Textarea label={t.trainLabel} value={training} onChange={(e) => setTraining(e.target.value)} rows={5} dir="auto" placeholder={t.trainPh} />
          <div className="flex flex-wrap items-end gap-4">
            <Select
              label={t.order}
              value={order}
              onChange={setOrder}
              options={["2", "3", "4"].map((o) => ({ value: o, label: t[`order${o}`] }))}
              containerClassName="w-60 max-sm:w-full"
            />
            <p className="pb-2 text-xs text-text-tertiary">{fmt(t.trainedOn, { n: words.length })}</p>
            <Button variant="ghost" size="sm" onClick={() => setTraining(SAMPLE_TRAINING)}>
              {t.sampleNames}
            </Button>
          </div>
          {tooFew && <p className="text-sm text-semantic-warning">{t.tooFew}</p>}
        </Panel>
      )}

      <MoreOptions c={c}>
        {culture !== "custom" && <Segmented label={t.length} showLabel value={length} onChange={setLength} options={LENGTHS.map((l) => ({ value: l, label: t[`len_${l}`] }))} />}
        {kind === "character" && <Check label={t.surname} v={surname} set={setSurname} />}
        <div className="w-32">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={60} />
        </div>
        <div className="w-44">
          <Input label={t.seed} value={seed} onChange={(e) => setSeed(e.target.value.slice(0, 40) || DEFAULT_SEED)} dir="ltr" spellCheck={false} />
        </div>
      </MoreOptions>

      <Panel>
        <PaneHeader label={fmt(t.listTitle, { n: names.length })}>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={names.join("\n")} c={c} label={t.copyAll} />
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => download(names.join("\n") + "\n", `fantasy-${kind}-names.txt`)}>
              <Download size={14} aria-hidden="true" />
              {c.download}
            </Button>
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => copyOne(window.location.href)}>
              {flash.startsWith("http") ? <CheckIcon size={14} className="text-semantic-success" aria-hidden="true" /> : <Link size={14} aria-hidden="true" />}
              {flash.startsWith("http") ? c.copied : t.copyLink}
            </Button>
          </div>
        </PaneHeader>
        {names.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-tertiary">{culture === "custom" ? t.emptyCustom : t.empty}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-live="polite">
            {names.map((name, i) => {
              const isLocked = !!locked[i];
              const isFav = favs.includes(name);
              return (
                <li key={`${i}-${name}`} className={cn("flex items-center gap-1 rounded-xl border bg-surface-section ps-3 pe-1 transition-colors", isLocked ? "border-brand-primary" : "border-border")}>
                  <button
                    type="button"
                    onClick={() => copyOne(name)}
                    className="flex min-h-10 min-w-0 flex-1 items-center gap-2 py-2 text-start focus-visible:shadow-focus focus-visible:outline-none"
                    aria-label={fmt(t.copyOne, { name })}
                  >
                    <span className="min-w-0 flex-1 font-medium break-words text-text-primary" dir="auto">
                      {name}
                    </span>
                    {flash === name ? <CheckIcon size={15} className="shrink-0 text-semantic-success" aria-hidden="true" /> : <Copy size={14} className="shrink-0 text-text-muted" aria-hidden="true" />}
                  </button>
                  <IconButton label={isLocked ? fmt(t.unlock, { name }) : fmt(t.lock, { name })} active={isLocked} onClick={() => toggleLock(i, name)}>
                    {isLocked ? <Lock className="text-brand-primary" /> : <Unlock />}
                  </IconButton>
                  <IconButton label={isFav ? fmt(t.unfav, { name }) : fmt(t.fav, { name })} active={isFav} onClick={() => toggleFav(name)}>
                    <Star className={isFav ? "fill-current text-semantic-warning" : undefined} />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-text-tertiary">{t.tip}</p>
      </Panel>

      {favs.length > 0 && (
        <Panel>
          <PaneHeader label={fmt(t.favTitle, { n: favs.length })}>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={favs.join("\n")} c={c} label={t.copyAll} />
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => download("name\n" + favs.map((f) => `"${f.replace(/"/g, '""')}"`).join("\n") + "\n", "favourite-names.csv", "text/csv;charset=utf-8")}>
                <Download size={14} aria-hidden="true" />
                CSV
              </Button>
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => saveFavs([])}>
                <Trash2 size={14} aria-hidden="true" />
                {c.clear}
              </Button>
            </div>
          </PaneHeader>
          <ul className="flex flex-wrap gap-2">
            {favs.map((f) => (
              <li key={f} className="flex items-center gap-1 rounded-full border border-border bg-surface-card ps-3 pe-1 text-sm">
                <span dir="auto" className="text-text-primary">
                  {f}
                </span>
                <IconButton size="sm" label={fmt(t.unfav, { name: f })} onClick={() => toggleFav(f)}>
                  <Star className="fill-current text-semantic-warning" />
                </IconButton>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-text-tertiary">{t.favNote}</p>
        </Panel>
      )}
      <ShortcutN onPress={reroll} />
    </div>
  );
}

/** Alt+N rolls new names from anywhere on the page (not while typing). */
function ShortcutN({ onPress }: { onPress: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!e.altKey || e.code !== "KeyN") return;
      e.preventDefault();
      onPress();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onPress]);
  return null;
}
