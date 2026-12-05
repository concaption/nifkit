"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, CopyButton, Field, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { Table } from "./_developer-2/ui";

const CATS = ["Lu", "Ll", "Lt", "Lm", "Lo", "Mn", "Mc", "Me", "Nd", "Nl", "No", "Pc", "Pd", "Ps", "Pe", "Pi", "Pf", "Po", "Sm", "Sc", "Sk", "So", "Zs", "Zl", "Zp", "Cc", "Cf", "Cs", "Co", "Cn"];
const CAT_RE = CATS.map((k) => [k, new RegExp(`^\\p{${k}}$`, "u")] as const);
const SCRIPTS = ["Latin", "Greek", "Cyrillic", "Armenian", "Hebrew", "Arabic", "Syriac", "Thaana", "Devanagari", "Bengali", "Gurmukhi", "Gujarati", "Oriya", "Tamil", "Telugu", "Kannada", "Malayalam", "Sinhala", "Thai", "Lao", "Tibetan", "Myanmar", "Georgian", "Hangul", "Ethiopic", "Cherokee", "Khmer", "Mongolian", "Hiragana", "Katakana", "Bopomofo", "Han", "Common", "Inherited"];
const SCRIPT_RE = SCRIPTS.map((k) => [k, new RegExp(`^\\p{Script=${k}}$`, "u")] as const);

/** Names for characters that are hard to see. */
const NAMES: Record<number, string> = {
  0x00: "NULL", 0x09: "CHARACTER TABULATION", 0x0a: "LINE FEED", 0x0d: "CARRIAGE RETURN", 0x20: "SPACE", 0x7f: "DELETE", 0xa0: "NO-BREAK SPACE", 0xad: "SOFT HYPHEN",
  0x034f: "COMBINING GRAPHEME JOINER", 0x061c: "ARABIC LETTER MARK", 0x115f: "HANGUL CHOSEONG FILLER", 0x180e: "MONGOLIAN VOWEL SEPARATOR",
  0x2000: "EN QUAD", 0x2001: "EM QUAD", 0x2002: "EN SPACE", 0x2003: "EM SPACE", 0x2004: "THREE-PER-EM SPACE", 0x2005: "FOUR-PER-EM SPACE", 0x2006: "SIX-PER-EM SPACE", 0x2007: "FIGURE SPACE", 0x2008: "PUNCTUATION SPACE", 0x2009: "THIN SPACE", 0x200a: "HAIR SPACE",
  0x200b: "ZERO WIDTH SPACE", 0x200c: "ZERO WIDTH NON-JOINER", 0x200d: "ZERO WIDTH JOINER", 0x200e: "LEFT-TO-RIGHT MARK", 0x200f: "RIGHT-TO-LEFT MARK", 0x2028: "LINE SEPARATOR", 0x2029: "PARAGRAPH SEPARATOR",
  0x202a: "LEFT-TO-RIGHT EMBEDDING", 0x202b: "RIGHT-TO-LEFT EMBEDDING", 0x202c: "POP DIRECTIONAL FORMATTING", 0x202d: "LEFT-TO-RIGHT OVERRIDE", 0x202e: "RIGHT-TO-LEFT OVERRIDE", 0x202f: "NARROW NO-BREAK SPACE",
  0x205f: "MEDIUM MATHEMATICAL SPACE", 0x2060: "WORD JOINER", 0x2061: "FUNCTION APPLICATION", 0x2062: "INVISIBLE TIMES", 0x2063: "INVISIBLE SEPARATOR", 0x2064: "INVISIBLE PLUS",
  0x2066: "LEFT-TO-RIGHT ISOLATE", 0x2067: "RIGHT-TO-LEFT ISOLATE", 0x2068: "FIRST STRONG ISOLATE", 0x2069: "POP DIRECTIONAL ISOLATE", 0x3000: "IDEOGRAPHIC SPACE", 0x3164: "HANGUL FILLER",
  0xfe0e: "VARIATION SELECTOR-15", 0xfe0f: "VARIATION SELECTOR-16", 0xfeff: "ZERO WIDTH NO-BREAK SPACE (BOM)", 0xfffc: "OBJECT REPLACEMENT CHARACTER", 0xfffd: "REPLACEMENT CHARACTER",
};
const C0 = ["NULL", "START OF HEADING", "START OF TEXT", "END OF TEXT", "END OF TRANSMISSION", "ENQUIRY", "ACKNOWLEDGE", "BELL", "BACKSPACE", "CHARACTER TABULATION", "LINE FEED", "LINE TABULATION", "FORM FEED", "CARRIAGE RETURN", "SHIFT OUT", "SHIFT IN", "DATA LINK ESCAPE", "DEVICE CONTROL ONE", "DEVICE CONTROL TWO", "DEVICE CONTROL THREE", "DEVICE CONTROL FOUR", "NEGATIVE ACKNOWLEDGE", "SYNCHRONOUS IDLE", "END OF TRANSMISSION BLOCK", "CANCEL", "END OF MEDIUM", "SUBSTITUTE", "ESCAPE", "INFORMATION SEPARATOR FOUR", "INFORMATION SEPARATOR THREE", "INFORMATION SEPARATOR TWO", "INFORMATION SEPARATOR ONE"];

const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, "0");
const u = (cp: number) => "U+" + hex(cp, 4);

