"use client";
// Books of the Bible: every book in Protestant, Catholic and Eastern Orthodox order, grouped by section,
// with chapter counts and which traditions include it; a comparison of the three canons; and a drill to
// learn the order ("which book comes next?") with a running score.
import { useMemo, useState } from "react";
import { Check as CheckIcon, Download, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { num, pageLang, toCsv } from "./_faith/format";
import { BOOKS, bookName, orderFor, type Book, type Canon } from "./_christian/books";
import { Note } from "./_christian/ui";

const CANONS: Canon[] = ["P", "C", "O"];
/** Where the deuterocanonical books sit in Catholic and Orthodox Bibles. */
const DC_SECTION: Record<string, string> = { wis: "wisdom", sir: "wisdom", ps2: "wisdom", man: "wisdom", bar: "major" };
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const shuffle = <T,>(a: T[]) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

export default function BooksOfTheBible({ t }: ToolProps) {
  const lang = pageLang();
  const [canon, setCanon] = useState<Canon>("P");
  const [q, setQ] = useState("");
  const list = orderFor(canon);
  const chOf = (b: Book) => (canon !== "P" && b.catholicCh ? b.catholicCh : b.ch);
  const name = (b: Book) => bookName(b.id, lang);
  const k = fold(q.trim());
  const shown = k ? list.filter((b) => [b.en, b.es, b.fr, b.ar, ...b.abbr].some((n) => fold(n).includes(k))) : list;

  const groups: { section: string; books: Book[] }[] = [];
  for (const b of shown) {
    const sec = b.t === "DC" ? (DC_SECTION[b.id] ?? "history") : b.section;
    const last = groups[groups.length - 1];
    if (last && last.section === sec) last.books.push(b);
    else groups.push({ section: sec, books: [b] });
  }
  const ot = list.filter((b) => b.t !== "NT");
  const nt = list.filter((b) => b.t === "NT");
  const chapters = list.reduce((a, b) => a + chOf(b), 0);

  const exportCsv = () => {
    const rows: (string | number)[][] = [[t.colN, t.colBook, t.colTestament, t.colChapters, t.colP, t.colC, t.colO]];
    list.forEach((b, i) => rows.push([i + 1, name(b), t["t_" + b.t], chOf(b), b.canon.includes("P") ? "x" : "", b.canon.includes("C") ? "x" : "", b.canon.includes("O") ? "x" : ""]));
    download(toCsv(rows), `books-of-the-bible-${canon.toLowerCase()}.csv`, "text/csv;charset=utf-8");
  };

  // Books not in all three canons, for the comparison table.
  const differ = BOOKS.filter((b) => b.canon.length > 0 && b.canon.length < 3);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="panel space-y-3">
        <Segmented label={t.canon} showLabel value={canon} onChange={setCanon} options={CANONS.map((c) => ({ value: c, label: t["canon_" + c] }))} />
        <Stats>
          <Stat label={t.books} value={num(list.length, lang)} hint={fmt(t.split, { ot: num(ot.length, lang), nt: num(nt.length, lang) })} />
          <Stat label={t.chapters} value={num(chapters, lang)} />
        </Stats>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <Input label={t.filter} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.filterPlaceholder} dir="auto" />
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={exportCsv}>
            <Download size={15} aria-hidden="true" />
            {t.csv}
          </Button>
        </div>
      </div>

      <section className="panel space-y-4" aria-label={t["canon_" + canon]}>
        {groups.map((g, gi) => (
          <div key={gi}>
            <h2 className="mb-1.5 text-sm font-semibold text-text-primary">{t["sec_" + g.section]}</h2>
            <ol className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              {g.books.map((b) => (
                <li key={b.id} className="flex items-baseline gap-2 text-sm">
                  <span className="w-7 shrink-0 text-end text-xs text-text-tertiary">{num(list.indexOf(b) + 1, lang)}</span>
                  <span className="min-w-0 text-text-primary">{name(b)}</span>
                  <span className="ms-auto shrink-0 text-xs text-text-tertiary">{fmt(t.ch, { n: num(chOf(b), lang) })}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
        {shown.length === 0 && <p className="text-sm text-text-tertiary">{t.noMatch}</p>}
      </section>

      <section className="panel space-y-2" aria-label={t.compare}>
        <h2 className="text-sm font-semibold text-text-primary">{t.compare}</h2>
        <p className="text-sm text-text-secondary">{t.compareIntro}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-start text-xs text-text-tertiary">
                <th className="py-1 text-start font-normal">{t.colBook}</th>
                {CANONS.map((c) => (
                  <th key={c} className="px-2 py-1 text-center font-normal">
                    {t["canonShort_" + c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {differ.map((b) => (
                <tr key={b.id}>
                  <td className="py-1.5 text-text-primary">{name(b)}</td>
                  {CANONS.map((c) => (
                    <td key={c} className="px-2 text-center">
                      {b.canon.includes(c) ? <CheckIcon size={15} className="inline text-semantic-success" aria-label={t.yes} /> : <X size={14} className="inline text-text-tertiary" aria-label={t.no} />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-text-tertiary">{t.compareNote}</p>
      </section>

      <Drill t={t} list={list} name={name} />
      <Note>{t.note}</Note>
    </div>
  );
}

function Drill({ t, list, name }: { t: Record<string, string>; list: Book[]; name: (b: Book) => string }) {
  const make = () => {
    const i = Math.floor(Math.random() * (list.length - 1));
    const right = list[i + 1];
    const near = list.filter((b) => b !== right && b !== list[i] && Math.abs(list.indexOf(b) - i) <= 6);
    return { i, options: shuffle([right, ...shuffle(near).slice(0, 3)]) };
  };
  const [qz, setQz] = useState(make);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, asked: 0 });
  // A new canon order means a new question.
  const key = list.map((b) => b.id).join();
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setQz(make());
    setPicked(null);
  }
  const cur = list[qz.i];
  const right = list[qz.i + 1];
  const answer = (id: string) => {
    if (picked) return;
    setPicked(id);
    setScore((s) => ({ right: s.right + (id === right?.id ? 1 : 0), asked: s.asked + 1 }));
  };
  const opts = useMemo(() => qz.options, [qz]);
  if (!cur || !right) return null;
  return (
    <section className="panel space-y-3" aria-label={t.drill}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{t.drill}</h2>
        <span className="text-xs text-text-tertiary">{fmt(t.score, { right: score.right, asked: score.asked })}</span>
      </div>
      <p className="text-lg text-text-primary">{fmt(t.whichNext, { book: name(cur) })}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-live="polite">
        {opts.map((b) => {
          const state = picked ? (b.id === right.id ? "right" : b.id === picked ? "wrong" : "") : "";
          return (
            <Button key={b.id} type="button" variant="secondary" onClick={() => answer(b.id)} className={state === "right" ? "border-semantic-success" : state === "wrong" ? "border-semantic-error" : ""} aria-pressed={picked === b.id}>
              {state === "right" && <CheckIcon size={15} aria-hidden="true" className="text-semantic-success" />}
              {state === "wrong" && <X size={15} aria-hidden="true" className="text-semantic-error" />}
              {name(b)}
            </Button>
          );
        })}
      </div>
      {picked && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-text-secondary">{picked === right.id ? t.correct : fmt(t.wrong, { book: name(right) })}</p>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setQz(make());
              setPicked(null);
            }}
          >
            {t.nextQuestion}
          </Button>
        </div>
      )}
    </section>
  );
}
