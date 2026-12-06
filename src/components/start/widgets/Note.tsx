"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { StickyNote } from "@/components/icons";
import { Textarea } from "@/components/ui/Textarea";
import { NOTE_KEY } from "@/lib/start";
import { Label, type Ui } from "./common";

export default function QuickNote({ ui }: { ui: Ui }) {
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    try {
      setText(localStorage.getItem(NOTE_KEY) || "");
    } catch {}
  }, []);
  const save = useCallback((v: string) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      try {
        if (v) localStorage.setItem(NOTE_KEY, v);
        else localStorage.removeItem(NOTE_KEY);
      } catch {}
    }, 300);
  }, []);
  return (
    <section>
      <Label icon={<StickyNote size={13} aria-hidden="true" />}>{ui.startNote}</Label>
      <Textarea
        value={text}
        rows={4}
        dir="auto"
        aria-label={ui.startNote}
        placeholder={ui.startNotePlaceholder}
        onChange={(e) => {
          setText(e.target.value);
          save(e.target.value);
        }}
        className="start-card start-field bg-surface-card/90 text-[14px] leading-6"
      />
    </section>
  );
}
