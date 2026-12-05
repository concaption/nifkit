"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Sparkles, Star } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, Field, MoreOptions, Panel, fmt, type ToolProps } from "./kit";

type Style = "blend" | "affix" | "compound" | "rhyme" | "brandable";
type Vibe = "modern" | "tech" | "playful" | "classic" | "nature" | "luxury";

// Word banks (English brand vocabulary).
const VIBES: Record<Vibe, string[]> = {
  modern: ["spark", "nova", "bloom", "pulse", "shift", "wave", "peak", "bright", "bold", "prime", "loop", "arc", "flux", "vibe", "lumen"],
  tech: ["byte", "cloud", "data", "logic", "pixel", "code", "sync", "stack", "node", "grid", "bit", "core", "quant", "signal", "vector"],
  playful: ["bean", "fizz", "pop", "doodle", "bubble", "jelly", "zoom", "yay", "giggle", "wiggle", "noodle", "bop", "zing", "munch", "hop"],
  classic: ["house", "guild", "works", "partners", "company", "studio", "trust", "hall", "mark", "crown", "standard", "union", "heritage", "royal", "atlas"],
  nature: ["leaf", "river", "stone", "oak", "pine", "fern", "sun", "sky", "moss", "tide", "meadow", "cedar", "willow", "brook", "terra"],
  luxury: ["aurum", "velvet", "noble", "crest", "regal", "lux", "royale", "opal", "ivory", "onyx", "silk", "maison", "elite", "gilded", "sable"],
};
const PREFIXES = ["get", "go", "try", "my", "use", "hey", "the", "join", "meet", "be", "on", "pro", "neo", "true", "all"];
const SUFFIXES = ["ly", "ify", "io", "hub", "lab", "labs", "base", "stack", "works", "kit", "nest", "wise", "scape", "verse", "ster", "ora", "ix", "able", "sy", "hq", "flow", "craft", "forge", "ful", "mint", "spot", "zen"];
const ONSETS = ["b", "d", "f", "g", "h", "j", "k", "l", "m", "n", "p", "r", "s", "t", "v", "w", "z", "bl", "br", "cl", "cr", "dr", "fl", "fr", "gl", "gr", "pl", "pr", "sl", "sn", "sp", "st", "tr", "sw"];
const VOWELS = /[aeiouy]/;

function rnd(n: number) {
  const a = new Uint32Array(1);
  const lim = Math.floor(0x100000000 / n) * n;
  for (;;) {
    crypto.getRandomValues(a);
    if (a[0] < lim) return a[0] % n;
  }
}
const pick = <T,>(xs: T[]) => xs[rnd(xs.length)];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function blend(a: string, b: string) {
  if (a === b) return a;
  // Overlap: "snap" + "apple" -> "snapple".
  for (let k = Math.min(a.length, b.length) - 1; k >= 2; k--) if (a.endsWith(b.slice(0, k))) return a + b.slice(k);
  const cutA = Math.max(2, Math.ceil(a.length * 0.6));
  const cutB = Math.floor(b.length * 0.4);
  // Prefer cutting at a vowel so the join reads naturally.
  let i = cutA;
  while (i < a.length && !VOWELS.test(a[i - 1])) i++;
  return a.slice(0, i) + b.slice(cutB);
}

function rime(w: string) {
  const m = /^[^aeiouy]*(.*)$/.exec(w);
  return m && m[1] ? m[1] : w;
}

function brandable(w: string) {
  const ops = [
    () => w.replace(/e(r)$/, "$1"), // flicker -> flickr
    () => w.replace(/[aeiou](?=[^aeiou]*$)/, ""), // drop the last vowel
    () => w.replace(/c(?=[aou]|$)/g, "k"),
    () => w.replace(/s$/, "z"),
    () => w.replace(/(o|e)(?=[^aeiou]*$)/, "$1$1"),
    () => (/[aeiou]$/.test(w) ? w + "o" : w + "a"),
    () => w.replace(/i/, "y"),
    () => w + pick(["ify", "ly", "io", "eo", "ia"]),
  ];
  return pick(ops)();
}

