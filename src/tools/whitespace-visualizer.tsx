"use client";
import { useMemo, useState, type ReactNode } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { TextInput } from "./_developer-3/TextInput";
import { Check, Controls, Output, PaneHeader, Panel, fmt, type ToolProps } from "./kit";
import { DataTable } from "./_developer-3/ui";

type Kind = "space" | "tab" | "lf" | "cr" | "nbsp" | "space2" | "zw" | "bidi" | "ctrl";
type Info = { kind: Kind; abbr: string; name: string };

const LIMIT = 100_000; // characters rendered in the visual view

/** Unicode code point -> what it is. Ordinary letters return undefined. */
function info(cp: number): Info | undefined {
  if (cp === 0x20) return { kind: "space", abbr: "·", name: "SPACE" };
  if (cp === 0x09) return { kind: "tab", abbr: "→", name: "CHARACTER TABULATION" };
  if (cp === 0x0a) return { kind: "lf", abbr: "↵", name: "LINE FEED (LF)" };
  if (cp === 0x0d) return { kind: "cr", abbr: "CR", name: "CARRIAGE RETURN (CR)" };
  const map: Record<number, [Kind, string, string]> = {
    0xa0: ["nbsp", "NBSP", "NO-BREAK SPACE"],
    0x202f: ["nbsp", "NNBSP", "NARROW NO-BREAK SPACE"],
    0x2007: ["nbsp", "FSP", "FIGURE SPACE"],
    0x1680: ["space2", "OGHAM", "OGHAM SPACE MARK"],
    0x2000: ["space2", "NQSP", "EN QUAD"],
    0x2001: ["space2", "MQSP", "EM QUAD"],
    0x2002: ["space2", "ENSP", "EN SPACE"],
    0x2003: ["space2", "EMSP", "EM SPACE"],
    0x2004: ["space2", "3/MSP", "THREE-PER-EM SPACE"],
    0x2005: ["space2", "4/MSP", "FOUR-PER-EM SPACE"],
    0x2006: ["space2", "6/MSP", "SIX-PER-EM SPACE"],
    0x2008: ["space2", "PSP", "PUNCTUATION SPACE"],
    0x2009: ["space2", "THSP", "THIN SPACE"],
    0x200a: ["space2", "HSP", "HAIR SPACE"],
    0x205f: ["space2", "MMSP", "MEDIUM MATHEMATICAL SPACE"],
    0x3000: ["space2", "IDSP", "IDEOGRAPHIC SPACE"],
    0x0b: ["space2", "VT", "LINE TABULATION"],
    0x0c: ["space2", "FF", "FORM FEED"],
    0x85: ["space2", "NEL", "NEXT LINE"],
    0x2028: ["space2", "LSEP", "LINE SEPARATOR"],
    0x2029: ["space2", "PSEP", "PARAGRAPH SEPARATOR"],
    0x200b: ["zw", "ZWSP", "ZERO WIDTH SPACE"],
    0x200c: ["zw", "ZWNJ", "ZERO WIDTH NON-JOINER"],
    0x200d: ["zw", "ZWJ", "ZERO WIDTH JOINER"],
    0x2060: ["zw", "WJ", "WORD JOINER"],
    0xfeff: ["zw", "BOM", "ZERO WIDTH NO-BREAK SPACE (BOM)"],
    0xad: ["zw", "SHY", "SOFT HYPHEN"],
    0x180e: ["zw", "MVS", "MONGOLIAN VOWEL SEPARATOR"],
    0x34f: ["zw", "CGJ", "COMBINING GRAPHEME JOINER"],
    0x2061: ["zw", "FA", "FUNCTION APPLICATION"],
    0x2062: ["zw", "IT", "INVISIBLE TIMES"],
    0x2063: ["zw", "IS", "INVISIBLE SEPARATOR"],
    0x2064: ["zw", "IP", "INVISIBLE PLUS"],
    0x115f: ["zw", "HCF", "HANGUL CHOSEONG FILLER"],
    0x3164: ["zw", "HF", "HANGUL FILLER"],
    0x200e: ["bidi", "LRM", "LEFT-TO-RIGHT MARK"],
    0x200f: ["bidi", "RLM", "RIGHT-TO-LEFT MARK"],
    0x61c: ["bidi", "ALM", "ARABIC LETTER MARK"],
    0x202a: ["bidi", "LRE", "LEFT-TO-RIGHT EMBEDDING"],
    0x202b: ["bidi", "RLE", "RIGHT-TO-LEFT EMBEDDING"],
    0x202c: ["bidi", "PDF", "POP DIRECTIONAL FORMATTING"],
    0x202d: ["bidi", "LRO", "LEFT-TO-RIGHT OVERRIDE"],
    0x202e: ["bidi", "RLO", "RIGHT-TO-LEFT OVERRIDE"],
    0x2066: ["bidi", "LRI", "LEFT-TO-RIGHT ISOLATE"],
    0x2067: ["bidi", "RLI", "RIGHT-TO-LEFT ISOLATE"],
    0x2068: ["bidi", "FSI", "FIRST STRONG ISOLATE"],
    0x2069: ["bidi", "PDI", "POP DIRECTIONAL ISOLATE"],
  };
  const m = map[cp];
  if (m) return { kind: m[0], abbr: m[1], name: m[2] };
  if (cp < 0x20 || cp === 0x7f || (cp >= 0x80 && cp < 0xa0)) return { kind: "ctrl", abbr: cp.toString(16).toUpperCase().padStart(2, "0"), name: "CONTROL CHARACTER" };
  if ((cp >= 0xfe00 && cp <= 0xfe0d) || (cp >= 0xe0100 && cp <= 0xe01ef)) return { kind: "zw", abbr: "VS", name: "VARIATION SELECTOR" };
  if (cp >= 0xe0000 && cp <= 0xe007f) return { kind: "zw", abbr: "TAG", name: "TAG CHARACTER" };
  return undefined;
}

