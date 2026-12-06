"use client";
// Bible Verse of the Day: one verse a day from a list of 366 well-known passages, the same for everyone on
// a given date, in a public-domain translation (KJV, WEB, Douay-Rheims, Reina-Valera 1909, Louis Segond
// 1910, Smith-Van Dyck). Browse other days, copy the verse or save it as a square image to share.
import { useState } from "react";
import { ChevronLeft, ChevronRight, Image } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Switch } from "@/components/ui/Switch";
import { CopyButton, download, type ToolProps } from "./kit";
import { verseImage, useScripture } from "./_faith/scripture";
import { dateLabel, pageLang } from "./_faith/format";
import { DAY, dayFromYmd, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { BibleAttribution, TranslationSelect, VerseBlock, defaultTranslation, displayBook, plainVerse, type TrId } from "./_christian/bible";
import { useStored } from "./_christian/ui";

/** 1..366 by day of year; 29 Feb is 60 and in common years 1 Mar onwards skip it, so dates keep their verse. */
const slot = (day: number) => {
  const { y, m, d } = ymdFromDay(day);
  const doy = Math.round((day - dayFromYmd(y, 1, 1)) / DAY) + 1;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return !leap && (m > 2 || (m === 2 && d === 29)) ? doy + 1 : doy;
};

export default function BibleVerseOfTheDay({ t, c }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const [day, setDay] = useState(today);
  const [tr, setTr] = useStored<TrId | "">("nifkit:christian:votd-tr", "");
  const [dark, setDark] = useState(false);
  const [busy, setBusy] = useState(false);
  const trId = tr || defaultTranslation(lang);
  const { doc, loading, error } = useScripture(`votd/${trId}`);
  const sec = doc?.sections.find((s) => s.id === String(slot(day)));

  let ref = "";
  if (sec?.title) {
    const [bk, cv] = sec.title.split(" ");
    ref = `${displayBook(bk, lang)} ${(sec as { ref?: string }).ref ?? cv}`;
  }
  const text = sec ? sec.verses.map((v) => plainVerse(v.text)).join(" ") : "";
  const copy = doc && sec ? `${text}\n\n${ref} (${doc.edition})` : "";

  const share = async () => {
    if (!doc || !sec) return;
    setBusy(true);
    try {
      const blob = await verseImage({ text, ref, attribution: `${doc.edition} · ${doc.license}`, dir: doc.dir, lang: doc.lang, dark });
      download(blob, `verse-${isoDay(day)}.png`, "image/png");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel flex flex-wrap items-end gap-3">
        <div className="flex items-end gap-2">
          <IconButton label={t.prevDay} onClick={() => setDay(day - DAY)}>
            <ChevronLeft size={18} className="rtl:rotate-180" />
          </IconButton>
          <DatePicker label={t.date} value={isoDay(day)} onChange={(v) => setDay(parseIsoDay(v) ?? today)} />
          <IconButton label={t.nextDay} onClick={() => setDay(day + DAY)}>
            <ChevronRight size={18} className="rtl:rotate-180" />
          </IconButton>
        </div>
        <TranslationSelect label={t.translation} value={trId} onChange={setTr} />
      </div>

      <section className="panel space-y-4" aria-live="polite">
        <p className="text-xs text-text-tertiary">
          {day === today ? `${t.today} · ` : ""}
          {dateLabel(day, lang, "full")}
        </p>
        {loading && <p className="text-sm text-text-tertiary">{t.loading}</p>}
        {error && <p className="text-sm text-semantic-error">{t.loadError}</p>}
        {doc && sec && (
          <>
            <VerseBlock doc={doc} verses={sec.verses} numbers={false} size="lg" />
            <p className="text-base font-semibold text-text-primary">{ref}</p>
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton text={copy} c={c} />
              <Button type="button" size="sm" variant="secondary" onClick={share} disabled={busy}>
                <Image size={15} aria-hidden="true" />
                {t.saveImage}
              </Button>
              <Switch checked={dark} onChange={setDark} label={t.darkImage} />
            </div>
            <BibleAttribution idx={doc} label={t.source} />
          </>
        )}
        {doc && !sec && <p className="text-sm text-text-secondary">{t.missing}</p>}
      </section>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

