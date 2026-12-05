"use client";
import { useState } from "react";
import { Codec } from "./_encode/Codec";
import { javaEscape, javaUnescape } from "./_encode/escapes";
import { Check, type ToolProps } from "./kit";

export default function JavaStringEscape({ t, c }: ToolProps) {
  const [quotes, setQuotes] = useState(true);
  const [unicode, setUnicode] = useState(false);
  const [textBlock, setTextBlock] = useState(false);
  const [split, setSplit] = useState(false);
  return (
    <Codec
      t={t}
      c={c}
      encLabel={t.escape}
      decLabel={t.unescape}
      samples={{
        enc: 'SELECT name FROM users\nWHERE email = "ada@example.com"\tAND city = \'Zürich\'\nPath: C:\\temp\\logs',
        dec: '"SELECT name FROM users\\nWHERE email = \\"ada@example.com\\"\\tAND city = \'Z\\u00FCrich\'\\nPath: C:\\\\temp\\\\logs"',
      }}
      deps={[quotes, unicode, textBlock, split]}
      outName={(m) => (m === "enc" ? "escaped.java.txt" : "text.txt")}
      transform={(s, mode) => (mode === "enc" ? javaEscape(s, { quotes, unicode, textBlock, split }) : javaUnescape(s))}
      controls={(mode) =>
        mode === "enc" ? (
          <>
            <Check label={t.textBlock} v={textBlock} set={setTextBlock} />
            {!textBlock && <Check label={t.quotes} v={quotes} set={setQuotes} />}
            {!textBlock && <Check label={t.split} v={split} set={setSplit} />}
            <Check label={t.unicode} v={unicode} set={setUnicode} />
          </>
        ) : (
          <p className="text-sm text-text-tertiary">{t.decodeHint}</p>
        )
      }
    />
  );
}
