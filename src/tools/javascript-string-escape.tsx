"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Codec } from "./_encode/Codec";
import { jsEscape, jsUnescape, type JsOpts, type JsQuote } from "./_encode/escapes";
import { Check, Segmented, type ToolProps } from "./kit";

export default function JavascriptStringEscape({ t, c }: ToolProps) {
  const [quote, setQuote] = useState<JsQuote>('"');
  const [unicode, setUnicode] = useState<JsOpts["unicode"]>("keep");
  const [scriptSafe, setScriptSafe] = useState(true);
  return (
    <Codec
      t={t}
      c={c}
      encLabel={t.escape}
      decLabel={t.unescape}
      samples={{
        enc: 'const greeting = "Hello, it\'s me";\nPrice: 5€\t(tab)\n</script> ${notInterpolated}',
        dec: '"const greeting = \\"Hello, it\'s me\\";\\nPrice: 5\\u20AC\\t(tab)\\n\\x3C/script> ${notInterpolated}"',
      }}
      deps={[quote, unicode, scriptSafe]}
      outName={(m) => (m === "enc" ? "escaped.js.txt" : "text.txt")}
      transform={(s, mode) => (mode === "enc" ? jsEscape(s, { quote, unicode, scriptSafe }) : jsUnescape(s))}
      controls={(mode) =>
        mode === "enc" ? (
          <>
            <Segmented
              label={t.quote}
              showLabel
              value={quote}
              onChange={setQuote}
              options={[
                { value: '"', label: t.qDouble },
                { value: "'", label: t.qSingle },
                { value: "`", label: t.qTemplate },
                { value: "none", label: t.qNone },
              ]}
            />
            <Select
              label={t.nonAscii}
              containerClassName="w-52"
              value={unicode}
              onChange={(v) => setUnicode(v as JsOpts["unicode"])}
              options={[
                { value: "keep", label: t.uKeep },
                { value: "u", label: t.uEscape },
                { value: "ucurly", label: t.uCurly },
              ]}
            />
            <Check label={t.scriptSafe} v={scriptSafe} set={setScriptSafe} />
          </>
        ) : (
          <p className="text-sm text-text-tertiary">{t.decodeHint}</p>
        )
      }
    />
  );
}
