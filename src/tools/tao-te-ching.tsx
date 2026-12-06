"use client";
// Tao Te Ching reader (道德經): the 81 chapters in Chinese with James Legge's 1891 translation, a chapter of the
// day (the same for everyone on a given date), previous and next, larger text, and copy.
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, CopyButton, Segmented, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { Attribution, useScripture } from "./_faith/scripture";
import { DAY, localZone, todayIn } from "./_faith/zone";
import { CJK_SERIF } from "./_east-asian/cycle";

/** Chapter of the day: steps through 1-81 one per day, the same for every reader on a local date. */
export const chapterOfDay = (day: number) => ((Math.floor(day / DAY) % 81) + 81) % 81 + 1;

export default function TaoTeChing({ t, c }: ToolProps) {
  const zh = useScripture("tao-te-ching/zh");
  const en = useScripture("tao-te-ching/legge");
  const [ch, setCh] = useState(1);
  const [show, setShow] = useState<"both" | "zh" | "en">("both");
  const [large, setLarge] = useState(false);
  const [today, setToday] = useState(1);
  useEffect(() => {
    const d = chapterOfDay(todayIn(localZone()));
    setToday(d);
    setCh(d);
  }, []);
  if (zh.error || en.error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!zh.doc || !en.doc) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const zs = zh.doc.sections[ch - 1];
  const es = en.doc.sections[ch - 1];
  const copy = `${fmt(t.chapterN, { n: ch })}\n\n${zs.verses.map((v) => v.text).join("\n")}\n\n${es.verses.map((v) => v.text).join("\n\n")}\n\nLegge (1891)`;
  const go = (n: number) => setCh(((n - 1 + 81) % 81) + 1);

  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-end gap-2" aria-label={t.nav}>
        <IconButton label={t.prev} onClick={() => go(ch - 1)}>
          <ChevronLeft size={18} className="rtl:rotate-180" />
        </IconButton>
        <div className="w-56">
          <Select label={t.chapter} value={String(ch)} onChange={(v) => setCh(Number(v))} options={zh.doc.sections.map((s, i) => ({ value: String(i + 1), label: `${i + 1}. ${s.title}`, description: (en.doc!.sections[i].verses[0]?.text ?? "").slice(0, 60) }))} searchable />
        </div>
        <IconButton label={t.next} onClick={() => go(ch + 1)}>
          <ChevronRight size={18} className="rtl:rotate-180" />
        </IconButton>
        <Button type="button" variant="ghost" size="sm" onClick={() => setCh(today)}>
          {fmt(t.todayCh, { n: today })}
        </Button>
        <div className="ms-auto flex flex-wrap items-center gap-3">
          <Segmented label={t.showText} value={show} onChange={setShow} options={[{ value: "both", label: t.both }, { value: "zh", label: t.chinese }, { value: "en", label: t.english }]} />
          <Check label={t.large} v={large} set={setLarge} />
        </div>
      </section>
      <section className="panel space-y-4" aria-live="polite">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-semibold text-text-primary">
            {fmt(t.chapterN, { n: ch })}
            {ch === today && <span className="ms-2 text-xs font-normal text-brand-primary">{t.ofTheDay}</span>}
          </h3>
          <CopyButton text={copy} c={c} />
        </div>
        <div className={cn("grid gap-6", show === "both" && "lg:grid-cols-2")}>
          {show !== "en" && (
            <div lang="zh-Hant" style={{ fontFamily: CJK_SERIF }} className={cn("leading-loose text-text-primary", large ? "text-3xl" : "text-xl")}>
              <p className="mb-2 text-sm text-text-tertiary">{zs.title}</p>
              {zs.verses.map((v) => (
                <p key={v.n}>{v.text}</p>
              ))}
            </div>
          )}
          {show !== "zh" && (
            <div lang="en" className={cn("space-y-3 leading-relaxed text-text-primary", large ? "text-xl" : "text-base")}>
              {es.verses.map((v) => (
                <p key={v.n} className="whitespace-pre-line">
                  {es.verses.length > 1 && (
                    <sup className="me-1 text-xs text-text-tertiary" dir="ltr">
                      {v.n}
                    </sup>
                  )}
                  {v.text}
                </p>
              ))}
            </div>
          )}
        </div>
      </section>
      <div className="space-y-1">
        <Attribution doc={zh.doc} label={t.source} />
        <Attribution doc={en.doc} label={t.source} translationLabel={t.translation} />
      </div>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
