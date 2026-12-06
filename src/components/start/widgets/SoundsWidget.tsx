"use client";
// Start page "Ambient sounds" widget (loaded on demand). The mode sets the default mix; nothing autoplays.
import { Headphones } from "@/components/icons";
import Mixer from "@/components/start/focus/Mixer";
import { cn } from "@/lib/utils";
import { CARD, Label, pick, type Ui } from "./common";

export default function SoundsWidget({ ui, compact, sleep }: { ui: Ui; compact: boolean; sleep?: number }) {
  return (
    <section>
      <Label icon={<Headphones size={13} aria-hidden="true" />}>{ui.startW_sounds}</Label>
      <div className={cn(CARD, compact ? "p-3" : "p-4")}>
        <Mixer s={pick(ui, "startF_")} compact defaultSleep={sleep} collapse={6} />
      </div>
    </section>
  );
}
