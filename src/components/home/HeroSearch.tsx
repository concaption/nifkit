"use client";
import { useEffect, useState } from "react";
import { Mic, Search } from "@/components/icons";
import { openPalette } from "@/components/CommandPalette";
import { voiceSupported } from "@/lib/voice";

/** Big search field in the home hero. It opens the command palette, which has the full search engine. The mic opens it listening. */
export default function HeroSearch({ placeholder, voiceLabel }: { placeholder: string; voiceLabel: string }) {
  const [mac, setMac] = useState(true);
  const [voice, setVoice] = useState(false);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    setVoice(voiceSupported());
  }, []);
  return (
    <div className="relative w-full max-w-xl">
      <button
        type="button"
        onClick={() => openPalette()}
        aria-haspopup="dialog"
        className={`group flex h-14 w-full items-center gap-3 rounded-2xl border border-border bg-surface-card px-4 text-start shadow-card transition-[border-color,box-shadow] duration-150 hover:border-brand-primary/50 hover:shadow-[0_0_0_4px_rgb(var(--fx-brand-primary)/0.08)] focus-visible:shadow-focus focus-visible:outline-none ${voice ? "pe-14" : ""}`}
      >
        <Search size={20} aria-hidden="true" className="shrink-0 text-text-tertiary transition-colors group-hover:text-brand-primary" />
        <span className="min-w-0 flex-1 truncate text-[15px] text-text-tertiary">{placeholder}</span>
        <kbd className="hidden shrink-0 rounded-md border border-border bg-surface-section px-1.5 py-0.5 font-sans text-[12px] font-medium text-text-secondary sm:inline-block" dir="ltr">
          {mac ? "⌘" : "Ctrl"} K
        </kbd>
      </button>
      {voice && (
        <button
          type="button"
          onClick={() => openPalette({ voice: true })}
          aria-label={voiceLabel}
          title={voiceLabel}
          className="absolute end-2.5 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-xl text-text-tertiary transition-colors hover:bg-surface-section hover:text-brand-primary focus-visible:shadow-focus focus-visible:outline-none"
        >
          <Mic size={20} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
