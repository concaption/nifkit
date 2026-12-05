"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CopyButton, PaneHeader, type ToolProps } from "./kit";

const words = (s: string) => s.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2").replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const cap = (w: string) => w.charAt(0).toLocaleUpperCase() + w.slice(1).toLocaleLowerCase();
const SMALL = new Set("a an and as at but by for in nor of on or per the to vs via".split(" "));

/** Each case maps the whole text, line by line for the code cases so lists keep their shape. */
const perLine = (fn: (s: string) => string) => (s: string) => s.split("\n").map(fn).join("\n");

const CASES: [string, (s: string) => string][] = [
  ["upper", (s) => s.toLocaleUpperCase()],
  ["lower", (s) => s.toLocaleLowerCase()],
  ["title", (s) => s.toLocaleLowerCase().replace(/(^|[\s\-_(/"“])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase())],
  [
    "headline",
    perLine((line) => {
      const parts = line.toLocaleLowerCase().split(/(\s+)/);
      const idx = parts.map((p, i) => (p.trim() ? i : -1)).filter((i) => i >= 0);
      return parts.map((p, i) => (!p.trim() || ((SMALL.has(p) && i !== idx[0] && i !== idx[idx.length - 1])) ? p : p.replace(/\p{L}/u, (ch) => ch.toLocaleUpperCase()))).join("");
    }),
  ],
  ["sentence", (s) => s.toLocaleLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase())],
  ["camel", perLine((s) => words(s).map((w, i) => (i ? cap(w) : w.toLocaleLowerCase())).join(""))],
  ["pascal", perLine((s) => words(s).map(cap).join(""))],
  ["snake", perLine((s) => words(s).map((w) => w.toLocaleLowerCase()).join("_"))],
  ["kebab", perLine((s) => words(s).map((w) => w.toLocaleLowerCase()).join("-"))],
  ["constant", perLine((s) => words(s).map((w) => w.toLocaleUpperCase()).join("_"))],
  ["dot", perLine((s) => words(s).map((w) => w.toLocaleLowerCase()).join("."))],
  ["alternating", (s) => { let i = 0; return [...s].map((ch) => (/\p{L}/u.test(ch) ? (i++ % 2 ? ch.toLocaleUpperCase() : ch.toLocaleLowerCase()) : ch)).join(""); }],
  ["inverse", (s) => [...s].map((ch) => (ch === ch.toLocaleUpperCase() ? ch.toLocaleLowerCase() : ch.toLocaleUpperCase())).join("")],
];

export default function CaseConverter({ t, c }: ToolProps) {
  const [s, setS] = useState("The quick brown fox jumps over the lazy dog");
  return (
    <div className="space-y-4">
      <div>
        <PaneHeader label={c.input} htmlFor="case-in">
          <Button type="button" size="sm" variant="ghost" disabled={!s} onClick={() => setS("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="case-in" className="field min-h-20 max-h-[50vh] resize-y text-[15px] leading-6 [field-sizing:content]" dir="auto" value={s} onChange={(e) => setS(e.target.value)} placeholder={t.placeholder} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {CASES.map(([k, fn]) => {
          const out = s ? fn(s) : "";
          return (
            <div key={k} className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-text-secondary">{t[k]}</div>
                <div className="line-clamp-3 font-mono [overflow-wrap:anywhere] text-[13px] leading-5 text-text-primary" dir="auto" title={out}>
                  {out || <span className="text-text-muted">-</span>}
                </div>
              </div>
              <Button type="button" size="sm" variant="ghost" disabled={!out} onClick={() => setS(out)}>
                {t.use}
              </Button>
              <CopyButton text={out} c={c} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
