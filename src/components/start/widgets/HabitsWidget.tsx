"use client";
// Start page "Habits" widget (loaded on demand): this week's check-in grid. Full editing lives in the tool.
import Link from "next/link";
import { ListChecks } from "@/components/icons";
import Habits from "@/components/start/focus/Habits";
import { cn } from "@/lib/utils";
import { ACTION, CARD, Label, pick, type Ui } from "./common";

export default function HabitsWidget({ ui, locale, compact }: { ui: Ui; locale: string; compact: boolean }) {
  return (
    <section>
      <Label
        icon={<ListChecks size={13} aria-hidden="true" />}
        action={
          <Link prefetch={false} href={`/${locale}/habit-tracker/`} className={ACTION}>
            {ui.startH_open}
          </Link>
        }
      >
        {ui.startW_habits}
      </Label>
      <div className={cn(CARD, compact ? "p-3" : "p-4")}>
        <Habits s={pick(ui, "startH_")} locale={locale} />
      </div>
    </section>
  );
}