function make(style: Style, kws: string[], vibe: Vibe): string {
  const k = pick(kws);
  const words = VIBES[vibe];
  switch (style) {
    case "blend":
      return kws.length > 1 && rnd(2) === 0 ? blend(k, pick(kws.filter((x) => x !== k)) || pick(words)) : rnd(2) ? blend(k, pick(words)) : blend(pick(words), k);
    case "affix":
      return rnd(3) === 0 ? cap(pick(PREFIXES)) + cap(k) : cap(k) + pick(SUFFIXES);
    case "compound":
      return rnd(2) ? cap(k) + cap(pick(words)) : cap(pick(words)) + cap(k);
    case "rhyme": {
      if (rnd(2)) {
        // Alliteration: keyword + vibe word with the same first letter (or any letter when none match).
        const same = Object.values(VIBES)
          .flat()
          .filter((w) => w[0] === k[0] && w !== k);
        return cap(k) + cap(same.length ? pick(same) : pick(words));
      }
      return cap(k) + cap(pick(ONSETS.filter((o) => !k.startsWith(o))) + rime(k));
    }
    case "brandable":
      return cap(brandable(k));
  }
}

type Checks = { short: boolean; say: boolean; clean: boolean; score: number };
function check(name: string): Checks {
  const s = name.toLowerCase();
  const len = s.length;
  const clean = /^[a-z]+$/.test(s);
  const runs = s.match(/[^aeiouy]{4,}/g);
  const vr = (s.match(/[aeiouy]/g)?.length ?? 0) / Math.max(1, len);
  const say = !runs && vr >= 0.25 && vr <= 0.65 && !/(.)\1\1/.test(s);
  const short = len <= 9;
  const lenScore = len <= 6 ? 40 : len <= 9 ? 34 : len <= 12 ? 24 : 12;
  const score = Math.min(100, lenScore + (say ? 35 : 10) + (clean ? 25 : 0));
  return { short, say, clean, score };
}

