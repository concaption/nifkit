"use client";
import Habits from "@/components/start/focus/Habits";
import { type ToolProps } from "./kit";
import { intlLocale } from "@/lib/i18n";

// Habit tracker: habits with weekly targets, a weekly check-in grid, streaks, 12-week history and JSON
// export/import. Stored in this browser's IndexedDB and shared with the Start page habits widget.
export default function HabitTracker({ t }: ToolProps) {
  const locale = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || "en" : "en";
  return (
    <div className="space-y-4">
      <section className="panel" aria-label={t.title}>
        <Habits s={t} locale={locale} full />
      </section>
      <p className="text-[12.5px] leading-5 text-text-tertiary">{t.localNote}</p>
    </div>
  );
}
