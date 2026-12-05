"use client";
// On-screen keypad for the scientific mode. Keys insert text into the active worksheet line.
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Segmented } from "../kit";
import { useCalc } from "./ctx";
import type { SheetApi } from "./Worksheet";

type K = { l: string; ins?: string; back?: number; act?: "ac" | "del" | "eq" | "mc" | "mr" | "mplus" | "mminus" | "ms" | "second" | "hyp"; kind?: "num" | "op" | "fn" | "eq" | "mem"; aria?: string };

const num = (l: string): K => ({ l, ins: l, kind: "num" });
const op = (l: string, ins: string, aria?: string): K => ({ l, ins, kind: "op", aria });
const fn = (l: string, ins: string, back = 0, aria?: string): K => ({ l, ins, back, kind: "fn", aria: aria ?? ins.replace(/\($/, "") });

function trigRow(second: boolean, hyp: boolean): K[] {
  const base = ["sin", "cos", "tan", "sec", "csc", "cot"];
  return base.map((b) => {
    const name = (second ? "a" : "") + b + (hyp ? "h" : "");
    const label = second ? `${b}${hyp ? "h" : ""}⁻¹` : name;
    return fn(label, `${name}(`, 0, name);
  });
}

export function Keypad({ api }: { api: React.RefObject<SheetApi | null> }) {
  const { t, memory, setMemory, notify } = useCalc();
  const [second, setSecond] = useState(false);
  const [hyp, setHyp] = useState(false);
  const [page, setPage] = useState<"num" | "fn">("num");

  const press = (k: K) => {
    const a = api.current;
    if (!a) return;
    switch (k.act) {
      case "ac":
        return a.clearLine();
      case "del":
        return a.backspace();
      case "eq":
        return a.enter();
      case "second":
        return setSecond((s) => !s);
      case "hyp":
        return setHyp((s) => !s);
      case "mc":
        setMemory(0);
        return notify(t.memoryCleared);
      case "mr":
        return a.insert(String(memory));
      case "mplus":
      case "mminus":
      case "ms": {
        const n = a.currentNumber();
        if (n === null) return notify(t.memoryNoNumber, "error");
        const v = k.act === "ms" ? n : memory + (k.act === "mplus" ? n : -n);
        setMemory(v);
        return notify(`M = ${v}`);
      }
    }
    if (k.ins !== undefined) a.insert(k.ins, k.back ?? 0);
  };

  const memRow: K[] = [
    { l: "MC", act: "mc", kind: "mem", aria: t.keyMc },
    { l: "MR", act: "mr", kind: "mem", aria: t.keyMr },
    { l: "M+", act: "mplus", kind: "mem", aria: t.keyMplus },
    { l: "M−", act: "mminus", kind: "mem", aria: t.keyMminus },
    { l: "MS", act: "ms", kind: "mem", aria: t.keyMs },
    { l: "2nd", act: "second", kind: "mem", aria: t.keySecond },
  ];
  const numPad: K[] = [
    op("(", "("),
    op(")", ")"),
    op(",", ", "),
    { l: "AC", act: "ac", kind: "op", aria: t.keyAc },
    { l: "⌫", act: "del", kind: "op", aria: t.keyDel },
    num("7"),
    num("8"),
    num("9"),
    op("÷", " / ", t.keyDivide),
    op("^", "^", t.keyPower),
    num("4"),
    num("5"),
    num("6"),
    op("×", " * ", t.keyMultiply),
    op("x", "x"),
    num("1"),
    num("2"),
    num("3"),
    op("−", " - ", t.keyMinus),
    op("ans", "ans"),
    num("0"),
    num("."),
    op("EXP", "e", t.keyExp),
    op("+", " + ", t.keyPlus),
    { l: "=", act: "eq", kind: "eq", aria: t.keyEquals },
  ];
  const fnPad: K[] = [
    ...trigRow(second, hyp),
    { l: "hyp", act: "hyp", kind: "mem", aria: t.keyHyp },
    second ? fn("eˣ", "exp(") : fn("ln", "ln("),
    second ? fn("10ˣ", "10^") : fn("log", "log10("),
    second ? fn("2ˣ", "2^") : fn("log₂", "log2("),
    fn("logₙ", "log(, )", 3, "log base"),
    fn("x!", "!", 0, t.keyFactorial),
    second ? fn("x³", "^3") : fn("x²", "^2"),
    second ? fn("∛", "cbrt(") : fn("√", "sqrt("),
    fn("ⁿ√", "nthRoot(, )", 3, "nthRoot"),
    fn("1/x", "1/("),
    fn("|x|", "abs("),
    fn("Γ", "gamma("),
    fn("⌊x⌋", "floor("),
    fn("⌈x⌉", "ceil("),
    fn("round", "round("),
    fn("mod", " mod "),
    fn("nCr", "nCr(, )", 3),
    fn("nPr", "nPr(, )", 3),
    fn("gcd", "gcd(, )", 3),
    fn("lcm", "lcm(, )", 3),
    fn("prime?", "isPrime(", 0, "isPrime"),
    fn("rand", "rand()", 0, "rand"),
    fn("π", "pi"),
    fn("e", "e"),
    fn("φ", "phi"),
    fn("i", "i"),
    fn("°", " deg", 0, t.keyDeg),
    fn("%", "%", 0, t.keyPercent),
    fn("→", " to ", 0, t.keyTo),
    fn("∞", "Infinity", 0, t.keyInfinity),
  ];

  const keyCls = (k: K, active?: boolean) =>
    cn(
      "flex h-11 min-w-0 select-none items-center justify-center rounded-lg border px-1 text-[15px] font-medium shadow-xs transition-colors focus-visible:shadow-focus focus-visible:outline-none active:translate-y-px sm:h-10",
      k.kind === "num" && "border-border bg-surface-card text-text-primary hover:border-border-hover",
      k.kind === "op" && "border-border bg-surface-section text-text-primary hover:border-border-hover",
      k.kind === "fn" && "border-border bg-surface-section text-[13px] text-text-primary hover:border-border-hover",
      k.kind === "mem" && "border-transparent bg-transparent text-[13px] text-text-secondary shadow-none hover:bg-surface-section",
      k.kind === "eq" && "border-transparent bg-brand-primary font-semibold text-brand-on-primary hover:bg-brand-primary-strong",
      active && "bg-brand-primary-light text-brand-primary-ink",
    );
  const btn = (k: K, i: number) => (
    <button
      key={k.l + i}
      type="button"
      aria-label={k.aria ?? k.l}
      aria-pressed={k.act === "second" ? second : k.act === "hyp" ? hyp : undefined}
      // Keep focus (and the caret) in the worksheet line.
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => press(k)}
      className={keyCls(k, (k.act === "second" && second) || (k.act === "hyp" && hyp))}
    >
      {k.l}
    </button>
  );

  return (
    <div className="border-t border-border bg-surface-page/60 p-2" dir="ltr" aria-label={t.keypad} role="group">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="grid flex-1 grid-cols-6 gap-1 sm:max-w-md">{memRow.map(btn)}</div>
        <div className="lg:hidden">
          <Segmented
            value={page}
            onChange={setPage}
            label={t.keypad}
            options={[
              { value: "num", label: "123" },
              { value: "fn", label: "f(x)" },
            ]}
          />
        </div>
      </div>
      <div className="grid gap-2 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className={cn("grid grid-cols-6 gap-1", page !== "fn" && "max-lg:hidden")}>{fnPad.map(btn)}</div>
        <div className={cn("grid grid-cols-5 gap-1", page !== "num" && "max-lg:hidden")}>{numPad.map(btn)}</div>
      </div>
      {memory !== 0 && <p className="mt-1.5 text-end font-mono text-[11px] text-text-tertiary">M = {memory}</p>}
    </div>
  );
}
