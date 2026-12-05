"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Shuffle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, Panel, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { shuffle } from "./_random/rng";
import { TOPICS, fromWords, keywordsOf, matchTopics } from "./_random-2/hashtags";

type Platform = "instagram" | "tiktok" | "linkedin" | "x" | "youtube";
// Hard cap where a platform has one (0 = none published), and a sensible number to use.
const LIMITS: Record<Platform, { max: number; suggest: number }> = {
  instagram: { max: 30, suggest: 10 },
  tiktok: { max: 0, suggest: 5 },
  linkedin: { max: 0, suggest: 4 },
  x: { max: 0, suggest: 2 },
  youtube: { max: 60, suggest: 5 },
};
type Fmt = "space" | "line" | "comment";

export default function HashtagGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState("street photography in Lisbon, coffee");
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [lower, setLower] = useState(true);
  const [outFmt, setOutFmt] = useState<Fmt>("space");
  const [seed, setSeed] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const words = useMemo(() => keywordsOf(text), [text]);
  const topics = useMemo(() => matchTopics(words), [words]);
  const groups = useMemo(() => {
    void seed;
    const broad = shuffle([...new Set(topics.flatMap((x) => x.broad))]);
    const niche = shuffle([...new Set(topics.flatMap((x) => x.niche))]);
    const own = fromWords(words).filter((w) => !broad.includes(w) && !niche.includes(w));
    return { own, niche, broad };
  }, [topics, words, seed]);

  // Default pick: a mix of your words, niche and broad up to the suggested number.
  useEffect(() => {
    const n = LIMITS[platform].suggest;
    const order = [groups.own[0], groups.niche[0], groups.broad[0], groups.own[1], groups.niche[1], groups.niche[2], groups.broad[1], groups.own[2], groups.niche[3], groups.broad[2], groups.niche[4], groups.own[3]].filter(Boolean) as string[];
    setPicked(new Set(order.slice(0, n)));
  }, [groups, platform]);

  const toggle = (h: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(h)) n.delete(h);
      else n.add(h);
      return n;
    });

  const all = [...groups.own, ...groups.niche, ...groups.broad];
  const list = all.filter((h) => picked.has(h)).map((h) => "#" + (lower ? h.toLowerCase() : h));
  const out = outFmt === "space" ? list.join(" ") : outFmt === "line" ? list.join("\n") : [".", ".", ".", list.join(" ")].join("\n");
  const lim = LIMITS[platform];

  // A plain render helper (not a component) so the chips keep focus across re-renders.
  const group = (title: string, tags: string[], hint: string) =>
    tags.length ? (
      <Panel className="space-y-2">
        <div>
          <p className="text-sm font-medium text-text-primary">
            {title} <span className="text-text-tertiary tabular-nums">({tags.length})</span>
          </p>
          <p className="text-xs text-text-tertiary">{hint}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tags.map((h) => (
            <button
              key={h}
              type="button"
              aria-pressed={picked.has(h)}
              onClick={() => toggle(h)}
              className={cn(
                "min-h-8 rounded-full border px-3 text-sm transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                picked.has(h) ? "border-brand-primary bg-brand-primary-light font-medium text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
              )}
              dir="auto"
            >
              #{h}
            </button>
          ))}
        </div>
      </Panel>
    ) : null;

  return (
    <div className="space-y-4">
      <Panel>
        <PaneHeader label={t.about} htmlFor="ht-in" />
        <textarea id="ht-in" className="field min-h-20" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.aboutPh} dir="auto" />
        <p className="mt-2 text-xs text-text-tertiary">{topics.length ? fmt(t.matched, { topics: topics.map((x) => t[`tp_${x.id}`]).join(", ") }) : t.noTopic}</p>
      </Panel>
      <Controls>
        <Select label={t.platform} value={platform} onChange={(v) => setPlatform(v as Platform)} containerClassName="w-44" options={(Object.keys(LIMITS) as Platform[]).map((p) => ({ value: p, label: t[`p_${p}`] }))} />
        <Check label={t.lowercase} v={lower} set={setLower} />
        <Button variant="secondary" className="gap-1.5" onClick={() => setSeed((s) => s + 1)}>
          <Shuffle size={15} aria-hidden="true" />
          {t.shuffle}
        </Button>
        <Button variant="ghost" onClick={() => setPicked(new Set())} disabled={!picked.size}>
          {t.deselect}
        </Button>
      </Controls>
      {group(t.g_own, groups.own, t.h_own)}
      {group(t.g_niche, groups.niche, t.h_niche)}
      {group(t.g_broad, groups.broad, t.h_broad)}
      <Panel>
        <PaneHeader label={fmt(t.selected, { n: list.length })}>
          <CopyButton text={out} c={c} />
        </PaneHeader>
        <Segmented
          label={t.format}
          value={outFmt}
          onChange={setOutFmt}
          options={[
            { value: "space", label: t.f_space },
            { value: "line", label: t.f_line },
            { value: "comment", label: t.f_comment },
          ]}
        />
        <textarea readOnly value={out} className="field mt-3 min-h-24 bg-surface-section" aria-label={t.selectedLabel} dir="auto" />
        <p className={cn("mt-2 text-xs", lim.max && list.length > lim.max ? "text-semantic-error" : list.length > lim.suggest ? "text-semantic-warning" : "text-text-tertiary")}>{fmt(lim.max ? t.limitNote : t.suggestNote, { max: lim.max, n: lim.suggest, p: t[`p_${platform}`] })}</p>
      </Panel>
      <p className="text-xs text-text-tertiary">{fmt(t.note, { n: TOPICS.length })}</p>
    </div>
  );
}
