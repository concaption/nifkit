"use client";
// Omikuji (おみくじ): a shrine-style fortune slip drawn with the browser's cryptographic random source, the
// traditional levels from 大吉 to 大凶 with their usual proportions, and short gentle lines per topic.
// For fun and reflection only; it is not a shrine service and makes no claims.
import { useState } from "react";
import { Info, Shuffle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { CopyButton, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { CJK_SERIF } from "./_east-asian/cycle";
import { OMIKUJI, OMIKUJI_TOPICS, cryptoWord, drawLevel, randInt } from "./_east-asian/folk";

type Slip = { level: number; no: number; lines: number[] };

function draw(): Slip {
  const level = drawLevel(cryptoWord);
  const base = OMIKUJI[level].tone;
  // Most topics follow the level's tone; one in four leans a step either way, as real slips mix their advice.
  const lines = OMIKUJI_TOPICS.map(() => {
    if (randInt(4, cryptoWord)) return base;
    return Math.max(0, Math.min(2, base + (randInt(2, cryptoWord) ? 1 : -1)));
  });
  return { level, no: randInt(100, cryptoWord) + 1, lines };
}

export default function Omikuji({ t, c }: ToolProps) {
  const [slip, setSlip] = useState<Slip | null>(null);
  const [shaking, setShaking] = useState(false);
  const go = () => {
    setShaking(true);
    setSlip(null);
    setTimeout(() => {
      setSlip(draw());
      setShaking(false);
    }, 600);
  };
  const L = slip ? OMIKUJI[slip.level] : null;
  const text = slip && L ? [`${L.ja} ${t[`l_${L.key}`]}`, ...OMIKUJI_TOPICS.map((tp, i) => `${tp.ja} ${t[`t_${tp.key}`]}: ${t[`o_${tp.key}_${slip.lines[i]}`]}`)].join("\n") : "";

  return (
    <div className="space-y-4">
      <section className="panel flex flex-col items-center gap-3 text-center">
        <div className={cn("flex h-28 w-16 items-center justify-center rounded-xl border-2 border-border bg-surface-section text-2xl motion-safe:transition-transform", shaking && "motion-safe:animate-bounce")} aria-hidden="true">
          <span lang="ja" style={{ fontFamily: CJK_SERIF }} className="[writing-mode:vertical-rl] text-text-primary">
            御神籤
          </span>
        </div>
        <Button type="button" onClick={go} disabled={shaking}>
          <Shuffle size={16} className="me-1.5" />
          {slip ? t.drawAgain : t.draw}
        </Button>
        <p className="text-xs text-text-tertiary">{t.hint}</p>
      </section>
      {slip && L && (
        <section className="panel space-y-3" aria-live="polite">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-text-tertiary">{t.slipNo.replace("{n}", String(slip.no))}</p>
              <p lang="ja" className="text-5xl font-bold text-text-primary" style={{ fontFamily: CJK_SERIF }}>
                {L.ja}
              </p>
              <p className="text-lg font-semibold text-text-primary">{t[`l_${L.key}`]}</p>
              <p className="text-sm text-text-secondary">{t[`lm_${L.key}`]}</p>
            </div>
            <CopyButton text={text} c={c} />
          </div>
          <dl className="grid gap-2 sm:grid-cols-2">
            {OMIKUJI_TOPICS.map((tp, i) => (
              <div key={tp.key} className="rounded-lg border border-border p-2.5">
                <dt className="text-xs text-text-tertiary">
                  <span lang="ja" style={{ fontFamily: CJK_SERIF }}>
                    {tp.ja}
                  </span>{" "}
                  {t[`t_${tp.key}`]}
                </dt>
                <dd className="text-sm text-text-primary">{t[`o_${tp.key}_${slip.lines[i]}`]}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-text-tertiary">{slip.level >= 5 ? t.tieNote : t.keepNote}</p>
        </section>
      )}
      <section className="panel space-y-2" aria-label={t.levels}>
        <h3 className="text-sm font-semibold text-text-primary">{t.levels}</h3>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {OMIKUJI.map((l) => (
            <li key={l.key} className="flex gap-2">
              <span lang="ja" className="w-10 font-semibold text-text-primary" style={{ fontFamily: CJK_SERIF }}>
                {l.ja}
              </span>
              <span className="text-text-secondary">
                {t[`l_${l.key}`]} · {l.w}%
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-text-tertiary">{t.levelsNote}</p>
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
