"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Field, Segmented, TextTransform, type ToolProps } from "./kit";
import { ARTICLE } from "./_ai-writing/samples";

type Mode = "wrap" | "unwrap";
const len = (s: string) => [...s].length;
const LIST = /^(\s*)((?:[-*+•]|\d+[.)]|[a-zA-Z][.)])\s+)/;

function wrapWords(text: string, width: number, first: string, rest: string, breakLong: boolean): string[] {
  const ws = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = first;
  let curHasWord = false;
  const push = () => {
    lines.push(cur.replace(/\s+$/, ""));
    cur = rest;
    curHasWord = false;
  };
  for (let w of ws) {
    const avail = () => width - len(cur) - (curHasWord ? 1 : 0);
    const tooLong = breakLong && len(w) > width - len(rest);
    if (curHasWord && !tooLong && len(w) > avail()) push();
    if (breakLong) {
      // Hard-split words longer than a full line.
      while (len(w) > width - len(cur) && width - len(cur) > 0) {
        const room = width - len(cur) - (curHasWord ? 1 : 0);
        if (room <= 0) {
          push();
          continue;
        }
        const cps = [...w];
        cur += (curHasWord ? " " : "") + cps.slice(0, room).join("");
        curHasWord = true;
        w = cps.slice(room).join("");
        push();
      }
      if (!w) continue;
    }
    cur += (curHasWord ? " " : "") + w;
    curHasWord = true;
  }
  if (curHasWord || !lines.length) push();
  return lines;
}

function wrap(text: string, width: number, opts: { breakLong: boolean; keepIndent: boolean; prefix: string }) {
  const { breakLong, keepIndent, prefix } = opts;
  const w = Math.max(len(prefix) + 1, width);
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((para) => {
      if (!para.trim()) return prefix.trimEnd();
      // Blocks: each list item or indented line starts a new block when keepIndent is on.
      const blocks: string[] = [];
      for (const line of para.split("\n")) {
        if (!blocks.length || (keepIndent && (LIST.test(line) || /^\s+\S/.test(line)))) blocks.push(line);
        else blocks[blocks.length - 1] += " " + line.trim();
      }
      return blocks
        .map((b) => {
          let first = prefix;
          let rest = prefix;
          let body = b.trim();
          if (keepIndent) {
            const m = LIST.exec(b);
            const ind = m ? m[1] : (/^\s*/.exec(b)?.[0] ?? "");
            if (m) {
              first = prefix + ind + m[2];
              rest = prefix + ind + " ".repeat(len(m[2]));
              body = b.slice(m[0].length).trim();
            } else {
              first = rest = prefix + ind;
            }
          }
          return wrapWords(body, w, first, rest, breakLong).join("\n");
        })
        .join("\n");
    })
    .join(`\n${prefix.trimEnd()}\n`);
}

function unwrap(text: string, opts: { keepLists: boolean; prefix: string }) {
  const strip = opts.prefix ? new RegExp(`^${opts.prefix.trimEnd().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} ?`, "gm") : null;
  const src = (strip ? text.replace(strip, "") : text).replace(/\r\n?/g, "\n");
  return src
    .split(/\n[ \t]*\n/)
    .map((para) => {
      const out: string[] = [];
      for (const line of para.split("\n")) {
        const l = line.trim();
        if (!l) continue;
        if (!out.length || (opts.keepLists && LIST.test(line))) out.push(opts.keepLists && LIST.test(line) ? line.trimEnd() : l);
        // A hyphen at a line end joins the word ("auto-\nmation" becomes "automation") when the next line starts lowercase.
        else if (/[\p{L}]-$/u.test(out[out.length - 1]) && /^\p{Ll}/u.test(l)) out[out.length - 1] = out[out.length - 1].slice(0, -1) + l;
        else out[out.length - 1] += " " + l;
      }
      return out.join("\n");
    })
    .filter((p) => p !== "")
    .join("\n\n");
}

export default function WrapText({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("wrap");
  const [width, setWidth] = useState<number | null>(72);
  const [breakLong, setBreakLong] = useState(false);
  const [keepIndent, setKeepIndent] = useState(true);
  const [prefix, setPrefix] = useState("");

  return (
    <TextTransform
      c={c}
      initial={ARTICLE}
      placeholder={t.placeholder}
      outName={mode === "wrap" ? "wrapped.txt" : "unwrapped.txt"}
      transform={(s) => (mode === "wrap" ? wrap(s, width ?? 72, { breakLong, keepIndent, prefix }) : unwrap(s, { keepLists: keepIndent, prefix }))}
      controls={
        <>
          <Segmented
            label={t.mode}
            showLabel
            value={mode}
            onChange={setMode}
            options={[
              { value: "wrap", label: t.wrap },
              { value: "unwrap", label: t.unwrap },
            ]}
          />
          {mode === "wrap" && <NumberField label={t.width} value={width} onChange={setWidth} min={10} max={1000} suffix={t.cols} className="w-36" />}
          {mode === "wrap" && <Check label={t.breakLong} v={breakLong} set={setBreakLong} />}
          <Check label={mode === "wrap" ? t.keepIndent : t.keepLists} v={keepIndent} set={setKeepIndent} />
          <Field label={mode === "wrap" ? t.prefix : t.stripPrefix} hint={t.prefixHint} className="w-44">
            <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="> " dir="ltr" className="font-mono" aria-label={mode === "wrap" ? t.prefix : t.stripPrefix} />
          </Field>
        </>
      }
    />
  );
}
