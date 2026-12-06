"use client";
// Bible Quiz: multiple-choice questions on the Old Testament, the New Testament and the Bible in general,
// at three levels, with the reference for each answer, a score and a review at the end. The questions are
// Nifkit's own (public/data/christian/bible-quiz/<lang>.json, loaded on demand, English fallback).
import { useState } from "react";
import { Check as CheckIcon, RotateCcw, Trophy, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Segmented, fmt, type ToolProps } from "./kit";
import { num, pageLang } from "./_faith/format";
import { useLocaleData, useStored } from "./_christian/ui";

type Q = { id: number; cat: "ot" | "nt" | "gen"; level: 1 | 2 | 3; q: string; a: string[]; ref: string };
type Bank = { lang: string; questions: Q[] };
type Cat = "all" | "ot" | "nt" | "gen";
type Lvl = "all" | "1" | "2" | "3";
type Round = { items: { q: Q; order: number[] }[]; i: number; answers: (number | null)[] };

const shuffle = <T,>(a: T[]) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

export default function BibleQuiz({ t }: ToolProps) {
  const lang = pageLang();
  const { data, error } = useLocaleData<Bank>("bible-quiz", lang);
  const [cat, setCat] = useState<Cat>("all");
  const [lvl, setLvl] = useState<Lvl>("all");
  const [len, setLen] = useState<"10" | "20">("10");
  const [round, setRound] = useState<Round | null>(null);
  const [best, setBest] = useStored<number>("nifkit:christian:quiz-best", 0);

  const pool = data ? data.questions.filter((q) => (cat === "all" || q.cat === cat) && (lvl === "all" || String(q.level) === lvl)) : [];
  const start = () => {
    const items = shuffle(pool)
      .slice(0, +len)
      .map((q) => ({ q, order: shuffle([0, 1, 2, 3]) }));
    setRound({ items, i: 0, answers: items.map(() => null) });
  };

  if (error) return <p className="text-sm text-semantic-error">{t.loadError}</p>;

  if (!round) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="panel space-y-4">
          <Segmented label={t.topic} showLabel value={cat} onChange={setCat} options={(["all", "ot", "nt", "gen"] as Cat[]).map((v) => ({ value: v, label: t["cat_" + v] }))} />
          <Segmented label={t.level} showLabel value={lvl} onChange={setLvl} options={(["all", "1", "2", "3"] as Lvl[]).map((v) => ({ value: v, label: t["lvl_" + v] }))} />
          <Segmented label={t.length} showLabel value={len} onChange={setLen} options={[{ value: "10", label: fmt(t.nQuestions, { n: 10 }) }, { value: "20", label: fmt(t.nQuestions, { n: 20 }) }]} />
          <p className="text-xs text-text-tertiary">{data ? fmt(t.available, { n: num(pool.length, lang) }) : t.loading}</p>
          <Button type="button" onClick={start} disabled={pool.length === 0}>
            {t.start}
          </Button>
          {best > 0 && <p className="text-xs text-text-tertiary">{fmt(t.best, { n: best })}</p>}
        </div>
        <p className="text-xs text-text-tertiary">{t.note}</p>
      </div>
    );
  }

  const n = round.items.length;
  const finished = round.i >= n;
  const score = round.answers.filter((a, k) => a === 0 && round.items[k]).length;

  if (finished) {
    const pct = Math.round((score / n) * 100);
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <section className="panel space-y-2 text-center" aria-live="polite">
          <Trophy size={28} aria-hidden="true" className="mx-auto text-brand-primary" />
          <p className="text-3xl font-semibold text-text-primary">{fmt(t.final, { right: num(score, lang), n: num(n, lang) })}</p>
          <p className="text-sm text-text-secondary">{pct >= 90 ? t.msgGreat : pct >= 60 ? t.msgGood : t.msgKeep}</p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Button type="button" onClick={start}>
              <RotateCcw size={15} aria-hidden="true" />
              {t.again}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setRound(null)}>
              {t.change}
            </Button>
          </div>
        </section>
        <section className="panel space-y-3" aria-label={t.review}>
          <h2 className="text-sm font-semibold text-text-primary">{t.review}</h2>
          <ol className="space-y-3 text-sm">
            {round.items.map((it, k) => (
              <li key={it.q.id} className="flex gap-2">
                {round.answers[k] === 0 ? <CheckIcon size={16} className="mt-0.5 shrink-0 text-semantic-success" aria-label={t.right} /> : <X size={16} className="mt-0.5 shrink-0 text-semantic-error" aria-label={t.wrongLabel} />}
                <div>
                  <p className="text-text-primary">{it.q.q}</p>
                  <p className="text-text-secondary">
                    {it.q.a[0]} · <span className="text-text-tertiary">{it.q.ref}</span>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    );
  }

  const it = round.items[round.i];
  const picked = round.answers[round.i];
  const answer = (choice: number) => {
    if (picked !== null) return;
    const answers = [...round.answers];
    answers[round.i] = choice;
    setRound({ ...round, answers });
  };
  const next = () => {
    const i = round.i + 1;
    if (i >= n) {
      const s = round.answers.filter((a) => a === 0).length;
      const pct = Math.round((s / n) * 100);
      if (pct > best) setBest(pct);
    }
    setRound({ ...round, i });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="panel space-y-4">
        <div className="flex items-center justify-between text-xs text-text-tertiary">
          <span>{fmt(t.qOf, { i: num(round.i + 1, lang), n: num(n, lang) })}</span>
          <span>{fmt(t.score, { n: num(score, lang) })}</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
          <div className="h-full bg-brand-primary" style={{ width: `${(round.i / n) * 100}%` }} />
        </div>
        <h2 lang={data?.lang} className="text-xl font-semibold text-text-primary">
          {it.q.q}
        </h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-live="polite">
          {it.order.map((k) => {
            const state = picked === null ? "" : k === 0 ? "right" : k === picked ? "wrong" : "";
            return (
              <Button key={k} type="button" variant="secondary" onClick={() => answer(k)} aria-pressed={picked === k} className={"h-auto min-h-10 justify-start whitespace-normal py-2 text-start " + (state === "right" ? "border-semantic-success" : state === "wrong" ? "border-semantic-error" : "")}>
                {state === "right" && <CheckIcon size={15} aria-hidden="true" className="shrink-0 text-semantic-success" />}
                {state === "wrong" && <X size={15} aria-hidden="true" className="shrink-0 text-semantic-error" />}
                <span lang={data?.lang}>{it.q.a[k]}</span>
              </Button>
            );
          })}
        </div>
        {picked !== null && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-secondary">
              {picked === 0 ? t.correct : fmt(t.answerWas, { a: it.q.a[0] })} · <span className="text-text-tertiary">{it.q.ref}</span>
            </p>
            <Button type="button" onClick={next}>
              {round.i + 1 >= n ? t.seeScore : t.next}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
