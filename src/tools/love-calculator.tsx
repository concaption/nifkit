"use client";
import { useState } from "react";
import { Heart } from "@/components/icons";
import { Input } from "@/components/ui/Input";
import { Controls, CopyButton, fmt, type ToolProps } from "./kit";
import { loves } from "./_home-life/calc";

const band = (s: number) => (s >= 90 ? "b90" : s >= 75 ? "b75" : s >= 50 ? "b50" : s >= 25 ? "b25" : "b0");

export default function LoveCalculator({ t, c }: ToolProps) {
  const [a, setA] = useState("Romeo");
  const [b, setB] = useState("Juliet");
  const ok = /\p{L}/u.test(a) && /\p{L}/u.test(b);
  const res = loves(a.trim(), b.trim());
  const text = fmt(t.share, { a: a.trim(), b: b.trim(), s: res.score });

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-56">
          <Input label={t.name1} value={a} onChange={(e) => setA(e.target.value)} dir="auto" autoComplete="off" />
        </div>
        <div className="w-full sm:w-56">
          <Input label={t.name2} value={b} onChange={(e) => setB(e.target.value)} dir="auto" autoComplete="off" />
        </div>
      </Controls>
      {ok && (
        <>
          <div className="panel flex flex-col items-center gap-3 text-center" aria-live="polite">
            <Heart size={40} className="text-brand-primary" aria-hidden="true" />
            <p className="text-5xl font-semibold tabular-nums text-text-primary" dir="ltr">
              {res.score}%
            </p>
            <div className="h-2.5 w-full max-w-sm overflow-hidden rounded-full bg-surface-section" dir="ltr">
              <div className="h-full rounded-full bg-brand-primary transition-[width] duration-500" style={{ width: `${res.score}%` }} />
            </div>
            <p className="text-base text-text-primary">{t[band(res.score)]}</p>
            <CopyButton text={text} c={c} />
          </div>
          <div className="panel space-y-2 text-sm">
            <p className="font-medium text-text-primary">{t.howTitle}</p>
            <p className="text-text-secondary">{t.how}</p>
            <div className="overflow-x-auto font-mono text-[13px] leading-6 text-text-primary" dir="ltr">
              <div className="flex gap-3 text-text-tertiary">
                {[..."LOVES"].map((ch) => (
                  <span key={ch} className="w-5 text-center">
                    {ch}
                  </span>
                ))}
              </div>
              {res.rows.map((row, i) => (
                <div key={i} className="flex gap-3" style={{ paddingInlineStart: `${i * 1}rem` }}>
                  {row.map((n, j) => (
                    <span key={j} className="w-5 text-center">
                      {n}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
