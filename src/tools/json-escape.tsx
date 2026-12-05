"use client";
import { useState } from "react";
import { Check, type ToolProps } from "./kit";
import { TextIO } from "./_data/ui";

export function escapeJson(s: string, o: { quotes: boolean; ascii: boolean; slash: boolean }) {
  let out = JSON.stringify(s);
  if (o.ascii) out = out.replace(/[\u007f-\uffff]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  if (o.slash) out = out.replace(/\//g, "\\/");
  return o.quotes ? out : out.slice(1, -1);
}

export default function JsonEscape({ t, c }: ToolProps) {
  const [quotes, setQuotes] = useState(true);
  const [ascii, setAscii] = useState(false);
  const [slash, setSlash] = useState(false);
  return (
    <TextIO
      t={t}
      c={c}
      outName="escaped.txt"
      outDir="ltr"
      initial={'He said "hello"\nPath: C:\\temp\tdone ✓'}
      controls={
        <>
          <Check label={t.quotes} v={quotes} set={setQuotes} />
          <Check label={t.ascii} v={ascii} set={setAscii} />
          <Check label={t.slash} v={slash} set={setSlash} />
        </>
      }
      transform={(s) => escapeJson(s, { quotes, ascii, slash })}
    />
  );
}
