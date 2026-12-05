"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Codec } from "./_encode/Codec";
import { Check, CopyButton, fmt, type ToolProps } from "./kit";

/** Shift Latin letters (and optionally digits) by n; everything else is kept. */
function shift(s: string, n: number, digits: boolean) {
  const k = ((n % 26) + 26) % 26;
  const d = ((n % 10) + 10) % 10;
  return s.replace(/[A-Za-z0-9]/g, (ch) => {
    const c = ch.charCodeAt(0);
    if (c >= 65 && c <= 90) return String.fromCharCode(((c - 65 + k) % 26) + 65);
    if (c >= 97 && c <= 122) return String.fromCharCode(((c - 97 + k) % 26) + 97);
    return digits ? String.fromCharCode(((c - 48 + d) % 10) + 48) : ch;
  });
}

// English letter frequencies (%), A to Z.
const EN = [8.17, 1.49, 2.78, 4.25, 12.7, 2.23, 2.02, 6.09, 6.97, 0.15, 0.77, 4.03, 2.41, 6.75, 7.51, 1.93, 0.1, 5.99, 6.33, 9.06, 2.76, 0.98, 2.36, 0.15, 1.97, 0.07];

/** Chi-squared distance from English letter frequencies: lower means more English-like. */
function chi2(s: string) {
  const counts = new Array(26).fill(0);
  let n = 0;
  for (const ch of s.toLowerCase()) {
    const c = ch.charCodeAt(0) - 97;
    if (c >= 0 && c < 26) {
      counts[c]++;
      n++;
    }
  }
  if (!n) return Infinity;
  return counts.reduce((a, o, i) => {
    const e = (EN[i] / 100) * n;
    return a + (o - e) ** 2 / e;
  }, 0);
}

export default function CaesarCipher({ t, c }: ToolProps) {
  const [n, setN] = useState(3);
  const [digits, setDigits] = useState(false);
  const [showAll, setShowAll] = useState(true);
  return (
    <Codec
      t={t}
      c={c}
      ltr={false}
      encLabel={t.encrypt}
      decLabel={t.decrypt}
      samples={{ enc: "Meet me at the old oak tree at noon. Bring 2 maps!", dec: "Phhw ph dw wkh rog rdn wuhh dw qrrq. Eulqj 2 pdsv!" }}
      deps={[n, digits]}
      outName={(m) => (m === "enc" ? "ciphertext.txt" : "plaintext.txt")}
      transform={(s, mode) => shift(s, mode === "enc" ? n : -n, digits)}
      controls={() => (
        <>
          <div className="w-64">
            <Slider label={t.shift} value={n} onChange={setN} min={1} max={25} showValue formatValue={(v) => `${v} (A → ${String.fromCharCode(65 + v)})`} />
          </div>
          <Check label={t.digits} v={digits} set={setDigits} />
          <Check label={t.showAll} v={showAll} set={setShowAll} />
        </>
      )}
      below={(input, _out, mode) => (showAll ? <AllShifts t={t} c={c} input={input} mode={mode} digits={digits} current={n} pick={setN} /> : null)}
    />
  );
}

function AllShifts({ t, c, input, mode, digits, current, pick }: { t: Record<string, string>; c: ToolProps["c"]; input: string; mode: "enc" | "dec"; digits: boolean; current: number; pick: (n: number) => void }) {
  const rows = useMemo(() => {
    const text = input.slice(0, 2000);
    const list = Array.from({ length: 25 }, (_, i) => {
      const k = i + 1;
      const out = shift(text, mode === "enc" ? k : -k, digits);
      return { k, out, score: chi2(out) };
    });
    const best = list.reduce((a, b) => (b.score < a.score ? b : a), list[0]);
    return { list, best: Number.isFinite(best.score) ? best.k : -1 };
  }, [input, mode, digits]);
  if (!input.trim()) return null;
  return (
    <div className="panel space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-text-primary">{t.allShifts}</p>
        {rows.best > 0 && mode === "dec" && <p className="text-sm text-text-secondary">{fmt(t.bestGuess, { n: rows.best })}</p>}
      </div>
      <div className="divide-y divide-border">
        {rows.list.map((r) => (
          <div key={r.k} className={cn("flex items-start gap-3 py-2", r.k === current && "bg-brand-primary-light/40")}>
            <Button type="button" size="sm" variant={r.k === current ? "primary" : "ghost"} className="w-14 shrink-0 font-mono" onClick={() => pick(r.k)} aria-label={fmt(t.useShift, { n: r.k })}>
              {r.k}
            </Button>
            <p className="min-w-0 flex-1 break-words pt-1 font-mono text-[13px] text-text-primary" dir="ltr">
              {r.out.length > 300 ? r.out.slice(0, 300) + "…" : r.out}
            </p>
            {r.k === rows.best && mode === "dec" && <Badge variant="success">{t.likely}</Badge>}
            <CopyButton text={r.out} c={c} />
          </div>
        ))}
      </div>
    </div>
  );
}
