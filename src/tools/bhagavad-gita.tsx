"use client";
// Bhagavad Gita reader: the Sanskrit text of all 18 chapters with an IAST transliteration made on the device,
// Sir Edwin Arnold's public-domain English verse translation (The Song Celestial, 1885) chapter by chapter, and
// a verse of the day that is the same for everyone on a given date. Texts load from public/data/scripture/gita.
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Copy } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Check, Segmented, fmt, type ToolProps } from "./kit";
import { Attribution, useScripture, type ScriptureDoc } from "./_faith/scripture";
import { pageLang } from "./_faith/format";
import { todayIn } from "./_faith/zone";
import { useStoredSettings } from "./_pdf-3/settings";
import { FONT_STACK } from "./_hindu/regions";
import { sanskritToLatin } from "./_hindu/reading";

type Show = "sa" | "en" | "both";

export default function BhagavadGita({ t }: ToolProps) {
  const lang = pageLang();
  const sa = useScripture("gita/sa");
  const en = useScripture("gita/arnold");
  const [s, set] = useStoredSettings("bhagavad-gita", { chapter: 1, show: "both" as Show, translit: true });
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(""), 1500);
    return () => clearTimeout(id);
  }, [copied]);

  const votd = useMemo(() => (sa.doc ? verseOfDay(sa.doc) : null), [sa.doc]);
  if (sa.error || en.error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!sa.doc || !en.doc) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const ch = Math.min(18, Math.max(1, s.chapter));
  const sec = sa.doc.sections[ch - 1];
  const arn = en.doc.sections.find((x) => x.id === String(ch));
  const deva = { fontFamily: FONT_STACK.deva };
  const copy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text).then(() => setCopied(id), () => {});
  };
  const ref = (c: number, v: number | string) => fmt(t.ref, { c, v });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {votd && (
        <section className="panel space-y-2" aria-label={t.verseOfDay}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.verseOfDay}</h2>
            <span className="text-xs text-text-tertiary">{ref(votd.c, votd.v.n)}</span>
          </div>
          <p lang="sa" className="whitespace-pre-line text-xl leading-loose text-text-primary" style={deva}>
            {votd.v.text}
          </p>
          <p className="whitespace-pre-line text-sm italic text-text-secondary">{sanskritToLatin(votd.v.text)}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => set({ chapter: votd.c })}>
              {fmt(t.openChapter, { c: votd.c })}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => copy(`${votd.v.text}\n${sanskritToLatin(votd.v.text)}\n\n${t.title} ${ref(votd.c, votd.v.n)}`, "votd")}>
              <Copy size={15} aria-hidden="true" />
              {copied === "votd" ? t.copied : t.copy}
            </Button>
          </div>
        </section>
      )}

      <div className="panel flex flex-wrap items-end gap-3">
        <IconButton label={t.prevChapter} onClick={() => set({ chapter: Math.max(1, ch - 1) })} disabled={ch === 1}>
          <ChevronLeft size={18} className="rtl:rotate-180" />
        </IconButton>
        <div className="min-w-48 flex-1">
          <Select label={t.chapter} value={String(ch)} onChange={(v) => set({ chapter: Number(v) })} options={sa.doc.sections.map((x, i) => ({ value: x.id, label: `${i + 1}. ${sanskritToLatin(x.title ?? "")}`, description: x.title }))} />
        </div>
        <IconButton label={t.nextChapter} onClick={() => set({ chapter: Math.min(18, ch + 1) })} disabled={ch === 18}>
          <ChevronRight size={18} className="rtl:rotate-180" />
        </IconButton>
        <Segmented
          label={t.show}
          value={s.show}
          onChange={(v) => set({ show: v })}
          options={[
            { value: "sa", label: t.showSanskrit },
            { value: "en", label: t.showEnglish },
            { value: "both", label: t.showBoth },
          ]}
        />
        {s.show !== "en" && <Check label={t.showTranslit} v={s.translit} set={(v) => set({ translit: v })} />}
      </div>

      <header className="text-center">
        <p className="text-sm text-text-tertiary">{fmt(t.chapterN, { c: ch, n: sec.verses.length })}</p>
        <h2 lang="sa" className="text-2xl font-semibold text-text-primary" style={deva}>
          {sec.title}
        </h2>
        <p className="text-sm text-text-secondary">
          {sanskritToLatin(sec.title ?? "")}
          {arn?.title ? ` · ${arn.title}` : ""}
        </p>
      </header>

      <div className={s.show === "both" ? "grid gap-4 lg:grid-cols-2 lg:items-start" : "space-y-4"}>
        {s.show !== "en" && (
          <section className="panel space-y-4" aria-label={t.showSanskrit}>
            {sec.verses.map((v) => (
              <div key={String(v.n)} id={`v${ch}-${v.n}`} className="group space-y-1 border-b border-border pb-3 last:border-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <p lang="sa" className="min-w-0 whitespace-pre-line text-lg leading-loose text-text-primary [overflow-wrap:anywhere]" style={deva}>
                    {v.text}
                  </p>
                  <IconButton label={copied === `${ch}.${v.n}` ? t.copied : t.copy} size="sm" onClick={() => copy(`${v.text}\n${sanskritToLatin(v.text)}\n\n${t.title} ${ref(ch, v.n)}`, `${ch}.${v.n}`)}>
                    <Copy size={14} />
                  </IconButton>
                </div>
                {s.translit && <p className="whitespace-pre-line text-sm italic text-text-secondary [overflow-wrap:anywhere]">{sanskritToLatin(v.text)}</p>}
              </div>
            ))}
          </section>
        )}
        {s.show !== "sa" && arn && (
          <section className="panel space-y-3" aria-label={t.showEnglish}>
            <p className="text-xs text-text-tertiary">{t.arnoldNote}</p>
            {arn.verses.map((v) => (
              <p key={String(v.n)} lang="en" className="whitespace-pre-line leading-relaxed text-text-primary">
                {v.text}
              </p>
            ))}
          </section>
        )}
      </div>

      <div className="space-y-1">
        <Attribution doc={sa.doc} label={t.source} />
        <Attribution doc={en.doc} label={t.source} translationLabel={t.translationLabel} />
        {lang !== "en" && <p className="text-xs text-text-tertiary">{t.englishOnly}</p>}
      </div>
    </div>
  );
}

/** Same verse for everyone on a calendar date (local), cycling through all verses. */
function verseOfDay(doc: ScriptureDoc) {
  const all = doc.sections.flatMap((sec, i) => sec.verses.map((v) => ({ c: i + 1, v })));
  const day = Math.floor(todayIn() / 86400000);
  // A fixed stride coprime with the verse count walks the whole text without repeating for ~2 years.
  return all[(day * 263) % all.length];
}
