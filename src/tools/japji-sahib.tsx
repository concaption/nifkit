"use client";
// Japji Sahib: the Gurmukhi text of the first bani of Sri Guru Granth Sahib (ang 1-8), grouped into Mool
// Mantar, the opening Salok, pauris 1-38 and the closing Salok. Optional rule-based Latin transliteration and
// Shahmukhi, three text sizes, a reading mode (one pauri at a time, arrow keys), copy per stanza and a paath
// counter kept on this device. Gurmukhi is always shown first; no translation is shipped (see SOURCE.md).
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { useStoredSettings } from "./_pdf-3/settings";
import { Attribution, useScripture, type Verse } from "./_faith/scripture";
import { gurmukhiToLatin, gurmukhiToShahmukhi } from "./_faith/translit";
import { isoDay, todayIn } from "./_faith/zone";
import { num, pageLang } from "./_faith/format";
import { GURMUKHI_FONT, SHAHMUKHI_FONT, useGurmukhiFont } from "./_sikh/font";

type Size = "md" | "lg" | "xl";
type Mode = "full" | "reading";
const SIZE: Record<Size, string> = { md: "text-xl", lg: "text-2xl", xl: "text-3xl" };
const COUNT_KEY = "nifkit:japji-sahib:count";
type Count = { total: number; date: string; today: number };

export default function JapjiSahib({ t, c }: ToolProps) {
  useGurmukhiFont();
  const lang = pageLang();
  const { doc, error, loading } = useScripture("japji/gurmukhi");
  const [s, update] = useStoredSettings("japji-sahib", { translit: true, shahmukhi: false, size: "lg" as Size, mode: "full" as Mode });
  const [idx, setIdx] = useState(0);
  const [count, setCount] = useState<Count>({ total: 0, date: "", today: 0 });
  const today = isoDay(todayIn());

  useEffect(() => {
    try {
      const raw = localStorage.getItem(COUNT_KEY);
      if (raw) setCount(JSON.parse(raw) as Count);
    } catch {
      /* storage blocked */
    }
  }, []);
  const saveCount = (n: Count) => {
    setCount(n);
    try {
      localStorage.setItem(COUNT_KEY, JSON.stringify(n));
    } catch {
      /* ignore */
    }
  };
  const todayN = count.date === today ? count.today : 0;
  const addPaath = (d: 1 | -1) => saveCount({ total: Math.max(0, count.total + d), date: today, today: Math.max(0, todayN + d) });

  const verses: Verse[] = doc?.sections[0]?.verses ?? [];
  const go = useCallback((d: number) => setIdx((i) => Math.min(Math.max(i + d, 0), Math.max(verses.length - 1, 0))), [verses.length]);
  useEffect(() => {
    if (s.mode !== "reading") return;
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      const rtl = document.documentElement.dir === "rtl";
      if (e.key === "ArrowRight") go(rtl ? -1 : 1);
      if (e.key === "ArrowLeft") go(rtl ? 1 : -1);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [s.mode, go]);

  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (loading || !doc) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const label = (v: Verse) => {
    const n = String(v.n);
    if (n === "mool") return t.moolMantar;
    if (n === "jap") return t.jap;
    if (n.startsWith("salok")) return t.salok;
    return fmt(t.pauri, { n: num(Number(n), lang) });
  };
  const ang = (v: Verse) => (v as Verse & { ang?: number }).ang;
  const plain = (v: Verse) => {
    const lines = v.text.split("\n");
    const out = [lines.join("\n")];
    if (s.translit) out.push(lines.map((l) => gurmukhiToLatin(l)).join("\n"));
    if (s.shahmukhi) out.push(lines.map((l) => gurmukhiToShahmukhi(l)).join("\n"));
    return `${out.join("\n\n")}\n\n(${t.title}, ${label(v)})`;
  };
  const stanza = (v: Verse, big = false) => (
    <article key={String(v.n)} className="space-y-2" aria-label={label(v)}>
      <header className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{label(v)}</h2>
        {ang(v) && <span className="text-xs text-text-tertiary">{fmt(t.ang, { n: num(ang(v)!, lang) })}</span>}
        <CopyButton text={plain(v)} c={c} className="ms-auto" />
      </header>
      <div className="space-y-2">
        {v.text.split("\n").map((line, i) => (
          <div key={i}>
            <p lang="pa-Guru" className={cn("leading-loose text-text-primary", big ? "text-3xl sm:text-4xl" : SIZE[s.size])} style={{ fontFamily: GURMUKHI_FONT }}>
              {line}
            </p>
            {s.translit && <p className="text-sm italic text-text-secondary">{gurmukhiToLatin(line)}</p>}
            {s.shahmukhi && (
              <p lang="pnb" dir="rtl" className="text-base leading-loose text-text-secondary" style={{ fontFamily: SHAHMUKHI_FONT }}>
                {gurmukhiToShahmukhi(line)}
              </p>
            )}
          </div>
        ))}
      </div>
    </article>
  );
  const cur = verses[idx];

  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-end gap-3" aria-label={t.options}>
        <Segmented
          label={t.mode}
          showLabel
          value={s.mode}
          onChange={(v) => update({ mode: v })}
          options={[
            { value: "full", label: t.modeFull },
            { value: "reading", label: t.modeReading },
          ]}
        />
        <div className="w-36">
          <Select
            label={t.size}
            value={s.size}
            onChange={(v) => update({ size: v as Size })}
            options={[
              { value: "md", label: t.sizeMd },
              { value: "lg", label: t.sizeLg },
              { value: "xl", label: t.sizeXl },
            ]}
          />
        </div>
        <div className="flex flex-wrap gap-4 pb-2">
          <Check label={t.showTranslit} v={s.translit} set={(v) => update({ translit: v })} />
          <Check label={t.showShahmukhi} v={s.shahmukhi} set={(v) => update({ shahmukhi: v })} />
        </div>
      </section>

      <section className="panel space-y-3" aria-label={t.counter}>
        <Stats>
          <Stat label={t.paathsToday} value={num(todayN, lang)} live />
          <Stat label={t.paathsTotal} value={num(count.total, lang)} />
        </Stats>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => addPaath(1)}>
            {t.addPaath}
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={todayN === 0} onClick={() => addPaath(-1)}>
            {t.undo}
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={count.total === 0} onClick={() => saveCount({ total: 0, date: today, today: 0 })}>
            {t.reset}
          </Button>
        </div>
      </section>

      {s.mode === "full" ? (
        <section className="panel space-y-8" aria-label={t.title}>
          {verses.map((v) => stanza(v))}
        </section>
      ) : (
        cur && (
          <section className="panel space-y-4" aria-label={t.modeReading}>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="secondary" disabled={idx === 0} onClick={() => go(-1)} aria-label={t.prev}>
                <ChevronLeft size={16} className="rtl:rotate-180" aria-hidden="true" />
              </Button>
              <span className="flex-1 text-center text-sm text-text-secondary" aria-live="polite">
                {fmt(t.position, { n: num(idx + 1, lang), total: num(verses.length, lang) })}
              </span>
              <Button type="button" size="sm" variant="secondary" disabled={idx === verses.length - 1} onClick={() => go(1)} aria-label={t.next}>
                <ChevronRight size={16} className="rtl:rotate-180" aria-hidden="true" />
              </Button>
            </div>
            {stanza(cur, true)}
            {idx === verses.length - 1 && (
              <Button type="button" onClick={() => (addPaath(1), setIdx(0))}>
                {t.finishPaath}
              </Button>
            )}
          </section>
        )
      )}

      <Attribution doc={doc} label={t.source} />
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
