"use client";
// Start page "Quote" widget (loaded on demand with its bundled public-domain quotes). One quote per day,
// "Next" walks forward through the list; the offset resets the next day ("nifkit:start-quote").
import { useEffect, useState } from "react";
import { useToday } from "@/lib/start-time";
import { Check, Copy, Quote, RefreshCw } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { QUOTES, dayNumber, quoteIndex } from "@/lib/focus/quotes";
import { cn } from "@/lib/utils";
import { CARD, Label, useStored, type Ui } from "./common";

type V = { day: string; off: number };
const clean = (v: unknown): V => ({ day: String((v as V)?.day ?? ""), off: Math.max(0, Math.round(Number((v as V)?.off) || 0)) % QUOTES.length });

export default function QuoteWidget({ ui, compact }: { ui: Ui; compact: boolean }) {
  const [v, save, ready] = useStored<V>("nifkit:start-quote", { day: "", off: 0 }, clean);
  const day = useToday();
  const [copied, setCopied] = useState(false);
  // The "copied" tick resets after 1.5 s (cleared on unmount).
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  if (!ready) return null;
  const off = v.day === day ? v.off : 0;
  const [text, author] = QUOTES[quoteIndex(dayNumber(), off)];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`“${text}” - ${author}`);
      setCopied(true);
    } catch {}
  };
  return (
    <section>
      <Label
        icon={<Quote size={13} aria-hidden="true" />}
        action={
          <span className="flex items-center gap-0.5">
            <IconButton label={copied ? ui.startQ_copied : ui.startQ_copy} size="sm" onClick={copy}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            </IconButton>
            <IconButton label={ui.startQ_next} size="sm" onClick={() => save({ day, off: off + 1 })}>
              <RefreshCw aria-hidden="true" />
            </IconButton>
          </span>
        }
      >
        {ui.startW_quote}
      </Label>
      <figure className={cn(CARD, compact ? "px-4 py-3" : "px-5 py-5")} lang="en" dir="ltr">
        <blockquote className={cn("text-pretty font-serif italic text-text-primary", compact ? "text-[16px] leading-7" : "text-[19px] leading-8")}>
          {"“"}
          {text}
          {"”"}
        </blockquote>
        <figcaption className="mt-2 text-[13px] text-text-secondary">{author}</figcaption>
      </figure>
      <p className="sr-only" aria-live="polite">
        {copied ? ui.startQ_copied : ""}
      </p>
    </section>
  );
}
