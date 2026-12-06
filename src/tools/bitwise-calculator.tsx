"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Check, CopyButton, ErrorText, Segmented, type ToolProps } from "./kit";
import { bin, byteSwap, evaluate, group, hex, oct, parseInt2, popcount, toS, toU, type Width } from "./_utilities-3/bits";
import { DataTable } from "./_utilities-3/ui";

function BitGrid({ v, w, onToggle, label }: { v: bigint; w: Width; onToggle?: (bit: number) => void; label: string }) {
  const bits = bin(v, w);
  const bytes = bits.match(/.{8}/g) ?? [bits];
  return (
    <div dir="ltr" className="flex flex-wrap gap-x-3 gap-y-2" role="group" aria-label={label}>
      {bytes.map((byte, bi) => (
        <div key={bi} className="flex gap-0.5">
          {[...byte].map((b, i) => {
            const pos = w - 1 - (bi * 8 + i);
            if (!onToggle)
              return (
                <span key={i} title={`bit ${pos}`} className={`flex h-7 w-6 items-center justify-center rounded-sm font-mono text-xs ${b === "1" ? "bg-brand-primary text-brand-on-primary" : "bg-surface-elevated text-text-tertiary"}`}>
                  {b}
                </span>
              );
            return (
              <button
                key={i}
                type="button"
                onClick={() => onToggle(pos)}
                aria-label={`${label} bit ${pos}`}
                aria-pressed={b === "1"}
                title={`bit ${pos}`}
                className={`h-7 w-6 rounded-sm font-mono text-xs transition-colors ${b === "1" ? "bg-brand-primary text-brand-on-primary" : "bg-surface-elevated text-text-tertiary hover:text-text-primary"}`}
              >
                {b}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export default function BitwiseCalculator({ t, c }: ToolProps) {
  const [aText, setAText] = useState("0b1100_1010");
  const [bText, setBText] = useState("0x0F");
  const [width, setWidth] = useState<Width>(8);
  const [signed, setSigned] = useState(false);
  const [shift, setShift] = useState<number | null>(2);
  const [expr, setExpr] = useState("(A & B) << 2 | ~A >>> 4");

  const A = parseInt2(aText);
  const B = parseInt2(bText);
  const n = BigInt(Math.max(0, Math.min(width - 1, shift ?? 0)));
  const show = (v: bigint) => (signed ? toS(v, width) : toU(v, width));

  const exprResult = useMemo(() => {
    if (!expr.trim()) return null;
    try {
      return { v: evaluate(expr, { A: A ?? 0n, B: B ?? 0n }, width, signed) };
    } catch (e) {
      return { err: (e as Error).message };
    }
  }, [expr, A, B, width, signed]);

  const toggle = (which: "A" | "B", bit: number) => {
    const cur = toU((which === "A" ? A : B) ?? 0n, width) ^ (1n << BigInt(bit));
    const txt = "0b" + group(cur.toString(2).padStart(width, "0"), 4, "_");
    if (which === "A") setAText(txt);
    else setBText(txt);
  };

  const rows: [string, string, bigint][] = [];
  if (A !== null && B !== null) {
    rows.push(["A & B", t.and, A & B], ["A | B", t.or, A | B], ["A ^ B", t.xor, A ^ B], ["~A", t.notA, ~A], ["~B", t.notB, ~B], ["~(A & B)", "NAND", ~(A & B)], ["~(A | B)", "NOR", ~(A | B)], ["A & ~B", t.clearBits, A & ~B]);
    rows.push([`A << ${n}`, t.shl, toU(A, width) << n], [`A >> ${n}`, t.sar, (signed ? toS(A, width) : toU(A, width)) >> n], [`A >>> ${n}`, t.shr, toU(A, width) >> n]);
  }

  const reprRow = (label: string, v: bigint) => [label, String(show(v)), String(toU(v, width)), "0x" + hex(v, width), group(bin(v, width), 4), oct(v, width)];

  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Segmented label={t.width} showLabel value={String(width) as "8"} onChange={(v) => setWidth(Number(v) as Width)} options={["8", "16", "32", "64"].map((w) => ({ value: w as "8", label: `${w}-bit` }))} />
          <Check label={t.signed} v={signed} set={setSigned} />
          <div className="w-36">
            <NumberField label={t.shiftBy} value={shift} onChange={setShift} min={0} max={width - 1} />
          </div>
        </div>
        {(["A", "B"] as const).map((k) => {
          const v = k === "A" ? A : B;
          const txt = k === "A" ? aText : bText;
          return (
            <div key={k} className="space-y-2">
              <Input label={`${k} (${t.inputHint})`} value={txt} onChange={(e) => (k === "A" ? setAText(e.target.value) : setBText(e.target.value))} dir="ltr" className="font-mono" error={txt.trim() && v === null ? t.invalid : undefined} />
              {v !== null && (
                <>
                  <BitGrid v={v} w={width} label={k} onToggle={(b) => toggle(k, b)} />
                  <p dir="ltr" className="text-start font-mono text-xs text-text-tertiary">
                    {String(show(v))} &middot; 0x{hex(v, width)} &middot; {t.popcount} {popcount(v, width)} &middot; {t.byteSwap} 0x{hex(byteSwap(v, width), width)}
                  </p>
                </>
              )}
            </div>
          );
        })}
      </div>

      {rows.length > 0 && (
        <DataTable
          caption={t.results}
          head={[t.operation, signed ? t.decSigned : t.decimal, t.unsigned, "Hex", t.binary, t.octal]}
          ltrCols={[0, 1, 2, 3, 4, 5]}
          rows={rows.map(([op, name, v]) => {
            const r = reprRow(op, v);
            return [
              <span key="o" title={name}>
                {r[0]} <span className="font-sans text-text-tertiary">{name}</span>
              </span>,
              ...r.slice(1),
            ];
          })}
        />
      )}

      <div className="panel space-y-2">
        <Input label={t.expression} value={expr} onChange={(e) => setExpr(e.target.value)} dir="ltr" className="font-mono" placeholder="(A & 0xF0) >> 4" />
        <p className="text-xs text-text-tertiary">{t.exprHint}</p>
        {exprResult && "err" in exprResult && <ErrorText msg={exprResult.err} />}
        {exprResult && "v" in exprResult && exprResult.v !== undefined && (
          <div className="space-y-2">
            <BitGrid v={exprResult.v} w={width} label={t.result} />
            <div className="flex flex-wrap items-center gap-3" dir="ltr">
              <code className="font-mono text-sm text-text-primary">{String(show(exprResult.v))}</code>
              <code className="font-mono text-sm text-text-secondary">0x{hex(exprResult.v, width)}</code>
              <CopyButton c={c} text={String(show(exprResult.v))} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
