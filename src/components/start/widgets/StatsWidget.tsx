"use client";
// Start page "Focus stats" widget (loaded on demand, reads IndexedDB).
import { BarChart } from "@/components/icons";
import FocusStats from "@/components/start/focus/FocusStats";
import { cn } from "@/lib/utils";
import { CARD, Label, pick, type Ui } from "./common";

export default function StatsWidget({ ui, locale, compact }: { ui: Ui; locale: string; compact: boolean }) {
  return (
    <section>
      <Label icon={<BarChart size={13} aria-hidden="true" />}>{ui.startW_stats}</Label>
      <div className={cn(CARD, compact ? "p-3" : "p-4")}>
        <FocusStats s={pick(ui, "startF_")} locale={locale} compact />
      </div>
    </section>
  );
}