export default function BusinessNameGenerator({ t, c }: ToolProps) {
  const [kw, setKw] = useState("snap, fresh");
  const [vibe, setVibe] = useState<Vibe>("modern");
  const [styles, setStyles] = useState<Record<Style, boolean>>({ blend: true, affix: true, compound: true, rhyme: true, brandable: true });
  const [count, setCount] = useState<number | null>(40);
  const [maxLen, setMaxLen] = useState<number | null>(14);
  const [startsWith, setStartsWith] = useState("");
  const [tld, setTld] = useState(".com");
  const [sort, setSort] = useState<"score" | "length" | "az">("score");
  const [names, setNames] = useState<{ name: string; style: Style }[]>([]);
  const [favs, setFavs] = useState<string[]>([]);

  const keywords = kw
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((w) => w.replace(/[^a-z]/g, ""))
    .filter((w) => w.length >= 2);

  const generate = () => {
    if (!keywords.length) return setNames([]);
    const on = (Object.keys(styles) as Style[]).filter((s) => styles[s]);
    const use = on.length ? on : (["compound"] as Style[]);
    const n = Math.max(5, Math.min(200, count ?? 40));
    const max = Math.max(4, maxLen ?? 14);
    const pre = startsWith.trim().toLowerCase();
    const seen = new Set<string>();
    const out: { name: string; style: Style }[] = [];
    for (let i = 0; out.length < n && i < n * 60; i++) {
      const style = use[i % use.length];
      const name = make(style, keywords, vibe);
      const key = name.toLowerCase();
      if (key.length < 3 || key.length > max || seen.has(key) || keywords.includes(key) || (pre && !key.startsWith(pre))) continue;
      seen.add(key);
      out.push({ name, style });
    }
    setNames(out);
  };

  const rows = useMemo(() => {
    const r = names.map((n) => ({ ...n, ...check(n.name) }));
    if (sort === "score") r.sort((a, b) => b.score - a.score || a.name.length - b.name.length);
    else if (sort === "length") r.sort((a, b) => a.name.length - b.name.length);
    else r.sort((a, b) => a.name.localeCompare(b.name));
    return r;
  }, [names, sort]);

  const toggleFav = (n: string) => setFavs((f) => (f.includes(n) ? f.filter((x) => x !== n) : [...f, n]));
  const csv = ["name,domain,score,length", ...rows.map((r) => `${r.name},${r.name.toLowerCase()}${tld},${r.score},${r.name.length}`)].join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-80">
          <Input label={t.keywords} value={kw} onChange={(e) => setKw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && generate()} placeholder={t.keywordsPh} dir="ltr" />
        </div>
        <Select
          label={t.vibe}
          containerClassName="w-full sm:w-48"
          value={vibe}
          onChange={(v) => setVibe(v as Vibe)}
          options={(Object.keys(VIBES) as Vibe[]).map((v) => ({ value: v, label: t["vibe_" + v] }))}
        />
        <Field label={t.styles} className="w-full">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {(Object.keys(styles) as Style[]).map((s) => (
              <Check key={s} label={t["style_" + s]} v={styles[s]} set={(v) => setStyles((cur) => ({ ...cur, [s]: v }))} />
            ))}
          </div>
        </Field>
        <MoreOptions c={c} className="w-full">
          <div className="grid w-full gap-3 sm:grid-cols-4">
            <NumberField label={t.count} value={count} onChange={setCount} min={5} max={200} />
            <NumberField label={t.maxLen} value={maxLen} onChange={setMaxLen} min={4} max={30} />
            <Input label={t.startsWith} value={startsWith} onChange={(e) => setStartsWith(e.target.value)} maxLength={6} dir="ltr" />
            <Select label={t.tld} value={tld} onChange={setTld} options={[".com", ".co", ".io", ".app", ".ai", ".net", ".org", ".shop", ".studio"].map((x) => ({ value: x, label: x }))} />
          </div>
        </MoreOptions>
      </Controls>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" size="lg" className="gap-2" onClick={generate} disabled={!keywords.length}>
          <Sparkles size={18} aria-hidden="true" />
          {names.length ? t.more : t.generate}
        </Button>
        {rows.length > 0 && (
          <>
            <Select
              label={t.sortBy}
              containerClassName="w-44"
              size="sm"
              value={sort}
              onChange={(v) => setSort(v as typeof sort)}
              options={[
                { value: "score", label: t.sortScore },
                { value: "length", label: t.sortLength },
                { value: "az", label: t.sortAz },
              ]}
            />
            <CopyButton text={rows.map((r) => r.name).join("\n")} c={c} />
            <DownloadButton data={csv} filename="business-names.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
          </>
        )}
      </div>

      {favs.length > 0 && (
        <Panel className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{fmt(t.favorites, { n: favs.length })}</p>
            <CopyButton text={favs.join("\n")} c={c} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {favs.map((f) => (
              <button key={f} type="button" onClick={() => toggleFav(f)} className="rounded-lg border border-brand-primary bg-brand-primary-light px-2.5 py-1 text-sm font-medium text-text-primary" title={t.unstar}>
                {f}
              </button>
            ))}
          </div>
        </Panel>
      )}

      {rows.length ? (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-live="polite">
          {rows.map((r) => (
            <div key={r.name} className="flex items-start gap-2 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="truncate text-lg font-semibold text-text-primary" dir="ltr">
                  {r.name}
                </p>
                <p className="truncate font-mono text-xs text-text-tertiary" dir="ltr">
                  {r.name.toLowerCase()}
                  {tld}
                </p>
                <div className="flex flex-wrap gap-1">
                  <Badge variant={r.score >= 80 ? "success" : r.score >= 60 ? "info" : "warning"}>{fmt(t.score, { n: r.score })}</Badge>
                  {r.short && <Badge>{t.short}</Badge>}
                  {r.say && <Badge>{t.easySay}</Badge>}
                  <Badge>{t["style_" + r.style]}</Badge>
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-1">
                <IconButton size="sm" label={favs.includes(r.name) ? t.unstar : t.star} active={favs.includes(r.name)} onClick={() => toggleFav(r.name)}>
                  <Star size={15} />
                </IconButton>
                <CopyButton text={r.name} c={c} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-text-tertiary">{t.empty}</p>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
