"use client";
// Dhammapada: a verse for each day, all 423 verses by chapter, search in Pali or English and a random verse,
// with the Pali text and Bhikkhu Sujato's English (both CC0, from SuttaCentral). Copy or save a verse as an
// image. The text file is loaded from this site only when the tool opens; nothing is sent anywhere.
import { useEffect, useMemo, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Image as ImageIcon, Shuffle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CopyButton, Field, Segmented, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { Attribution, useScripture, verseImage, type Verse } from "./_faith/scripture";
import { DAY, isoDay, todayIn } from "./_faith/zone";
import { dateLabel, pageLang } from "./_faith/format";

type Settings = { pali: boolean; english: boolean; dark: boolean };
const DEFAULTS: Settings = { pali: true, english: true, dark: false };
const TOTAL = 423;
const EPOCH = Date.UTC(2026, 0, 1);

export default function Dhammapada({ t, c }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("dhammapada", DEFAULTS);
  const { doc, loading, error } = useScripture("dhammapada/pli-sujato");
  const [mode, setMode] = useState<"day" | "browse" | "search">("day");
  const [today, setToday] = useState(0);
  const [verse, setVerse] = useState(1);
  const [chapter, setChapter] = useState("1");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setVerse(((((Math.round((d - EPOCH) / DAY)) % TOTAL) + TOTAL) % TOTAL) + 1);
  }, []);

  const all = useMemo(() => (doc ? doc.sections.flatMap((sec) => sec.verses.map((v) => ({ v, sec: sec.id, title: sec.title ?? "" }))) : []), [doc]);
  const cur = all.find((x) => Number(x.v.n) === verse);
  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    if (needle.length < 2) return [];
    const fold = (x: string) => x.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    return all.filter((x) => fold(x.v.text).includes(needle) || fold(x.v.translation ?? "").includes(needle) || String(x.v.n) === needle).slice(0, 60);
  }, [q, all]);

  const show = (v: Verse) => ({ ...v, text: s.pali ? v.text : "", translation: s.english ? v.translation : undefined });
  const ref = (n: number | string) => fmt(t.ref, { n: String(n) });
  const textOf = (v: Verse) => [s.pali ? v.text : "", s.english ? v.translation : ""].filter(Boolean).join("\n\n");
  const share = async () => {
    if (!doc || !cur) return;
    setBusy(true);
    try {
      const blob = await verseImage({ text: s.english && cur.v.translation ? cur.v.translation : cur.v.text, ref: `${ref(cur.v.n)} · ${cur.title}`, attribution: `${doc.edition} · ${doc.license}`, lang: s.english ? "en" : "pi", dark: s.dark });
      download(blob, `dhammapada-${cur.v.n}.png`, "image/png");
    } finally {
      setBusy(false);
    }
  };

  const VerseBlock = ({ v, title }: { v: Verse; title: string }) => (
    <div className="space-y-2">
      <p className="text-xs text-text-tertiary">
        {ref(v.n)} · {title}
      </p>
      {s.pali && (
        <p lang="pi" className="whitespace-pre-line text-lg leading-relaxed text-text-primary">
          {show(v).text}
        </p>
      )}
      {s.english && v.translation && (
        <p lang="en" className="whitespace-pre-line leading-relaxed text-text-secondary">
          {v.translation}
        </p>
      )}
    </div>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label={t.mode}
            value={mode}
            onChange={setMode}
            options={[
              { value: "day", label: t.modeDay },
              { value: "browse", label: t.modeBrowse },
              { value: "search", label: t.modeSearch },
            ]}
          />
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => (setMode("day"), setVerse(1 + Math.floor(Math.random() * TOTAL)))}>
            <Shuffle size={15} aria-hidden="true" />
            {t.random}
          </Button>
        </div>

        {loading && <div className="panel h-48 skeleton" aria-busy="true" />}
        {error && <p className="text-sm text-semantic-error">{t.loadError}</p>}

        {doc && mode === "day" && cur && (
          <section className="panel space-y-4" aria-live="polite" aria-label={t.modeDay}>
            <div className="flex items-center justify-between gap-2">
              <IconButton label={t.prev} onClick={() => setVerse(verse > 1 ? verse - 1 : TOTAL)}>
                <ChevronLeft size={18} className="rtl:rotate-180" />
              </IconButton>
              <p className="text-center text-xs text-text-tertiary">{today ? fmt(t.forDay, { date: dateLabel(today, lang, "full") }) : ""}</p>
              <IconButton label={t.next} onClick={() => setVerse(verse < TOTAL ? verse + 1 : 1)}>
                <ChevronRight size={18} className="rtl:rotate-180" />
              </IconButton>
            </div>
            <VerseBlock v={cur.v} title={cur.title} />
            <div className="flex flex-wrap gap-2">
              <CopyButton text={`${textOf(cur.v)}\n\n${t.title} ${cur.v.n}\n${doc.edition} (${doc.license})`} c={c} />
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={share} disabled={busy}>
                <ImageIcon size={15} aria-hidden="true" />
                {t.saveImage}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => (setChapter(cur.sec), setMode("browse"))}>
                <BookOpen size={15} aria-hidden="true" />
                {t.openChapter}
              </Button>
            </div>
          </section>
        )}

        {doc && mode === "browse" && (
          <section className="panel space-y-4" aria-label={t.modeBrowse}>
            <Select label={t.chapter} value={chapter} onChange={setChapter} options={doc.sections.map((sec) => ({ value: sec.id, label: `${sec.id}. ${sec.title}`, description: fmt(t.versesRange, { a: String(sec.verses[0].n), b: String(sec.verses.at(-1)!.n) }) }))} />
            <div className="space-y-6 divide-y divide-border">
              {(doc.sections.find((x) => x.id === chapter)?.verses ?? []).map((v) => (
                <div key={String(v.n)} className="pt-4 first:pt-0">
                  <VerseBlock v={v} title={doc.sections.find((x) => x.id === chapter)?.title ?? ""} />
                </div>
              ))}
            </div>
          </section>
        )}

        {doc && mode === "search" && (
          <section className="panel space-y-4" aria-label={t.modeSearch}>
            <Field label={t.search} htmlFor="dhp-q" hint={t.searchHint}>
              <Input id="dhp-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPh} />
            </Field>
            <p className="text-xs text-text-tertiary" aria-live="polite">
              {q.trim().length >= 2 ? fmt(t.found, { n: String(hits.length) }) : ""}
            </p>
            <div className="space-y-6 divide-y divide-border">
              {hits.map((x) => (
                <div key={String(x.v.n)} className="pt-4 first:pt-0">
                  <VerseBlock v={x.v} title={x.title} />
                </div>
              ))}
            </div>
          </section>
        )}
        {doc && <Attribution doc={doc} label={t.source} />}
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
          <Toggle label={t.showPali} v={s.pali} set={(v) => set({ pali: v || !s.english })} />
          <Toggle label={t.showEnglish} v={s.english} set={(v) => set({ english: v || !s.pali })} />
          <Toggle label={t.darkImage} v={s.dark} set={(v) => set({ dark: v })} />
        </Group>
        <p className="text-xs text-text-tertiary">{fmt(t.dayNote, { d: isoDay(EPOCH) })}</p>
      </SettingsPanel>
    </div>
  );
}
