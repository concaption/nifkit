"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { analyse, decodeUtf8, formatBytes as fmtBytes, parseBytes, type ByteStyle, type InputStyle } from "./_encode/utf8";
import { Check, Controls, CopyButton, ErrorText, Output, PaneHeader, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";

const hex = (n: number, w = 2) => n.toString(16).toUpperCase().padStart(w, "0");
const uplus = (cp: number) => "U+" + hex(cp, 4);

/** UTF-8 bits of one byte with the marker bits (110x, 10xx...) set apart. */
function Bits({ b, first, len }: { b: number; first: boolean; len: number }) {
  const s = b.toString(2).padStart(8, "0");
  const mark = !first ? 2 : len === 1 ? 1 : len + 1;
  return (
    <span className="whitespace-nowrap font-mono">
      <span className="text-text-tertiary">{s.slice(0, mark)}</span>
      <span className="font-semibold text-text-primary">{s.slice(mark)}</span>
    </span>
  );
}

const PALETTE = ["bg-brand-primary-light", "bg-surface-section"];

function TextMode({ t, c }: Pick<ToolProps, "t" | "c">) {
  const [s, setS] = useState("Hi €5 → 日本 😀");
  const [style, setStyle] = useState<ByteStyle>("hex");
  const [upper, setUpper] = useState(true);
  const rows = useMemo(() => analyse(s), [s]);
  const allBytes = useMemo(() => [...new TextEncoder().encode(s)], [s]);
  const graphemes = useMemo(() => (typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)].length : [...s].length), [s]);
  const cps = [...s].length;
  const byLen = [1, 2, 3, 4].map((n) => rows.filter((r) => r.utf8.length === n).length);
  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <PaneHeader label={t.text} htmlFor="u8-text">
          <Button type="button" size="sm" variant="ghost" disabled={!s} onClick={() => setS("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="u8-text" className="field min-h-24 resize-y text-[15px]" dir="auto" value={s} onChange={(e) => setS(e.target.value)} spellCheck={false} placeholder={t.placeholderText} />
      </div>
      <Stats className="lg:grid-cols-5">
        <Stat label={t.graphemes} value={graphemes} />
        <Stat label={t.codePoints} value={cps} />
        <Stat label={t.utf8Bytes} value={allBytes.length} />
        <Stat label={t.utf16Units} value={s.length} hint={fmt(t.bytesN, { n: s.length * 2 })} />
        <Stat label={t.utf32Bytes} value={cps * 4} />
      </Stats>
      {rows.length > 0 && (
        <p className="text-sm text-text-secondary">{fmt(t.lengthMix, { one: byLen[0], two: byLen[1], three: byLen[2], four: byLen[3] })}</p>
      )}
      {rows.length > 0 && (
        <div className="panel">
          <p className="label">{t.byteMap}</p>
          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {rows.slice(0, 400).map((r, i) => (
              <div key={i} className={cn("flex flex-col items-center rounded-lg border border-border px-1.5 py-1", PALETTE[i % 2])} title={uplus(r.cp)}>
                <span className="min-h-6 text-base leading-6 text-text-primary">{/^\s$/.test(r.ch) ? "␣" : r.ch}</span>
                <span className="font-mono text-[11px] text-text-secondary">{r.utf8.map((b) => hex(b)).join(" ")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <Controls>
        <Select
          label={t.byteStyle}
          containerClassName="w-52"
          value={style}
          onChange={(v) => setStyle(v as ByteStyle)}
          options={[
            { value: "hex", label: t.styleHex },
            { value: "hex0x", label: t.styleHex0x },
            { value: "escaped", label: t.styleEscaped },
            { value: "percent", label: t.stylePercent },
            { value: "decimal", label: t.styleDecimal },
            { value: "binary", label: t.styleBinary },
            { value: "carray", label: t.styleCArray },
          ]}
        />
        <Check label={t.uppercase} v={upper} set={setUpper} disabled={style === "decimal" || style === "binary" || style === "percent"} />
      </Controls>
      <Output value={fmtBytes(allBytes, style, upper)} c={c} label={t.utf8Bytes} rows={4} filename="bytes.txt" />
      {rows.length > 0 && (
        <div className="overflow-auto rounded-2xl border border-border bg-surface-card shadow-card">
          <table className="w-full text-sm">
            <thead className="bg-surface-section text-text-secondary">
              <tr>
                {[t.colChar, t.colCodePoint, t.colOffset, t.colUtf8, t.colBits, t.colUtf16].map((h) => (
                  <th key={h} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="px-3 py-2 text-base">{/^\s$/.test(r.ch) ? <span className="font-mono text-xs text-text-tertiary">{r.ch === " " ? "SP" : uplus(r.cp)}</span> : r.ch}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono" dir="ltr">{uplus(r.cp)}</td>
                  <td className="px-3 py-2 font-mono">{r.offset}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono" dir="ltr">
                    {r.utf8.map((b) => hex(b)).join(" ")} <span className="text-text-tertiary">({r.utf8.length})</span>
                  </td>
                  <td className="px-3 py-2 text-xs" dir="ltr">
                    <span className="flex flex-wrap gap-x-2">
                      {r.utf8.map((b, k) => (
                        <Bits key={k} b={b} first={k === 0} len={r.utf8.length} />
                      ))}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono" dir="ltr">{r.utf16.map((u) => hex(u, 4)).join(" ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length >= 5000 && <p className="p-3 text-xs text-text-tertiary">{t.truncated}</p>}
        </div>
      )}
    </div>
  );
}

function BytesMode({ t, c }: Pick<ToolProps, "t" | "c">) {
  const [src, setSrc] = useState("48 69 20 E2 82 AC 35 20 C3 28 F0 9F 98 80 E2 82");
  const [style, setStyle] = useState<InputStyle>("auto");
  const parsed = useMemo(() => {
    try {
      return { bytes: parseBytes(src, style), error: null as string | null };
    } catch (e) {
      const tok = e instanceof Error ? String(e.cause ?? "") : "";
      return { bytes: [] as number[], error: fmt(t.badByte, { tok }) };
    }
  }, [src, style, t.badByte]);
  const dec = useMemo(() => decodeUtf8(parsed.bytes), [parsed.bytes]);
  const problems = dec.seqs.filter((s) => s.problem);
  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <PaneHeader label={t.bytes} htmlFor="u8-bytes">
          <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="u8-bytes" className="code-field min-h-28" dir="ltr" value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} placeholder={t.placeholderBytes} />
        <ErrorText msg={parsed.error} />
      </div>
      <Controls>
        <Select
          label={t.inputNotation}
          containerClassName="w-52"
          value={style}
          onChange={(v) => setStyle(v as InputStyle)}
          options={[
            { value: "auto", label: t.notationAuto },
            { value: "hex", label: t.styleHex },
            { value: "decimal", label: t.styleDecimal },
            { value: "binary", label: t.styleBinary },
            { value: "percent", label: t.stylePercent },
          ]}
        />
      </Controls>
      <Stats>
        <Stat label={t.bytesCount} value={parsed.bytes.length} />
        <Stat label={t.sequences} value={dec.seqs.length} />
        <Stat label={t.invalid} value={problems.length} />
        <Stat label={t.valid} value={problems.length ? t.no : t.yes} />
      </Stats>
      <Output value={dec.text} c={c} label={t.decoded} rows={3} mono={false} filename="decoded.txt" />
      {problems.length > 0 && <p className="text-sm text-semantic-warning">{t.replacementNote}</p>}
      {dec.seqs.length > 0 && (
        <div className="overflow-auto rounded-2xl border border-border bg-surface-card shadow-card">
          <table className="w-full text-sm">
            <thead className="bg-surface-section text-text-secondary">
              <tr>
                {[t.colOffset, t.colBytes, t.colChar, t.colCodePoint, t.colStatus].map((h) => (
                  <th key={h} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {dec.seqs.slice(0, 5000).map((s, i) => (
                <tr key={i} className={s.problem ? "bg-semantic-error/5" : undefined}>
                  <td className="px-3 py-2 font-mono">{s.offset}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono" dir="ltr">{s.bytes.map((b) => hex(b)).join(" ")}</td>
                  <td className="px-3 py-2 text-base">{s.cp === null ? "�" : s.cp < 32 || s.cp === 127 ? <span className="font-mono text-xs text-text-tertiary">{uplus(s.cp)}</span> : String.fromCodePoint(s.cp)}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono" dir="ltr">{s.cp === null ? "-" : uplus(s.cp)}</td>
                  <td className="px-3 py-2">{s.problem ? <Badge variant="error">{t[`problem_${s.problem}`]}</Badge> : <Badge variant="success">{fmt(t.okLen, { n: s.bytes.length })}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex justify-end">
        <CopyButton text={dec.seqs.map((s) => `${s.offset}\t${s.bytes.map((b) => hex(b)).join(" ")}\t${s.cp === null ? "-" : uplus(s.cp)}\t${s.problem ?? "ok"}`).join("\n")} c={c} />
      </div>
    </div>
  );
}

export default function Utf8Inspector({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"text" | "bytes">("text");
  return (
    <div className="space-y-4">
      <Segmented
        label={t.mode}
        value={mode}
        onChange={setMode}
        options={[
          { value: "text", label: t.modeText },
          { value: "bytes", label: t.modeBytes },
        ]}
      />
      {mode === "text" ? <TextMode t={t} c={c} /> : <BytesMode t={t} c={c} />}
    </div>
  );
}
