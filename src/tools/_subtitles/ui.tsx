"use client";
// Shared input/output panes for the subtitles pack.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { FileText } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { CopyButton, DownloadButton, ErrorText, PaneHeader, baseName, fmt, type Common, useRecordFiles } from "../kit";
import { decodeSubtitleBytes, parseSubs, shortTime, totalDuration, type ParsedSubs } from "./core";

export const SUB_ACCEPT = ".srt,.vtt,.webvtt,.txt,text/vtt,application/x-subrip";

/** Text state for one subtitle input, plus the file name it came from. */
export function useSubText(initial = "") {
  const [text, setText] = useState(initial);
  const [name, setName] = useState("");
  const parsed = useMemo<ParsedSubs | null>(() => (text.trim() ? parseSubs(text) : null), [text]);
  const load = async (f: File) => {
    setText(decodeSubtitleBytes(await f.arrayBuffer()));
    setName(f.name);
  };
  return { text, setText, name, setName, parsed, load };
}
export type SubText = ReturnType<typeof useSubText>;

/** Words every subtitle tool shares; each tool's `t` block carries them. */
export const SUB_KEYS = ["openFile", "sample", "cues", "duration", "noCues", "skipped", "pastePlaceholder"] as const;

/** Textarea with "Open file" and "Sample" buttons and a cue count line. Accepts dropped files too. */
export function SubInput({ sub, t, c, label, sample, id, accept = SUB_ACCEPT, showInfo = true }: { sub: SubText; t: Record<string, string>; c: Common; label?: ReactNode; sample?: string; id?: string; accept?: string; showInfo?: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const record = useRecordFiles({ accept, restore: (fs) => sub.load(fs[0]) });
  const p = sub.parsed;
  return (
    <div className="min-w-0">
      <PaneHeader label={label ?? c.input} htmlFor={id}>
        <input
          ref={file}
          type="file"
          accept={accept}
          className="hidden"
          aria-label={t.openFile}
          onChange={(e) => {
            const f = record(e.target.files)[0];
            if (f) sub.load(f);
            e.target.value = "";
          }}
        />
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => file.current?.click()}>
          <FileText size={15} aria-hidden="true" />
          {t.openFile}
        </Button>
        {sample && (
          <Button type="button" size="sm" variant="ghost" onClick={() => (sub.setText(sample), sub.setName(""))}>
            {t.sample}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" disabled={!sub.text} onClick={() => (sub.setText(""), sub.setName(""))}>
          {c.clear}
        </Button>
      </PaneHeader>
      <textarea
        id={id}
        className={`code-field ${over ? "border-brand-primary" : ""}`}
        value={sub.text}
        onChange={(e) => sub.setText(e.target.value)}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          const f = record(e.dataTransfer.files)[0];
          setOver(false);
          if (f) {
            e.preventDefault();
            sub.load(f);
          }
        }}
        spellCheck={false}
        dir="auto"
        placeholder={t.pastePlaceholder}
        aria-label={typeof label === "string" ? label : c.input}
      />
      <p className="mt-1 text-xs tabular-nums text-text-tertiary" aria-live="polite">
        {p && showInfo
          ? p.cues.length
            ? [`${p.format.toUpperCase()}`, `${p.cues.length} ${t.cues}`, `${t.duration} ${shortTime(totalDuration(p.cues))}`, sub.name, p.skipped ? fmt(t.skipped, { n: p.skipped }) : ""].filter(Boolean).join(" · ")
            : t.noCues
          : "\u00a0"}
      </p>
    </div>
  );
}

/** Read-only result pane with copy and download. */
export function SubOutput({ value, c, label, filename, error, extra }: { value: string; c: Common; label?: ReactNode; filename: string; error?: string | null; extra?: ReactNode }) {
  return (
    <div className="min-w-0">
      <PaneHeader label={label ?? c.output}>
        {extra}
        <DownloadButton data={value} filename={filename} c={c} />
        <CopyButton text={value} c={c} />
      </PaneHeader>
      <textarea className="code-field bg-surface-section" value={value} readOnly spellCheck={false} dir="auto" aria-label={typeof label === "string" ? label : c.output} />
      <ErrorText msg={error} />
    </div>
  );
}

/** Output file name from the input's name: "movie.srt" -> "movie-shifted.srt". */
export function outName(sub: SubText, suffix: string, ext: string) {
  const base = sub.name ? baseName(sub.name) : "subtitles";
  return `${base}${suffix}.${ext}`;
}
