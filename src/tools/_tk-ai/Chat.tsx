"use client";
// A minimal chat thread: messages, suggested questions, an input that sends on Enter (Shift+Enter for a new line).
import { useEffect, useRef, useState } from "react";
import { Send, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { ChipGroup, CopyButton, DownloadButton, type Common } from "../kit";

export type Msg = { role: "user" | "model"; text: string };
type T = Record<string, string>;

export function Chat({
  t,
  c,
  msgs,
  pending,
  busy,
  disabled,
  suggestions,
  onSend,
  onStop,
  onClear,
  filename = "chat.md",
}: {
  t: T;
  c: Common;
  msgs: Msg[];
  /** The reply being streamed. */
  pending: string | null;
  busy: boolean;
  disabled?: boolean;
  suggestions: string[];
  onSend: (q: string) => void;
  onStop: () => void;
  onClear: () => void;
  filename?: string;
}) {
  const [q, setQ] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [msgs.length, pending]);
  const send = (s: string) => {
    const v = s.trim();
    if (!v || busy || disabled) return;
    onSend(v);
    setQ("");
  };
  const md = msgs.map((m) => (m.role === "user" ? `**${t.you}:** ${m.text}` : m.text)).join("\n\n");

  return (
    <div className="space-y-3">
      {msgs.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <DownloadButton data={md} filename={filename} type="text/markdown;charset=utf-8" c={c} />
          <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={onClear} disabled={busy}>
            <Trash2 size={14} aria-hidden="true" />
            {t.clearChat}
          </Button>
        </div>
      )}
      <div className="space-y-3" aria-live="polite">
        {msgs.map((m, i) => (
          <Bubble key={i} m={m} c={c} />
        ))}
        {pending != null && <Bubble m={{ role: "model", text: pending || "..." }} c={c} streaming />}
        <div ref={end} />
      </div>
      {!msgs.length && <ChipGroup size="sm" label={t.suggest} showLabel options={suggestions.map((s, i) => ({ value: String(i), label: s }))} onPick={(v) => send(suggestions[+v])} />}
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(q);
        }}
      >
        <label className="sr-only" htmlFor="chat-q">
          {t.ask}
        </label>
        <textarea
          id="chat-q"
          className="field min-h-11 flex-1 resize-none [field-sizing:content]"
          rows={1}
          dir="auto"
          value={q}
          placeholder={t.askPh}
          disabled={disabled}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(q);
            }
          }}
        />
        {busy ? (
          <Button type="button" variant="secondary" onClick={onStop}>
            {t.stop}
          </Button>
        ) : (
          <Button type="submit" variant="primary" className="gap-1.5" disabled={!q.trim() || disabled}>
            <Send size={15} aria-hidden="true" />
            {t.send}
          </Button>
        )}
      </form>
    </div>
  );
}

function Bubble({ m, c, streaming }: { m: Msg; c: Common; streaming?: boolean }) {
  const user = m.role === "user";
  return (
    <div className={cn("flex", user ? "justify-end" : "justify-start")}>
      <div className={cn("group max-w-[92%] rounded-2xl px-4 py-2.5 text-[15px] leading-6", user ? "bg-brand-primary-light text-text-primary" : "border border-border bg-surface-card text-text-primary")}>
        <p className="whitespace-pre-wrap break-words" dir="auto">
          {m.text}
        </p>
        {!user && !streaming && (
          <div className="mt-1 flex justify-end">
            <CopyButton text={m.text} c={c} />
          </div>
        )}
      </div>
    </div>
  );
}
