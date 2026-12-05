"use client";
// "One thing today": a single daily goal that clears itself the next day ("nifkit:start-onething").
import { useEffect, useState } from "react";
import { Check, Pencil, Target, X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { ONETHING_KEY } from "@/lib/start";
import { cn } from "@/lib/utils";
import { CARD, Label, todayKey, useStored, type Ui } from "./common";

type V = { date: string; text: string; done: boolean };
const clean = (v: unknown): V => {
  const o = v as Partial<V>;
  return { date: String(o?.date ?? ""), text: String(o?.text ?? "").slice(0, 160), done: !!o?.done };
};

export default function OneThing({ ui }: { ui: Ui }) {
  const [v, save, ready] = useStored<V>(ONETHING_KEY, { date: "", text: "", done: false }, clean);
  const [day, setDay] = useState(todayKey());
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  // Roll over at midnight even if the tab stays open.
  useEffect(() => {
    const t = setInterval(() => setDay(todayKey()), 60000);
    return () => clearInterval(t);
  }, []);
  const cur = v.date === day && v.text ? v : null;
  const set = (text: string) => {
    const t = text.trim();
    save(t ? { date: day, text: t, done: false } : { date: "", text: "", done: false });
    setEditing(false);
  };
  if (!ready) return null;
  return (
    <section>
      <Label icon={<Target size={13} aria-hidden="true" />}>{ui.startW_onething}</Label>
      <div className={cn(CARD, "p-1.5")}>
        {cur && !editing ? (
          <div className="flex items-center gap-3 px-2 py-1.5">
            <button
              type="button"
              role="checkbox"
              aria-checked={cur.done}
              aria-label={ui.startOneDone}
              onClick={() => save({ ...cur, done: !cur.done })}
              className={cn(
                "grid h-6 w-6 shrink-0 place-items-center rounded-lg border transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                cur.done ? "border-brand-primary bg-brand-primary text-white" : "border-border-hover hover:border-brand-primary",
              )}
            >
              {cur.done && <Check size={15} aria-hidden="true" />}
            </button>
            <p className={cn("min-w-0 flex-1 break-words text-[17px] font-medium", cur.done ? "text-text-tertiary line-through" : "text-text-primary")} dir="auto">
              {cur.text}
            </p>
            <IconButton label={ui.startOneEdit} size="sm" onClick={() => (setDraft(cur.text), setEditing(true))}>
              <Pencil aria-hidden="true" />
            </IconButton>
            <IconButton label={ui.startOneClear} size="sm" onClick={() => set("")}>
              <X aria-hidden="true" />
            </IconButton>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              set(draft);
            }}
            className="flex items-center gap-2 px-2"
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={ui.startOneQ}
              aria-label={ui.startOneQ}
              dir="auto"
              maxLength={160}
              enterKeyHint="done"
              className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-text-primary outline-none placeholder:text-text-tertiary"
            />
            {draft.trim() && (
              <button type="submit" className="rounded-lg px-2 py-1 text-[13px] font-medium text-brand-primary hover:underline">
                {ui.startOneSet}
              </button>
            )}
          </form>
        )}
        {cur?.done && !editing && (
          <p className="px-2 pb-1 text-[12.5px] text-semantic-success" role="status">
            {ui.startOneNice}
          </p>
        )}
      </div>
    </section>
  );
}
