"use client";
// Start page "Breathing" widget (loaded on demand). During a pomodoro break it suggests a short session.
import { Activity } from "@/components/icons";
import Breathing from "@/components/start/focus/Breathing";
import { useTimer } from "@/lib/focus/pomodoro";
import { cn } from "@/lib/utils";
import { CARD, Label, pick, type Ui } from "./common";

export default function BreathingWidget({ ui, compact }: { ui: Ui; compact: boolean }) {
  const t = useTimer();
  const onBreak = t.phase !== "focus";
  return (
    <section>
      <Label icon={<Activity size={13} aria-hidden="true" />}>{ui.startW_breathing}</Label>
      <div className={cn(CARD, compact ? "p-3" : "p-4")}>
        <Breathing s={pick(ui, "startB_")} compact dense onBreak={onBreak} />
      </div>
    </section>
  );
}
