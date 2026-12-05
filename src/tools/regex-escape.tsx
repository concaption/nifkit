"use client";
import { useState } from "react";
import { Check, Field, Segmented, TextTransform, type ToolProps } from "./kit";

type Flavor = "js" | "pcre" | "ere" | "bre";
const SPECIAL: Record<Flavor, string> = {
  js: "\\^$.*+?()[]{}|/",
  pcre: "\\^$.*+?()[]{}|/-#",
  ere: "\\^$.*+?()[]{}|",
  bre: "\\^$.*[]",
};

function esc(s: string, f: Flavor, ws: boolean) {
  let out = "";
  for (const ch of s) {
    if (SPECIAL[f].includes(ch)) out += "\\" + ch;
    else if (ws && ch === "\n") out += "\\n";
    else if (ws && ch === "\t") out += "\\t";
    else if (ws && ch === "\r") out += "\\r";
    else out += ch;
  }
  return out;
}

function unesc(s: string) {
  return s.replace(/\\(x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|.)/gs, (_, x: string) => {
    if (x === "n") return "\n";
    if (x === "t") return "\t";
    if (x === "r") return "\r";
    if (x === "f") return "\f";
    if (x === "v") return "\v";
    if (x === "0") return "\0";
    if (x[0] === "x" && x.length === 3) return String.fromCharCode(parseInt(x.slice(1), 16));
    if (x[0] === "u" && x.length > 1) return String.fromCodePoint(parseInt(x.replace(/[u{}]/g, ""), 16));
    return x;
  });
}

export default function RegexEscape({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"esc" | "unesc">("esc");
  const [flavor, setFlavor] = useState<Flavor>("js");
  const [lines, setLines] = useState(false);
  const [anchor, setAnchor] = useState(false);
  const [ws, setWs] = useState(false);
  const [literal, setLiteral] = useState(false);
  const transform = (s: string) => {
    if (mode === "unesc") return unesc(literal ? s.replace(/\\\\/g, "\\") : s);
    let out: string;
    if (lines) {
      const parts = [...new Set(s.split(/\r?\n/).filter((l) => l !== ""))].sort((a, b) => b.length - a.length).map((l) => esc(l, flavor, ws));
      const open = flavor === "bre" || flavor === "ere" ? "(" : "(?:";
      out = parts.length > 1 ? `${open}${parts.join(flavor === "bre" ? "\\|" : "|")})` : parts[0] ?? "";
      if (flavor === "bre" && parts.length > 1) out = `\\(${parts.join("\\|")}\\)`;
    } else out = esc(s, flavor, ws);
    if (anchor) out = `^${out}$`;
    if (literal) out = out.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return out;
  };
  return (
    <TextTransform
      c={c}
      initial="Price: $9.99 (USD) [sale?]"
      transform={transform}
      outName="regex.txt"
      controls={
        <>
          <Field label={t.mode}>
            <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "esc", label: t.escape }, { value: "unesc", label: t.unescape }]} />
          </Field>
          {mode === "esc" && (
            <Field label={t.flavor}>
              <Segmented
                label={t.flavor}
                value={flavor}
                onChange={setFlavor}
                options={[
                  { value: "js", label: "JavaScript" },
                  { value: "pcre", label: "PCRE / Python / Java" },
                  { value: "ere", label: "POSIX ERE" },
                  { value: "bre", label: "POSIX BRE" },
                ]}
              />
            </Field>
          )}
          <div className="flex basis-full flex-wrap gap-x-5">
            {mode === "esc" && <Check label={t.lines} v={lines} set={setLines} />}
            {mode === "esc" && <Check label={t.anchor} v={anchor} set={setAnchor} />}
            {mode === "esc" && <Check label={t.ws} v={ws} set={setWs} />}
            <Check label={mode === "esc" ? t.literal : t.fromLiteral} v={literal} set={setLiteral} />
          </div>
        </>
      }
    />
  );
}
