"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, Controls, CopyButton, ErrorText, Panel, fmt, type ToolProps } from "./kit";

const MAP: [number, string][] = [
  [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
  [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
];
const BAR = "̅";
const overline = (s: string) => [...s].map((ch) => ch + BAR).join("");

function toRoman(n: number, big: boolean): { text: string; parts: [number, string][] } {
  const parts: [number, string][] = [];
  let text = "";
  if (big && n >= 4000) {
    // Vinculum: a bar multiplies by 1,000.
    const th = Math.floor(n / 1000);
    const r = toRoman(th, false);
    const s = overline(r.text);
    text += s;
    parts.push([th * 1000, s]);
    n %= 1000;
  }
  for (const [v, s] of MAP)
    while (n >= v) {
      text += s;
      parts.push([v, s]);
      n -= v;
    }
  return { text, parts };
}

const VAL: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };

function fromRoman(raw: string, big: boolean): number | null {
  const s = raw.trim().toUpperCase();
  if (!s) return null;
  // Split off an overlined (x1000) prefix.
  const m = s.match(/^((?:[IVXLCDM]̅)*)([IVXLCDM]*)$/);
  if (!m) return null;
  let total = 0;
  if (m[1]) {
    if (!big) return null;
    const hi = fromRoman(m[1].replace(/̅/g, ""), false);
    if (hi === null) return null;
    total += hi * 1000;
  }
  if (m[2]) {
    let v = 0;
    for (let i = 0; i < m[2].length; i++) {
      const a = VAL[m[2][i]], b = VAL[m[2][i + 1]] ?? 0;
      v += a < b ? -a : a;
    }
    // Only accept the canonical spelling (rejects IIII, VX, IC ...).
    if (toRoman(v, false).text !== m[2]) return null;
    total += v;
  }
  return total || null;
}

export default function RomanNumerals({ t, c }: ToolProps) {
  const [n, setN] = useState("2026");
  const [r, setR] = useState("MMXXVI");
  const [big, setBig] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const max = big ? 3999999 : 3999;

  const fromNumber = (s: string, b = big) => {
    const max = b ? 3999999 : 3999;
    setN(s);
    const v = Number(s.replace(/[,\s]/g, ""));
    if (!s.trim()) return setR(""), setErr(null);
    if (!Number.isInteger(v) || v < 1 || v > max) return setErr(fmt(t.range, { max: max.toLocaleString() }));
    setErr(null);
    setR(toRoman(v, b).text);
  };
  const fromRomanInput = (s: string) => {
    setR(s);
    if (!s.trim()) return setN(""), setErr(null);
    const v = fromRoman(s, big);
    if (v === null || v > max) return setErr(t.invalidRoman);
    setErr(null);
    setN(String(v));
  };
  const v = Number(n);
  const parts = Number.isInteger(v) && v >= 1 && v <= max ? toRoman(v, big).parts : [];

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-56">
          <Input label={t.number} value={n} onChange={(e) => fromNumber(e.target.value)} inputMode="numeric" dir="ltr" className="font-mono text-lg" />
        </div>
        <div className="min-w-56 flex-1">
          <Input label={t.roman} value={r} onChange={(e) => fromRomanInput(e.target.value)} dir="ltr" className="font-mono text-lg uppercase" autoCapitalize="characters" spellCheck={false} />
        </div>
        <CopyButton text={r} c={c} />
        <Check label={t.big} v={big} set={(b) => (setBig(b), fromNumber(n, b))} />
      </Controls>
      <ErrorText msg={err} />
      {parts.length > 0 && (
        <Panel>
          <p className="mb-3 text-sm font-medium text-text-primary">{t.breakdown}</p>
          <div className="flex flex-wrap gap-2" dir="ltr">
            {parts.map(([val, s], i) => (
              <div key={i} className="rounded-xl border border-border bg-surface-section px-3 py-2 text-center">
                <p className="font-mono text-lg font-semibold text-text-primary">{s}</p>
                <p className="text-xs text-text-tertiary">{val.toLocaleString()}</p>
              </div>
            ))}
          </div>
        </Panel>
      )}
      <Panel>
        <p className="mb-3 text-sm font-medium text-text-primary">{t.symbols}</p>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7" dir="ltr">
          {Object.entries(VAL).map(([k, val]) => (
            <div key={k} className="rounded-xl border border-border px-3 py-2 text-center">
              <p className="font-mono text-lg font-semibold text-text-primary">{k}</p>
              <p className="text-xs text-text-tertiary">{val}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-text-tertiary">{t.rules}</p>
      </Panel>
    </div>
  );
}