function info(cp: number) {
  const ch = String.fromCodePoint(cp);
  const cat = CAT_RE.find(([, re]) => re.test(ch))?.[0] ?? "Cn";
  const script = SCRIPT_RE.find(([, re]) => re.test(ch))?.[0] ?? "";
  const utf8 = [...new TextEncoder().encode(ch)].map((b) => hex(b, 2)).join(" ");
  const utf16 = ch.length === 2 ? `${hex(ch.charCodeAt(0), 4)} ${hex(ch.charCodeAt(1), 4)}` : hex(cp, 4);
  const name = cp < 32 ? C0[cp] : NAMES[cp] ?? (cp >= 0xe0100 && cp <= 0xe01ef ? `VARIATION SELECTOR-${cp - 0xe0100 + 17}` : cp >= 0xfe00 && cp <= 0xfe0f ? `VARIATION SELECTOR-${cp - 0xfe00 + 1}` : cp >= 0x1f3fb && cp <= 0x1f3ff ? `SKIN TONE MODIFIER ${cp - 0x1f3fb + 2}` : cp >= 0xe0000 && cp <= 0xe007f ? "TAG CHARACTER" : "");
  const invisible = /^[\p{Cc}\p{Cf}\p{Zs}\p{Zl}\p{Zp}\p{Mn}\p{Me}]$/u.test(ch) || (cp >= 0xfe00 && cp <= 0xfe0f) || cp === 0x3164 || cp === 0x115f;
  return { cp, ch, cat, script, utf8, utf16, name, invisible };
}

export default function UnicodeInspector({ t, c }: ToolProps) {
  const [s, setS] = useState("Caf\u00e9 \u{1F469}\u{1F3FD}\u200D\u{1F4BB} \u200F\u05E9\u05DC\u05D5\u05DD\u200B!");
  const [view, setView] = useState<"cp" | "grapheme">("cp");
  const [onlyOdd, setOnlyOdd] = useState(false);
  const data = useMemo(() => {
    const cps = [...s].slice(0, 5000).map((ch) => info(ch.codePointAt(0)!));
    const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)].map((x) => x.segment) : [...s];
    return { cps, graphemes: seg, bytes: new TextEncoder().encode(s).length };
  }, [s]);
  const odd = data.cps.filter((x) => x.invisible && !/^[ \n\t]$/.test(x.ch));
  const rows = (onlyOdd ? odd : data.cps).map((x) => [
    <span key="c" className="inline-grid min-w-8 place-items-center rounded-md border border-border bg-surface-section px-1.5 py-0.5 text-base">{x.invisible ? <span className="font-mono text-[10px] text-text-tertiary">{x.cat}</span> : x.ch}</span>,
    <span key="u" dir="ltr" className="whitespace-nowrap font-mono">{u(x.cp)}</span>,
    <span key="d" className="font-mono">{x.cp}</span>,
    <span key="8" dir="ltr" className="whitespace-nowrap font-mono">{x.utf8}</span>,
    <span key="16" dir="ltr" className="whitespace-nowrap font-mono">{x.utf16}</span>,
    <span key="cat" className="whitespace-nowrap">
      <span className="font-mono">{x.cat}</span> <span className="text-text-tertiary">{t[`cat_${x.cat}`]}</span>
    </span>,
    x.script,
    <span key="n" className="text-xs">{x.name}{x.invisible && x.name === "" ? "" : ""}</span>,
    <span key="e" dir="ltr" className="whitespace-nowrap font-mono text-text-tertiary">{x.cp > 0xffff ? `\\u{${hex(x.cp, 1)}}` : `\\u${hex(x.cp, 4)}`} &amp;#x{hex(x.cp, 1)};</span>,
  ]);
  const graphemeRows = data.graphemes.slice(0, 2000).map((g, i) => [i + 1, <span key="g" className="text-base">{g}</span>, <span key="c" dir="ltr" className="font-mono">{[...g].map((ch) => u(ch.codePointAt(0)!)).join(" ")}</span>, [...g].length, g.length, new TextEncoder().encode(g).length]);
  const stripped = s.replace(/[​-‏‪-‮⁠-⁤⁦-⁩﻿­؜᠎]/g, "");
  return (
    <div className="space-y-4">
      <div className="panel">
        <Field label={t.text} htmlFor="ui-text">
          <textarea id="ui-text" className="field min-h-24 resize-y text-[15px]" dir="auto" value={s} onChange={(e) => setS(e.target.value)} spellCheck={false} />
        </Field>
      </div>
      <Stats className="lg:grid-cols-5">
        <Stat label={t.graphemes} value={data.graphemes.length} />
        <Stat label={t.codePoints} value={[...s].length} />
        <Stat label={t.utf16} value={s.length} />
        <Stat label={t.utf8} value={data.bytes} />
        <Stat label={t.hidden} value={odd.length} />
      </Stats>
      {odd.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-section p-3 text-sm text-text-secondary">
          <Badge variant="warning">{t.hiddenFound}</Badge>
          {[...new Set(odd.map((x) => `${u(x.cp)} ${x.name || x.cat}`))].slice(0, 12).map((x) => (
            <span key={x} className="font-mono text-xs" dir="ltr">{x}</span>
          ))}
          {stripped !== s && (
            <span className="ms-auto">
              <CopyButton text={stripped} c={{ ...c, copy: t.copyClean }} />
            </span>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "cp", label: t.byCodePoint }, { value: "grapheme", label: t.byGrapheme }]} />
        {view === "cp" && <Check label={t.onlyHidden} v={onlyOdd} set={setOnlyOdd} />}
      </div>
      {view === "cp" ? (
        <Table className="max-h-[32rem]" head={[t.char, t.codePoint, t.decimal, "UTF-8", "UTF-16", t.category, t.script, t.name, t.escapes]} rows={rows} />
      ) : (
        <Table className="max-h-[32rem]" head={["#", t.grapheme, t.codePoints, t.cpCount, t.utf16, t.utf8]} rows={graphemeRows} />
      )}
      {[...s].length > 5000 && <p className="text-xs text-text-tertiary">{t.truncated}</p>}
      <p className="text-xs text-text-tertiary">{t.nameNote}</p>
    </div>
  );
}
