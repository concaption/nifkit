"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Field, Segmented, fmt, type ToolProps } from "./kit";
import { SEP, toHex, utf8, type Sep } from "./_developer/bytes";
import { Table, TwoPane, td, useDeferredText } from "./_developer/ui";

type Format = "uplus" | "hex" | "dec";

const CATS: [RegExp, string][] = [
  [/\p{L}/u, "catLetter"],
  [/\p{M}/u, "catMark"],
  [/\p{N}/u, "catNumber"],
  [/\p{P}/u, "catPunct"],
  [/\p{S}/u, "catSymbol"],
  [/\p{Z}/u, "catSpace"],
  [/\p{Cc}/u, "catControl"],
];
const category = (ch: string) => CATS.find(([re]) => re.test(ch))?.[1] ?? "catOther";

function fmtCp(cp: number, f: Format) {
  if (f === "dec") return String(cp);
  const h = cp.toString(16).toUpperCase().padStart(4, "0");
  return f === "uplus" ? `U+${h}` : `0x${h}`;
}

function parse(s: string): { text: string; bad: string | null } {
  const tokens = s.match(/[Uu]\+[0-9a-fA-F]+|0[xX][0-9a-fA-F]+|&#[xX][0-9a-fA-F]+;?|&#\d+;?|\\u\{[0-9a-fA-F]+\}|[0-9a-fA-F]+/g) ?? [];
  let text = "";
  for (const tk of tokens) {
    let v: number;
    if (/^[Uu]\+/.test(tk)) v = parseInt(tk.slice(2), 16);
    else if (/^0x/i.test(tk)) v = parseInt(tk.slice(2), 16);
    else if (/^&#x/i.test(tk)) v = parseInt(tk.slice(3), 16);
    else if (/^&#/.test(tk)) v = parseInt(tk.slice(2), 10);
    else if (/^\\u\{/.test(tk)) v = parseInt(tk.slice(3), 16);
    else if (/^\d+$/.test(tk)) v = parseInt(tk, 10);
    else v = parseInt(tk, 16);
    if (!(v >= 0 && v <= 0x10ffff)) return { text, bad: tk };
    text += String.fromCodePoint(v);
  }
  return { text, bad: null };
}

export default function CodePointConverter({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"enc" | "dec">("enc");
  const [f, setF] = useState<Format>("uplus");
  const [sep, setSep] = useState<Sep>("space");
  const [input, setInput] = useState("Añ€😀");
  const d = useDeferredText(input);
  let output = "";
  let error: string | null = null;
  if (d) {
    if (mode === "enc") output = Array.from(d, (ch) => fmtCp(ch.codePointAt(0)!, f)).join(SEP[sep]);
    else {
      const r = parse(d);
      output = r.text;
      if (r.bad) error = fmt(t.invalid, { token: r.bad });
    }
  }
  const text = mode === "enc" ? d : output;
  const chars = Array.from(text);
  return (
    <div className="space-y-4">
      <TwoPane
        c={c}
        input={input}
        setInput={setInput}
        output={output}
        error={error}
        inputLabel={mode === "enc" ? t.text : t.codePoints}
        outputLabel={mode === "enc" ? t.codePoints : t.text}
        placeholder={mode === "enc" ? t.placeholderText : "U+0048 U+0069"}
        ltr={mode === "enc" ? "out" : "in"}
        minH="min-h-48"
        controls={
          <>
            <Field label={t.direction}>
              <Segmented
                value={mode}
                onChange={(m) => {
                  if (!error) setInput(output);
                  setMode(m);
                }}
                options={[
                  { value: "enc", label: t.toCodePoints },
                  { value: "dec", label: t.toText },
                ]}
                label={t.direction}
              />
            </Field>
            {mode === "enc" && (
              <>
                <Select
                  label={t.format}
                  containerClassName="w-44"
                  value={f}
                  onChange={(v) => setF(v as Format)}
                  options={[
                    { value: "uplus", label: "U+0041" },
                    { value: "hex", label: "0x0041" },
                    { value: "dec", label: t.decimal },
                  ]}
                />
                <Select
                  label={t.separator}
                  containerClassName="w-40"
                  value={sep}
                  onChange={(v) => setSep(v as Sep)}
                  options={[
                    { value: "space", label: t.sepSpace },
                    { value: "comma", label: t.sepComma },
                    { value: "newline", label: t.sepNewline },
                  ]}
                />
              </>
            )}
          </>
        }
      />
      {chars.length > 0 && (
        <>
          <p className="text-sm text-text-secondary">{fmt(t.summary, { chars: chars.length, units: text.length, bytes: utf8(text).length })}</p>
          <Table head={[t.colChar, t.colCodePoint, t.decimal, "UTF-8", "UTF-16", t.colCategory]}>
            {chars.slice(0, 500).map((ch, i) => {
              const cp = ch.codePointAt(0)!;
              const u16 = Array.from({ length: ch.length }, (_, k) => ch.charCodeAt(k).toString(16).toUpperCase().padStart(4, "0")).join(" ");
              return (
                <tr key={i}>
                  <td className={`${td} text-lg`}>{/\p{C}|\p{Z}/u.test(ch) ? <span className="text-text-muted">·</span> : ch}</td>
                  <td className={`${td} font-mono`} dir="ltr">U+{cp.toString(16).toUpperCase().padStart(4, "0")}</td>
                  <td className={`${td} font-mono`}>{cp}</td>
                  <td className={`${td} font-mono`} dir="ltr">{toHex(utf8(ch), true).replace(/(..)(?=.)/g, "$1 ")}</td>
                  <td className={`${td} font-mono`} dir="ltr">{u16}</td>
                  <td className={`${td} text-text-secondary`}>{t[category(ch)]}</td>
                </tr>
              );
            })}
          </Table>
          {chars.length > 500 && <p className="text-xs text-text-tertiary">{fmt(t.truncated, { n: 500 })}</p>}
        </>
      )}
    </div>
  );
}
