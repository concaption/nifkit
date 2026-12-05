"use client";
import type { ReactNode } from "react";
import type { RegexMatch } from "./regex.worker";

/** Text with matches wrapped in <mark>, alternating two tints so neighbours stay distinct. */
export function Highlight({ text, matches }: { text: string; matches: RegexMatch[] }) {
  const out: ReactNode[] = [];
  let last = 0;
  matches.forEach((m, i) => {
    if (m.index < last) return;
    out.push(text.slice(last, m.index));
    out.push(
      <mark key={i} className={`rounded-sm px-px text-text-primary ${i % 2 ? "bg-brand-primary/30" : "bg-brand-primary/15"} ${m.text ? "" : "border-s-2 border-brand-primary"}`}>
        {m.text}
      </mark>,
    );
    last = m.end;
  });
  out.push(text.slice(last));
  return <>{out}</>;
}

/** Names of capture groups in order (null for unnamed), read from the pattern source. */
export function groupNames(pattern: string): (string | null)[] {
  const out: (string | null)[] = [];
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\") {
      i++;
      continue;
    }
    if (inClass) {
      if (ch === "]") inClass = false;
      continue;
    }
    if (ch === "[") inClass = true;
    else if (ch === "(") {
      if (pattern[i + 1] !== "?") out.push(null);
      else {
        const m = /^\(\?<([A-Za-z_$][\w$]*)>/.exec(pattern.slice(i));
        if (m) out.push(m[1]);
      }
    }
  }
  return out;
}
