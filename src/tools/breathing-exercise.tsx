"use client";
import Breathing from "@/components/start/focus/Breathing";
import { type ToolProps } from "./kit";

// Guided breathing: box, 4-7-8, coherent and custom rhythms with an animated circle and optional soft tones.
// Shares its engine and saved settings with the Start page breathing widget.
export default function BreathingExercise({ t }: ToolProps) {
  return (
    <div className="space-y-4">
      <section className="panel" aria-label={t.title}>
        <Breathing s={t} />
      </section>
      <section className="panel space-y-3" aria-labelledby="be-about">
        <h2 id="be-about" className="text-[14px] font-semibold text-text-primary">
          {t.aboutTitle}
        </h2>
        <dl className="grid gap-3 sm:grid-cols-3">
          {(["box", "478", "coherent"] as const).map((k) => (
            <div key={k} className="rounded-xl bg-surface-section p-3">
              <dt className="text-[13.5px] font-semibold text-text-primary">{t[`p_${k}`]}</dt>
              <dd className="mt-1 text-[13px] leading-5 text-text-secondary">{t[`about_${k}`]}</dd>
            </div>
          ))}
        </dl>
        <p className="text-[12.5px] leading-5 text-text-tertiary">{t.safety}</p>
      </section>
    </div>
  );
}
