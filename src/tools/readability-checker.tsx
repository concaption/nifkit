"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Check, Controls, fmt, Panel, Stat, Stats, type ToolProps } from "./kit";
import { MiniStats } from "./_ai-writing/MiniStats";
import { ARTICLE } from "./_ai-writing/samples";
import { sentencesAt, syllables, wordsAt } from "./_ai-writing/text";
import { TextInput } from "./_ai-writing/TextInput";

const isWord = (w: string) => /\p{L}/u.test(w);

function analyse(text: string) {
  const ss = sentencesAt(text);
  const ws = wordsAt(text).filter((x) => isWord(x.w));
  const W = ws.length;
  const S = Math.max(1, ss.length);
  let syl = 0;
  let poly = 0;
  let complex = 0;
  let letters = 0;
  for (const { w } of ws) {
    const n = syllables(w);
    syl += n;
    if (n >= 3) {
      poly++;
      // Gunning: not proper nouns, not compounds, not 3 syllables only because of -es/-ed/-ing.
      const base = w.toLowerCase().replace(/(?:es|ed|ing)$/, "");
      if (!/^[A-Z]/.test(w) && !w.includes("-") && syllables(base) >= 3) complex++;
    }
    letters += (w.match(/[\p{L}\p{N}]/gu) ?? []).length;
  }
  if (!W) return null;
  const wps = W / S;
  const spw = syl / W;
  const flesch = 206.835 - 1.015 * wps - 84.6 * spw;
  const fk = 0.39 * wps + 11.8 * spw - 15.59;
  const fog = 0.4 * (wps + (100 * complex) / W);
  const smog = 1.043 * Math.sqrt(poly * (30 / S)) + 3.1291;
  const cli = 0.0588 * ((letters / W) * 100) - 0.296 * ((S / W) * 100) - 15.8;
  const ari = 4.71 * (letters / W) + 0.5 * wps - 21.43;
  const grades = [fk, fog, smog, cli, ari];
  const avg = grades.reduce((a, b) => a + b, 0) / grades.length;
  // Per sentence: Flesch-Kincaid grade of that sentence alone.
  const sents = ss.map((s) => {
    const sw = wordsAt(s.text).filter((x) => isWord(x.w));
    const n = sw.length;
    const sy = sw.reduce((a, x) => a + syllables(x.w), 0);
    const grade = n ? 0.39 * n + 11.8 * (sy / n) - 15.59 : 0;
    const level: 0 | 1 | 2 = n >= 14 && grade >= 14 ? 2 : n >= 10 && grade >= 10 ? 1 : 0;
    return { ...s, words: n, grade, level };
  });
  return { W, S: ss.length, syl, poly, complex, letters, flesch, fk, fog, smog, cli, ari, avg, sents };
}

