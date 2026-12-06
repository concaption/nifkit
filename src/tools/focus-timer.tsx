"use client";
import FocusStats from "@/components/start/focus/FocusStats";
import Mixer from "@/components/start/focus/Mixer";
import Pomodoro from "@/components/start/focus/Pomodoro";
import { type ToolProps } from "./kit";
import { intlLocale } from "@/lib/i18n";

// Pomodoro + ambient mixer + focus stats on one page. Shares its timer, mix and history with the Start page.
export default function FocusTimer({ t }: ToolProps) {
  const locale = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || "en" : "en";
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel" aria-label={t.timerTitle}>
          <Pomodoro s={t} hotkey mode="focus-timer" />
          <p className="mt-3 text-center text-[12px] text-text-tertiary touch:hidden">{t.hotkey}</p>
        </section>
        <section className="panel space-y-3" aria-labelledby="ft-sounds">
          <h2 id="ft-sounds" className="text-[14px] font-semibold text-text-primary">
            {t.soundsTitle}
          </h2>
          <Mixer s={t} compact />
        </section>
      </div>
      <section className="panel space-y-3" aria-labelledby="ft-stats">
        <h2 id="ft-stats" className="text-[14px] font-semibold text-text-primary">
          {t.statsTitle}
        </h2>
        <FocusStats s={t} locale={locale} />
      </section>
    </div>
  );
}
