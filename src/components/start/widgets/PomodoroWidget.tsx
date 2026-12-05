"use client";
// Start page "Pomodoro" widget (loaded on demand). The timer profile comes from the active mode.
import { Timer } from "@/components/icons";
import Pomodoro from "@/components/start/focus/Pomodoro";
import { updateMode } from "@/lib/focus/modes";
import { cn } from "@/lib/utils";
import { CARD, Label, pick, type Ui } from "./common";

export default function PomodoroWidget({ ui, modeId, titleCountdown, compact }: { ui: Ui; modeId: string; titleCountdown: boolean; compact: boolean }) {
  return (
    <section>
      <Label icon={<Timer size={13} aria-hidden="true" />}>{ui.startW_pomodoro}</Label>
      <div className={cn(CARD, compact ? "p-3" : "p-4")}>
        <Pomodoro s={pick(ui, "startF_")} compact titleCountdown={titleCountdown} mode={modeId} onProfile={(timer) => updateMode(modeId, { timer })} />
      </div>
    </section>
  );
}