export default function ReadabilityChecker({ t, c }: ToolProps) {
  const [text, setText] = useState(ARTICLE);
  const [showLong, setShowLong] = useState(true);
  const deferred = useDeferredValue(text);
  const r = useMemo(() => analyse(deferred), [deferred]);

  const fleschLabel = (f: number) => (f >= 90 ? t.f90 : f >= 80 ? t.f80 : f >= 70 ? t.f70 : f >= 60 ? t.f60 : f >= 50 ? t.f50 : f >= 30 ? t.f30 : t.f0);
  const grade = (g: number) => Math.max(0, g).toFixed(1);
  const gradeHint = (g: number) => (g <= 6 ? t.gEasy : g <= 9 ? t.gPlain : g <= 12 ? t.gHigh : g <= 16 ? t.gCollege : t.gGrad);

  // Highlighted view: hard sentences, with long words (3+ syllables) underlined inside.
  const view = useMemo(() => {
    if (!r) return null;
    const out: React.ReactNode[] = [];
    let pos = 0;
    r.sents.forEach((s, k) => {
      if (s.start > pos) out.push(<span key={`g${k}`}>{deferred.slice(pos, s.start)}</span>);
      const body = deferred.slice(s.start, s.end);
      const parts: React.ReactNode[] = [];
      if (showLong) {
        let p = 0;
        for (const w of wordsAt(body)) {
          if (!isWord(w.w) || syllables(w.w) < 3) continue;
          if (w.i > p) parts.push(body.slice(p, w.i));
          parts.push(
            <span key={w.i} className="underline decoration-brand-primary decoration-dotted decoration-2 underline-offset-4">
              {w.w}
            </span>,
          );
          p = w.i + w.w.length;
        }
        parts.push(body.slice(p));
      } else parts.push(body);
      out.push(
        <span key={`s${k}`} title={s.level ? fmt(t.sentenceGrade, { g: grade(s.grade) }) : undefined} className={cn("rounded-sm", s.level === 2 && "bg-semantic-error-muted", s.level === 1 && "bg-semantic-warning-muted")}>
          {parts}
        </span>,
      );
      pos = s.end;
    });
    if (pos < deferred.length) out.push(<span key="end">{deferred.slice(pos)}</span>);
    return out;
  }, [r, deferred, showLong, t]);

  const hard = r ? r.sents.filter((s) => s.level === 1).length : 0;
  const veryHard = r ? r.sents.filter((s) => s.level === 2).length : 0;
  const worst = r ? [...r.sents].filter((s) => s.level).sort((a, b) => b.grade - a.grade).slice(0, 5) : [];

  return (
    <div className="space-y-4">
      <TextInput value={text} set={setText} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={ARTICLE} exampleLabel={t.example} />
      {!r ? (
        <p className="text-sm text-text-tertiary">{t.empty}</p>
      ) : (
        <>
          <Stats>
            <Stat live label={t.flesch} value={r.flesch.toFixed(1)} hint={fleschLabel(r.flesch)} />
            <Stat label={t.avgGrade} value={grade(r.avg)} hint={fmt(t.ages, { a: Math.round(Math.max(0, r.avg) + 5), b: Math.round(Math.max(0, r.avg) + 6) })} />
            <Stat label={t.fk} value={grade(r.fk)} hint={gradeHint(r.fk)} />
            <Stat label={t.fog} value={grade(r.fog)} hint={gradeHint(r.fog)} />
            <Stat label={t.smog} value={grade(r.smog)} hint={r.S < 30 ? t.smogShort : gradeHint(r.smog)} />
            <Stat label={t.cli} value={grade(r.cli)} hint={gradeHint(r.cli)} />
            <Stat label={t.ari} value={grade(r.ari)} hint={gradeHint(r.ari)} />
            <Stat label={t.hardSentences} value={`${hard + veryHard}`} hint={fmt(t.hardBreakdown, { a: hard, b: veryHard })} />
          </Stats>
          <MiniStats
            className="sm:grid-cols-6"
            items={[
              [t.words, r.W.toLocaleString()],
              [t.sentences, r.S.toLocaleString()],
              [t.syllables, r.syl.toLocaleString()],
              [t.wps, (r.W / Math.max(1, r.S)).toFixed(1)],
              [t.spw, (r.syl / r.W).toFixed(2)],
              [t.complexWords, `${((r.complex / r.W) * 100).toFixed(1)}%`],
            ]}
          />
          <Controls className="py-3">
            <span className="inline-flex items-center gap-2 text-sm text-text-secondary">
              <span className="h-3 w-5 rounded-sm bg-semantic-warning-muted" aria-hidden="true" />
              {t.legendHard}
            </span>
            <span className="inline-flex items-center gap-2 text-sm text-text-secondary">
              <span className="h-3 w-5 rounded-sm bg-semantic-error-muted" aria-hidden="true" />
              {t.legendVeryHard}
            </span>
            <Check label={t.showLong} v={showLong} set={setShowLong} />
          </Controls>
          <Panel>
            <div dir="auto" className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words text-[15px] leading-7 text-text-primary">
              {view}
            </div>
          </Panel>
          {worst.length > 0 && (
            <Panel>
              <p className="mb-2 text-sm font-medium text-text-primary">{t.hardest}</p>
              <ol className="list-decimal space-y-2 ps-5 text-sm">
                {worst.map((s) => (
                  <li key={s.start} className="text-text-primary">
                    <span dir="auto">{s.text}</span>
                    <span className="ms-2 whitespace-nowrap text-xs text-text-tertiary">{fmt(t.sentenceInfo, { g: grade(s.grade), n: s.words })}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      )}
    </div>
  );
}
