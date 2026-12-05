"use client";
import { type ToolProps } from "./kit";
import { TextIO } from "./_data/ui";

export function unescapeJson(input: string, bad: string) {
  const s = input.trim();
  const quoted = s.length >= 2 && s.startsWith('"') && s.endsWith('"');
  // Accept raw control characters (pasted text with real new lines) by escaping them first.
  const body = (quoted ? s.slice(1, -1) : s).replace(/[\u0000-\u001f]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  let fixed = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "\\") {
      fixed += ch + (body[i + 1] ?? "\\");
      i++;
    } else fixed += ch === '"' ? '\\"' : ch;
  }
  try {
    const v = JSON.parse(`"${fixed}"`);
    return typeof v === "string" ? v : String(v);
  } catch {
    throw new Error(bad);
  }
}

export default function JsonUnescape({ t, c }: ToolProps) {
  return (
    <TextIO
      t={t}
      c={c}
      outName="unescaped.txt"
      initial={'"He said \\"hello\\"\\nPath: C:\\\\temp\\tdone \\u2713"'}
      transform={(s) => unescapeJson(s, t.invalid)}
    />
  );
}
