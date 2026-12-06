"use client";
// Bible Reader: read any book and chapter of six public-domain Bibles (KJV with Apocrypha, World English
// Bible with Deuterocanon, Douay-Rheims, Reina-Valera 1909, Louis Segond 1910, Smith-Van Dyck Arabic). Go
// to a reference ("John 3:16", "1 Cor 13"), step through chapters, search the open book, and copy a
// chapter or selected verses. Each book is loaded on demand.
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CopyButton, fmt, type ToolProps } from "./kit";
import { num, pageLang } from "./_faith/format";
import { BibleAttribution, TranslationSelect, VerseText, chaptersOf, defaultTranslation, displayBook, plainVerse, refLabel, useBibleBook, useBibleIndex, type TrId } from "./_christian/bible";
import { parseRef } from "./_christian/books";
import { useStored } from "./_christian/ui";

type Pos = { book: string; ch: number; v1?: number; v2?: number };
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ًͯ-ْ]/g, "");

export default function BibleReader({ t, c }: ToolProps) {
  const lang = pageLang();
  const [tr, setTr] = useStored<TrId | "">("nifkit:christian:reader-tr", "");
  const [pos, setPos] = useStored<Pos>("nifkit:christian:reader-pos", { book: "jhn", ch: 1 });
  const [go, setGo] = useState("");
  const [goErr, setGoErr] = useState("");
  const [q, setQ] = useState("");
  const trId = tr || defaultTranslation(lang);
  const { data: idx, error: idxErr } = useBibleIndex(trId);
  const ib = idx?.books.find((b) => b.id === pos.book) ?? idx?.books.find((b) => b.id === "jhn") ?? idx?.books[0];
  const chapters = ib ? chaptersOf(ib) : [];
  const ch = ib && chapters.includes(pos.ch) ? pos.ch : chapters[0] ?? 1;
  const { doc, loading, error } = useBibleBook(trId, ib?.id ?? null);
  const sec = doc?.sections.find((s) => s.id === String(ch));
  const name = ib ? displayBook(ib.id, lang, idx) : "";

  // Scroll to the first highlighted verse after a "go to".
  useEffect(() => {
    if (pos.v1 && sec) document.getElementById(`v-${pos.v1}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [pos.v1, sec]);

  const step = (n: number) => {
    if (!idx || !ib) return;
    const i = chapters.indexOf(ch) + n;
    if (i >= 0 && i < chapters.length) return setPos({ book: ib.id, ch: chapters[i] });
    const bi = idx.books.indexOf(ib) + n;
    const nb = idx.books[bi];
    if (!nb) return;
    const cs = chaptersOf(nb);
    setPos({ book: nb.id, ch: n > 0 ? cs[0] : cs[cs.length - 1] });
  };

  const submitGo = () => {
    const r = parseRef(go);
    if (!r || !idx) return setGoErr(t.refUnknown);
    const b = idx.books.find((x) => x.id === r.book.id);
    if (!b) return setGoErr(fmt(t.notInEdition, { book: displayBook(r.book.id, lang) }));
    if (!chaptersOf(b).includes(r.ch)) return setGoErr(fmt(t.noChapter, { book: displayBook(b.id, lang, idx), ch: r.ch }));
    setGoErr("");
    setQ("");
    setPos({ book: b.id, ch: r.ch, v1: r.v1, v2: r.v2 });
  };

  const hits = useMemo(() => {
    const k = fold(q.trim());
    if (!doc || k.length < 3) return [];
    const out: { ch: string; n: string | number; text: string }[] = [];
    for (const s of doc.sections) for (const v of s.verses) if (fold(plainVerse(v.text)).includes(k)) out.push({ ch: s.id, n: v.n, text: plainVerse(v.text) });
    return out;
  }, [q, doc]);

  const hl = (n: string | number) => pos.v1 !== undefined && pos.ch === ch && +n >= pos.v1 && +n <= (pos.v2 ?? pos.v1);
  const chapterText = sec && idx ? `${sec.verses.map((v) => `${v.n} ${plainVerse(v.text)}`).join("\n")}\n\n${refLabel(name, ch)} (${idx.edition})` : "";
  const selText = sec && idx && pos.v1 ? `${sec.verses.filter((v) => hl(v.n)).map((v) => plainVerse(v.text)).join(" ")}\n\n${refLabel(name, ch, pos.v1, pos.v2)} (${idx.edition})` : "";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <TranslationSelect label={t.translation} value={trId} onChange={setTr} />
          {idx && (
            <Select label={t.book} value={ib?.id ?? ""} onChange={(v) => setPos({ book: v, ch: chaptersOf(idx.books.find((b) => b.id === v)!)[0] })} options={idx.books.map((b) => ({ value: b.id, label: displayBook(b.id, lang, idx) }))} containerClassName="min-w-48" />
          )}
          {ib && <Select label={t.chapter} value={String(ch)} onChange={(v) => setPos({ book: ib.id, ch: +v })} searchable={false} options={chapters.map((x) => ({ value: String(x), label: num(x, lang) }))} containerClassName="w-28" />}
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitGo();
          }}
        >
          <div className="min-w-56 flex-1">
            <Input label={t.goTo} value={go} onChange={(e) => setGo(e.target.value)} placeholder={t.goToPlaceholder} dir="auto" />
          </div>
          <Button type="submit" variant="secondary">
            {t.go}
          </Button>
        </form>
        {goErr && <p className="text-sm text-semantic-error">{goErr}</p>}
        {idxErr && <p className="text-sm text-semantic-error">{t.loadError}</p>}
      </div>

      <section className="panel space-y-4" aria-label={refLabel(name, ch)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold text-text-primary">{name ? fmt(t.chapterTitle, { book: name, ch: num(ch, lang) }) : ""}</h2>
          <div className="flex flex-wrap gap-2">
            {selText && <CopyButton text={selText} c={c} label={t.copyVerses} />}
            {chapterText && <CopyButton text={chapterText} c={c} label={t.copyChapter} />}
          </div>
        </div>
        {loading && <p className="text-sm text-text-tertiary">{t.loading}</p>}
        {error && <p className="text-sm text-semantic-error">{t.loadError}</p>}
        {doc && sec && (
          <div lang={doc.lang} dir={doc.dir ?? "auto"} className="space-y-1.5 text-lg leading-relaxed text-text-primary">
            {sec.verses.map((v) => (
              <p key={String(v.n)} id={`v-${v.n}`} className={hl(v.n) ? "-mx-2 rounded-lg bg-brand-primary/10 px-2" : ""}>
                <button type="button" onClick={() => setPos({ book: pos.book, ch, v1: +v.n, v2: +v.n })} className="me-1.5 align-super text-xs text-text-tertiary hover:text-brand-primary" dir="ltr" aria-label={fmt(t.selectVerse, { n: v.n })}>
                  {v.n}
                </button>
                <VerseText text={v.text} />
              </p>
            ))}
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => step(-1)}>
            <ChevronLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
            {t.prevChapter}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => step(1)}>
            {t.nextChapter}
            <ChevronRight size={15} aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </div>
        {idx && <BibleAttribution idx={idx} label={t.source} />}
      </section>

      <section className="panel space-y-3" aria-label={t.search}>
        <Input label={fmt(t.searchIn, { book: name })} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPlaceholder} dir="auto" />
        {q.trim().length >= 3 && doc && (
          <>
            <p className="text-xs text-text-tertiary" aria-live="polite">
              {fmt(t.hits, { n: hits.length })}
            </p>
            <ul className="max-h-96 space-y-2 overflow-y-auto">
              {hits.slice(0, 200).map((h) => (
                <li key={h.ch + ":" + h.n}>
                  <button type="button" onClick={() => setPos({ book: pos.book, ch: +h.ch, v1: +h.n, v2: +h.n })} className="flex w-full items-start gap-2 text-start text-sm hover:text-brand-primary">
                    <Search size={13} aria-hidden="true" className="mt-1 shrink-0 text-text-tertiary" />
                    <span>
                      <span className="font-medium text-text-primary" dir="ltr">
                        {h.ch}:{h.n}
                      </span>{" "}
                      <span lang={doc.lang} dir={doc.dir ?? "auto"} className="text-text-secondary">
                        {h.text}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
