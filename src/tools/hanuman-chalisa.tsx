"use client";
// Hanuman Chalisa: the forty chaupais and the dohas of Tulsidas in Devanagari, a Latin reading (Hindi style,
// final "a" dropped) and a short English gloss per verse, adjustable text size, and a recitation counter with
// targets of 1, 7, 11, 21 or 108. Text from public/data/scripture/hanuman-chalisa (public domain).
import { useEffect, useState } from "react";
import { Minus, Plus, RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { Check, Segmented, fmt, type ToolProps } from "./kit";
import { Attribution, useScripture } from "./_faith/scripture";
import { num, pageLang } from "./_faith/format";
import { useStoredSettings } from "./_pdf-3/settings";
import { FONT_STACK } from "./_hindu/regions";
import { hindiToLatin } from "./_hindu/reading";

const SIZES = { s: "text-lg", m: "text-xl", l: "text-2xl", xl: "text-3xl" } as const;
const TARGETS = [1, 7, 11, 21, 108];

export default function HanumanChalisa({ t }: ToolProps) {
  const lang = pageLang();
  const { doc, loading, error } = useScripture("hanuman-chalisa/awadhi");
  const [s, set] = useStoredSettings("hanuman-chalisa", { size: "m" as keyof typeof SIZES, reading: true, gloss: true, target: 11, done: 0 });
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(false), 1500);
    return () => clearTimeout(id);
  }, [flash]);

  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (loading || !doc) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const add = (n: number) => {
    const done = Math.max(0, s.done + n);
    set({ done });
    if (n > 0 && done > 0 && done % s.target === 0) setFlash(true);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel flex flex-wrap items-end gap-3">
        <Segmented
          label={t.textSize}
          value={s.size}
          onChange={(v) => set({ size: v })}
          options={(Object.keys(SIZES) as (keyof typeof SIZES)[]).map((k) => ({ value: k, label: t[`size_${k}`] }))}
        />
        <Check label={t.showReading} v={s.reading} set={(v) => set({ reading: v })} />
        <Check label={t.showGloss} v={s.gloss} set={(v) => set({ gloss: v })} />
      </div>

      <section className={cn("panel flex flex-wrap items-center justify-between gap-3", flash && "ring-2 ring-brand-primary")} aria-live="polite" aria-label={t.counter}>
        <div>
          <p className="text-sm text-text-tertiary">{t.counter}</p>
          <p className="text-2xl font-semibold tabular-nums text-text-primary">{fmt(t.doneOf, { done: num(s.done, lang, 0), target: num(s.target, lang, 0) })}</p>
          {flash && <p className="text-sm text-brand-primary">{t.targetReached}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label={t.target} value={String(s.target)} onChange={(v) => set({ target: Number(v) })} options={TARGETS.map((n) => ({ value: String(n), label: String(n) }))} />
          <IconButton label={t.minusOne} onClick={() => add(-1)}>
            <Minus size={16} />
          </IconButton>
          <Button type="button" className="gap-1.5" onClick={() => add(1)}>
            <Plus size={16} aria-hidden="true" />
            {t.finished}
          </Button>
          <IconButton label={t.resetCount} onClick={() => set({ done: 0 })}>
            <RotateCcw size={16} />
          </IconButton>
        </div>
      </section>

      {doc.sections.map((sec) => (
        <section key={sec.id} className="panel space-y-4" aria-label={t[`sec_${sec.id.replace("-", "_")}`]}>
          <h2 className="text-sm font-semibold text-text-primary">{t[`sec_${sec.id.replace("-", "_")}`]}</h2>
          {sec.verses.map((v) => (
            <div key={String(v.n)} className="space-y-1 border-b border-border pb-3 last:border-0 last:pb-0">
              <p lang="hi" className={cn("whitespace-pre-line leading-loose text-text-primary", SIZES[s.size])} style={{ fontFamily: FONT_STACK.deva }}>
                {sec.id === "chaupai" && <sup className="me-1.5 text-xs text-text-tertiary">{v.n}</sup>}
                {v.text}
              </p>
              {s.reading && <p className="whitespace-pre-line text-sm italic text-text-secondary">{hindiToLatin(v.text)}</p>}
              {s.gloss && v.translation && <p className="text-sm text-text-secondary">{v.translation}</p>}
            </div>
          ))}
        </section>
      ))}
      <Attribution doc={doc} label={t.source} />
      <p className="text-xs text-text-tertiary">{t.readingNote}</p>
    </div>
  );
}