const KINDS: Kind[] = ["space", "tab", "lf", "cr", "nbsp", "space2", "zw", "bidi", "ctrl"];
const WARN: Kind[] = ["nbsp", "space2", "zw", "bidi", "ctrl"];
const uplus = (cp: number) => "U+" + cp.toString(16).toUpperCase().padStart(4, "0");

const SAMPLE = "Hello\u00a0world!\tTabbed\u200bhidden   \r\nTrailing spaces here   \nPrice:\u202f10\u00a0€ \u2014 smart\u2009spacing\n\u202eevil.exe\u202c\ufeffBOM";

export default function WhitespaceVisualizer({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [showSpaces, setShowSpaces] = useState(true);
  const [fixNbsp, setFixNbsp] = useState(true);
  const [fixZw, setFixZw] = useState(true);
  const [fixBidi, setFixBidi] = useState(true);
  const [fixCtrl, setFixCtrl] = useState(true);
  const [trimEnd, setTrimEnd] = useState(true);
  const [collapse, setCollapse] = useState(false);
  const [tabs, setTabs] = useState<"keep" | "spaces">("keep");
  const [tabSize, setTabSize] = useState<number | null>(4);
  const [eol, setEol] = useState<"keep" | "lf" | "crlf">("lf");

  const { view, counts, found } = useMemo(() => {
    const counts: Record<Kind, number> = { space: 0, tab: 0, lf: 0, cr: 0, nbsp: 0, space2: 0, zw: 0, bidi: 0, ctrl: 0 };
    const found = new Map<number, { info: Info; n: number }>();
    const view: ReactNode[] = [];
    let plain = "";
    let i = 0;
    let key = 0;
    const flush = () => {
      if (plain) view.push(plain);
      plain = "";
    };
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      const inf = info(cp);
      if (inf) {
        counts[inf.kind]++;
        const f = found.get(cp);
        if (f) f.n++;
        else found.set(cp, { info: inf, n: 1 });
      }
      if (i++ >= LIMIT) continue;
      if (!inf) {
        plain += ch;
        continue;
      }
      flush();
      const title = `${uplus(cp)} ${inf.name}`;
      if (inf.kind === "space") view.push(showSpaces ? <span key={key++} className="text-text-muted" title={title}>·</span> : " ");
      else if (inf.kind === "tab")
        view.push(
          <span key={key++} title={title} className="inline-block w-[4ch] text-text-muted">
            →
          </span>,
        );
      else if (inf.kind === "lf")
        view.push(
          <span key={key++}>
            <span className="text-text-muted" title={title}>
              ↵
            </span>
            {"\n"}
          </span>,
        );
      else
        view.push(
          <span key={key++} title={title} className={inf.kind === "cr" ? "rounded-sm bg-surface-section px-0.5 text-[10px] text-text-tertiary" : "mx-px rounded-sm bg-semantic-warning/20 px-1 text-[10px] font-semibold text-semantic-warning"}>
            {inf.abbr}
          </span>,
        );
    }
    flush();
    return { view, counts, found };
  }, [text, showSpaces]);

  const cleaned = useMemo(() => {
    let s = text;
    if (fixNbsp) s = s.replace(/[\u00a0\u202f\u2007\u1680\u2000-\u2006\u2008-\u200a\u205f\u3000]/g, " ");
    if (fixZw) s = s.replace(/[\u200b-\u200d\u2060-\u2064\ufeff\u00ad\u180e\u034f\u115f\u3164\ufe00-\ufe0d]|\udb40[\udc00-\udc7f\udd00-\uddef]/g, "");
    if (fixBidi) s = s.replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, "");
    if (fixCtrl) s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u0084\u0086-\u009f]/g, "").replace(/[\u0085\u2028\u2029]/g, "\n");
    if (tabs === "spaces") s = s.replace(/\t/g, " ".repeat(tabSize ?? 4));
    if (collapse) s = s.replace(/(\S) {2,}/g, "$1 ");
    if (trimEnd) s = s.replace(/[ \t]+(?=\r?\n|$)/g, "");
    if (eol === "lf") s = s.replace(/\r\n?/g, "\n");
    if (eol === "crlf") s = s.replace(/\r\n?|\n/g, "\r\n");
    return s;
  }, [text, fixNbsp, fixZw, fixBidi, fixCtrl, tabs, tabSize, collapse, trimEnd, eol]);

  const suspicious = WARN.reduce((a, k) => a + counts[k], 0);
  const eolKind = counts.cr && counts.lf ? (counts.cr === counts.lf ? "CRLF" : t.mixed) : counts.cr ? "CR" : counts.lf ? "LF" : "-";

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <TextInput id="ws-in" value={text} set={setText} c={c} mono openLabel={t.openFile} placeholder={t.placeholder} example={SAMPLE} exampleLabel={t.example} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.visual}>
            <Check label={t.showSpaces} v={showSpaces} set={setShowSpaces} />
          </PaneHeader>
          <div dir="ltr" className="min-h-72 max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-section px-4 py-2.5 font-mono text-[13px] leading-6 text-text-primary" aria-label={t.visual}>
            {view}
          </div>
          {[...text].length > LIMIT && <p className="mt-1 text-xs text-text-tertiary">{fmt(t.limited, { n: LIMIT.toLocaleString() })}</p>}
        </div>
      </div>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
          <span className={suspicious ? "font-medium text-semantic-warning" : "font-medium text-semantic-success"}>{suspicious ? fmt(t.foundN, { n: suspicious }) : t.clean}</span>
          <span className="text-text-secondary">{fmt(t.lineEndings, { eol: eolKind })}</span>
        </div>
        <DataTable
          head={[t.char, t.code, t.category, t.count]}
          rows={[...found.entries()]
            .sort((a, b) => KINDS.indexOf(a[1].info.kind) - KINDS.indexOf(b[1].info.kind) || b[1].n - a[1].n)
            .map(([cp, f]) => [f.info.abbr, uplus(cp), <span key="k" className="font-sans">{`${t[`k_${f.info.kind}`]} - ${f.info.name}`}</span>, f.n])}
        />
      </Panel>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">{t.cleanTitle}</h2>
        <Controls>
          <Check label={t.fixNbsp} v={fixNbsp} set={setFixNbsp} />
          <Check label={t.fixZw} v={fixZw} set={setFixZw} />
          <Check label={t.fixBidi} v={fixBidi} set={setFixBidi} />
          <Check label={t.fixCtrl} v={fixCtrl} set={setFixCtrl} />
          <Check label={t.trimEnd} v={trimEnd} set={setTrimEnd} />
          <Check label={t.collapse} v={collapse} set={setCollapse} />
          <Select
            label={t.tabs}
            value={tabs}
            onChange={(v) => setTabs(v as "keep" | "spaces")}
            containerClassName="w-full sm:w-56"
            options={[
              { value: "keep", label: t.keep },
              { value: "spaces", label: t.toSpaces },
            ]}
          />
          {tabs === "spaces" && <NumberField label={t.tabSize} value={tabSize} onChange={setTabSize} min={1} max={16} className="w-28" />}
          <Select
            label={t.eol}
            value={eol}
            onChange={(v) => setEol(v as "keep" | "lf" | "crlf")}
            containerClassName="w-full sm:w-56"
            options={[
              { value: "keep", label: t.keep },
              { value: "lf", label: "LF (Unix, macOS)" },
              { value: "crlf", label: "CRLF (Windows)" },
            ]}
          />
        </Controls>
        <p className="text-xs text-text-tertiary">{t.cleanHint}</p>
        <Output value={cleaned} c={c} rows={10} filename="cleaned.txt" label={t.cleaned} mono />
      </section>
    </div>
  );
}
