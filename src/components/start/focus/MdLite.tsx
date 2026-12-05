"use client";
// "Markdown-lite" for flashcards: **bold**, *italic*, `code`, ==highlight==, "- " bullet lines and line breaks.
// Builds React nodes (never innerHTML), so card text can't inject markup.
import { Fragment, type ReactNode } from "react";

const TOKEN = /(\*\*[^*\n]+\*\*|`[^`\n]+`|==[^=\n]+==|\*[^*\n]+\*|_[^_\n]+_)/g;

function inline(text: string, key: string): ReactNode[] {
  return text.split(TOKEN).map((part, i) => {
    const k = `${key}-${i}`;
    if (/^\*\*.+\*\*$/.test(part)) return <strong key={k}>{part.slice(2, -2)}</strong>;
    if (/^`.+`$/.test(part))
      return (
        <code key={k} dir="ltr" className="rounded bg-surface-section px-1 font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    if (/^==.+==$/.test(part))
      return (
        <mark key={k} className="rounded bg-amber-200/60 px-0.5 text-inherit dark:bg-amber-400/30">
          {part.slice(2, -2)}
        </mark>
      );
    if (/^(\*.+\*|_.+_)$/.test(part)) return <em key={k}>{part.slice(1, -1)}</em>;
    return <Fragment key={k}>{part}</Fragment>;
  });
}

export default function MdLite({ text, className }: { text: string; className?: string }) {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  let list: ReactNode[] = [];
  const flush = (k: number) => {
    if (list.length) out.push(<ul key={`ul${k}`} className="my-1 list-disc space-y-0.5 ps-5 text-start">{list}</ul>);
    list = [];
  };
  lines.forEach((l, i) => {
    const m = /^\s*[-*•]\s+(.*)$/.exec(l);
    if (m) return void list.push(<li key={i}>{inline(m[1], `l${i}`)}</li>);
    flush(i);
    out.push(
      l.trim() ? (
        <p key={i} className="min-h-[1em]">
          {inline(l, `p${i}`)}
        </p>
      ) : (
        <div key={i} className="h-2" />
      ),
    );
  });
  flush(lines.length);
  return (
    <div className={className} dir="auto">
      {out}
    </div>
  );
}
