"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Field, Segmented, fmt, type ToolProps } from "./kit";
import { TwoPane, useDeferredText } from "./_developer/ui";

type Style = "js" | "es6" | "python" | "css" | "html" | "htmldec" | "uplus" | "java";

const hex = (n: number, w: number, up: boolean) => {
  const s = n.toString(16).padStart(w, "0");
  return up ? s.toUpperCase() : s;
};

function escapeCp(cp: number, style: Style, up: boolean): string {
  switch (style) {
    case "js":
    case "java":
      if (cp > 0xffff) {
        const v = cp - 0x10000;
        return `\\u${hex(0xd800 + (v >> 10), 4, up)}\\u${hex(0xdc00 + (v & 0x3ff), 4, up)}`;
      }
      return `\\u${hex(cp, 4, up)}`;
    case "es6":
      return `\\u{${hex(cp, 1, up)}}`;
    case "python":
      return cp > 0xffff ? `\\U${hex(cp, 8, up)}` : cp < 0x100 ? `\\x${hex(cp, 2, up)}` : `\\u${hex(cp, 4, up)}`;
    case "css":
      return `\\${hex(cp, 1, up)} `;
    case "html":
      return `&#x${hex(cp, 1, up)};`;
    case "htmldec":
      return `&#${cp};`;
    case "uplus":
      return `U+${hex(cp, 4, true)}`;
  }
}

export function escapeText(s: string, style: Style, onlyNonAscii: boolean, up: boolean) {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (onlyNonAscii && cp < 0x80) out += ch;
    else out += escapeCp(cp, style, up) + (style === "uplus" ? " " : "");
  }
  return style === "uplus" ? out.trimEnd() : out;
}

/** Decode every common escape form found in the text; other text is kept as is. */
export function unescapeText(s: string) {
  const re = /\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})|\\U([0-9a-fA-F]{8})|\\x([0-9a-fA-F]{2})|&#[xX]([0-9a-fA-F]{1,6});|&#([0-9]{1,7});|[Uu]\+([0-9a-fA-F]{4,6})\s?|\\([0-9a-fA-F]{1,6})\s?/g;
  const raw = s.replace(re, (m, a, b, c, d, e, f, g, h) => {
    const hx: string | undefined = a ?? b ?? c ?? d ?? e ?? g ?? h;
    const v = hx !== undefined ? parseInt(hx, 16) : parseInt(f, 10);
    if (Number.isNaN(v) || v > 0x10ffff) return m;
    // keep surrogate halves as code units so pairs join below
    return v >= 0xd800 && v <= 0xdfff ? String.fromCharCode(v) : String.fromCodePoint(v);
  });
  return raw;
}

export default function UnicodeConverter({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"enc" | "dec">("enc");
  const [style, setStyle] = useState<Style>("js");
  const [onlyNon, setOnlyNon] = useState(true);
  const [up, setUp] = useState(false);
  const [input, setInput] = useState("Café ☕ 日本 😀");
  const d = useDeferredText(input);
  const output = !d ? "" : mode === "enc" ? escapeText(d, style, onlyNon, up) : unescapeText(d);
  const count = mode === "enc" ? [...d].filter((ch) => !onlyNon || ch.codePointAt(0)! >= 0x80).length : 0;
  return (
    <TwoPane
      c={c}
      input={input}
      setInput={setInput}
      output={output}
      inputLabel={mode === "enc" ? t.text : t.escaped}
      outputLabel={mode === "enc" ? t.escaped : t.text}
      placeholder={mode === "enc" ? t.placeholderText : t.placeholderEscaped}
      ltr={mode === "enc" ? "out" : "in"}
      outName={mode === "enc" ? "escaped.txt" : "text.txt"}
      note={mode === "enc" && d ? fmt(t.escapedCount, { n: count }) : null}
      controls={
        <>
          <Field label={t.direction}>
            <Segmented
              value={mode}
              onChange={(m) => {
                setInput(output);
                setMode(m);
              }}
              options={[
                { value: "enc", label: t.toEscapes },
                { value: "dec", label: t.toText },
              ]}
              label={t.direction}
            />
          </Field>
          {mode === "enc" ? (
            <>
              <Select
                label={t.style}
                containerClassName="w-72"
                value={style}
                onChange={(v) => setStyle(v as Style)}
                options={[
                  { value: "js", label: t.styleJs },
                  { value: "es6", label: t.styleEs6 },
                  { value: "java", label: t.styleJava },
                  { value: "python", label: t.stylePython },
                  { value: "css", label: t.styleCss },
                  { value: "html", label: t.styleHtml },
                  { value: "htmldec", label: t.styleHtmlDec },
                  { value: "uplus", label: t.styleUplus },
                ]}
              />
              <Check label={t.onlyNonAscii} v={onlyNon} set={setOnlyNon} />
              <Check label={t.uppercase} v={up} set={setUp} />
            </>
          ) : (
            <p className="text-sm text-text-tertiary">{t.decodeHint}</p>
          )}
        </>
      }
    />
  );
}
