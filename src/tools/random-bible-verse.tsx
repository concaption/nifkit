"use client";
// Random Bible Verse: a verse picked at random (each verse equally likely) from the whole Bible, one
// Testament, a group of books or a single book, in a public-domain translation. Show the verses around
// it, copy it, and keep a short list of the verses drawn this session.
import { useMemo, useState } from "react";
import { Shuffle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, fmt, type ToolProps } from "./kit";
import { pageLang } from "./_faith/format";
import { BibleAttribution, TranslationSelect, VerseText, defaultTranslation, displayBook, plainVerse, refLabel, useBibleBook, useBibleIndex, type IndexBook, type TrId } from "./_christian/bible";
import { BOOK } from "./_christian/books";
import { useStored } from "./_christian/ui";

const SCOPES = ["all", "ot", "nt", "gospels", "wisdom", "pauline", "book"] as const;
type Scope = (typeof SCOPES)[number];
type Pick = { book: string; ch: number; v: number };

const rand = (n: number) => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
};

function inScope(b: IndexBook, s: Scope, one: string, dc: boolean) {
  const x = BOOK[b.id];
  if (!x) return false;
  if (s === "book") return b.id === one;
  if (x.t === "DC" && !dc) return false;
  if (s === "all") return true;
  if (s === "ot") return x.t !== "NT";
  if (s === "nt") return x.t === "NT";
  if (s === "gospels") return x.section === "gospels";
  if (s === "wisdom") return x.section === "wisdom";
  return x.section === "pauline";
}

export default function RandomBibleVerse({ t, c }: ToolProps) {
  const lang = pageLang();
  const [tr, setTr] = useStored<TrId | "">("nifkit:christian:random-tr", "");
  const [scope, setScope] = useStored<Scope>("nifkit:christian:random-scope", "all");
  const [one, setOne] = useState("psa");
  const [dc, setDc] = useState(false);
  const [ctx, setCtx] = useState(false);
  const [cur, setCur] = useState<Pick | null>(null);
  const [hist, setHist] = useState<Pick[]>([]);
  const trId = tr || defaultTranslation(lang);
  const { data: idx } = useBibleIndex(trId);
  const pool = useMemo(() => (idx ? idx.books.filter((b) => inScope(b, scope, one, dc)) : []), [idx, scope, one, dc]);
  const total = pool.reduce((s, b) => s + b.v.reduce((a, n) => a + n, 0), 0);

  const draw = () => {
    if (!total) return;
    let k = rand(total);
    for (const b of pool)
      for (let i = 0; i < b.v.length; i++) {
        if (k < b.v[i]) {
          const p = { book: b.id, ch: b.c ? b.c[i] : i + 1, v: k + 1 };
          setCur(p);
          setHist((h) => [p, ...h].slice(0, 10));
          return;
        }
        k -= b.v[i];
      }
  };

  const { doc, loading, error } = useBibleBook(trId, cur?.book ?? null);
  const sec = cur && doc?.sections.find((s) => s.id === String(cur.ch));
  const vi = sec ? sec.verses.findIndex((v) => +v.n === cur!.v) : -1;
  // Fall back to the nth verse when an edition labels verses unusually.
  const verseIdx = vi >= 0 ? vi : sec && cur ? Math.min(cur.v - 1, sec.verses.length - 1) : -1;
  const shown = sec && verseIdx >= 0 ? (ctx ? sec.verses.slice(Math.max(0, verseIdx - 2), verseIdx + 3) : [sec.verses[verseIdx]]) : [];
  const main = sec && verseIdx >= 0 ? sec.verses[verseIdx] : null;
  const ref = cur && main ? refLabel(displayBook(cur.book, lang, idx), cur.ch, main.n) : "";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <TranslationSelect label={t.translation} value={trId} onChange={setTr} />
          <Select label={t.from} value={scope} onChange={(v) => setScope(v as Scope)} searchable={false} options={SCOPES.map((s) => ({ value: s, label: t["scope_" + s] }))} containerClassName="min-w-48" />
          {scope === "book" && idx && <Select label={t.book} value={one} onChange={setOne} options={idx.books.map((b) => ({ value: b.id, label: displayBook(b.id, lang, idx) }))} containerClassName="min-w-48" />}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {scope !== "book" && scope !== "nt" && idx?.books.some((b) => BOOK[b.id]?.t === "DC") && <Check label={t.includeDc} v={dc} set={setDc} />}
          <Check label={t.context} v={ctx} set={setCtx} />
        </div>
        <Button type="button" onClick={draw} disabled={!total}>
          <Shuffle size={16} aria-hidden="true" />
          {cur ? t.another : t.draw}
        </Button>
        {idx && <p className="text-xs text-text-tertiary">{fmt(t.poolSize, { n: total.toLocaleString(lang), books: pool.length })}</p>}
      </div>

      {cur && (
        <section className="panel space-y-3" aria-live="polite">
          {loading && <p className="text-sm text-text-tertiary">{t.loading}</p>}
          {error && <p className="text-sm text-semantic-error">{t.loadError}</p>}
          {doc && main && (
            <>
              <div lang={doc.lang} dir={doc.dir ?? "auto"} className="space-y-1">
                {shown.map((v) => (
                  <p key={String(v.n)} className={v === main ? "text-2xl leading-relaxed text-text-primary" : "text-base leading-relaxed text-text-tertiary"}>
                    {ctx && (
                      <sup className="me-1 text-xs" dir="ltr">
                        {v.n}
                      </sup>
                    )}
                    <VerseText text={v.text} />
                  </p>
                ))}
              </div>
              <p className="font-semibold text-text-primary">{ref}</p>
              <CopyButton text={`${plainVerse(main.text)}\n\n${ref} (${doc.edition})`} c={c} />
              {idx && <BibleAttribution idx={idx} label={t.source} />}
            </>
          )}
        </section>
      )}

      {hist.length > 1 && (
        <section className="panel space-y-2" aria-label={t.history}>
          <h2 className="text-sm font-semibold text-text-primary">{t.history}</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {hist.slice(1).map((h, i) => (
              <li key={i}>
                <button type="button" onClick={() => setCur(h)} className="rounded-full border border-border px-3 py-1 text-text-secondary hover:bg-surface-section">
                  {refLabel(displayBook(h.book, lang, idx), h.ch, h.v)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
