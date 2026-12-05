"use client";
// Programmer mode: integers in HEX/DEC/OCT/BIN with word size, signedness, bitwise ops and a bit grid (BigInt).
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";
import { CopyButton, fmt, Segmented } from "../kit";
import { useCalc } from "./ctx";
import { loadPart, savePart } from "./store";

type Base = 16 | 10 | 8 | 2;
type Bits = "8" | "16" | "32" | "64";
type PState = { a: string; b: string; bits: Bits; signed: boolean };
const DEFAULT: PState = { a: "202", b: "15", bits: "32", signed: true };

const mask = (bits: number) => (1n << BigInt(bits)) - 1n;
const wrap = (v: bigint, bits: number) => v & mask(bits);
const big = (s: string) => {
  try {
    return BigInt(s || "0");
  } catch {
    return 0n;
  }
};
const toSigned = (v: bigint, bits: number) => (v >> BigInt(bits - 1)) & 1n ? v - (1n << BigInt(bits)) : v;

function parseIn(text: string, base: Base): bigint | null {
  let s = text.trim().replace(/[\s_']/g, "").toLowerCase();
  if (!s) return 0n;
  let neg = false;
  if (s.startsWith("-")) {
    neg = true;
    s = s.slice(1);
  }
  if (base === 16) s = s.replace(/^0x/, "");
  if (base === 2) s = s.replace(/^0b/, "");
  if (base === 8) s = s.replace(/^0o/, "");
  const ok = { 16: /^[0-9a-f]+$/, 10: /^[0-9]+$/, 8: /^[0-7]+$/, 2: /^[01]+$/ }[base];
  if (!ok.test(s)) return null;
  const prefix = { 16: "0x", 10: "", 8: "0o", 2: "0b" }[base];
  const v = BigInt(prefix + s);
  return neg ? -v : v;
}

function show(v: bigint, base: Base, bits: number, signed: boolean) {
  if (base === 10) return (signed ? toSigned(v, bits) : v).toString(10);
  const raw = v.toString(base).toUpperCase();
  if (base === 2) {
    const padded = raw.padStart(bits, "0");
    return padded.replace(/(.{4})(?=.)/g, "$1 ");
  }
  if (base === 16) return raw.padStart(Math.ceil(bits / 4), "0").replace(/(.{4})(?=.)/g, "$1 ");
  return raw;
}

type Op = "and" | "or" | "xor" | "nand" | "nor" | "xnor" | "not" | "neg" | "shl" | "shr" | "sar" | "rol" | "ror" | "add" | "sub" | "mul" | "div" | "mod";
const OPS: { op: Op; label: string; unary?: boolean }[] = [
  { op: "and", label: "AND" },
  { op: "or", label: "OR" },
  { op: "xor", label: "XOR" },
  { op: "nand", label: "NAND" },
  { op: "nor", label: "NOR" },
  { op: "xnor", label: "XNOR" },
  { op: "not", label: "NOT", unary: true },
  { op: "neg", label: "NEG", unary: true },
  { op: "shl", label: "<<" },
  { op: "shr", label: ">>" },
  { op: "sar", label: ">>>a" },
  { op: "rol", label: "ROL" },
  { op: "ror", label: "ROR" },
  { op: "add", label: "+" },
  { op: "sub", label: "−" },
  { op: "mul", label: "×" },
  { op: "div", label: "÷" },
  { op: "mod", label: "mod" },
];

export function ProgrammerPanel() {
  const { t, c, pushHistory, notify } = useCalc();
  const [st, setSt] = useState<PState>(DEFAULT);
  const [loaded, setLoaded] = useState(false);
  const [edit, setEdit] = useState<{ which: "a" | "b"; base: Base; text: string } | null>(null);
  useEffect(() => {
    setSt(loadPart("programmer", DEFAULT));
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) savePart("programmer", st);
  }, [st, loaded]);

  const bits = Number(st.bits);
  const A = wrap(big(st.a), bits);
  const B = wrap(big(st.b), bits);
  const setVal = (which: "a" | "b", v: bigint) => setSt((s) => ({ ...s, [which]: wrap(v, bits).toString() }));

  const apply = (op: Op) => {
    const n = BigInt(bits);
    const sa = st.signed ? toSigned(A, bits) : A;
    const sb = st.signed ? toSigned(B, bits) : B;
    const sh = Number(B % n);
    let r: bigint;
    switch (op) {
      case "and":
        r = A & B;
        break;
      case "or":
        r = A | B;
        break;
      case "xor":
        r = A ^ B;
        break;
      case "nand":
        r = ~(A & B);
        break;
      case "nor":
        r = ~(A | B);
        break;
      case "xnor":
        r = ~(A ^ B);
        break;
      case "not":
        r = ~A;
        break;
      case "neg":
        r = -A;
        break;
      case "shl":
        r = A << B;
        break;
      case "shr":
        r = B >= n ? 0n : A >> B;
        break;
      case "sar":
        r = toSigned(A, bits) >> (B >= n ? n - 1n : B);
        break;
      case "rol":
        r = (A << BigInt(sh)) | (A >> BigInt((bits - sh) % bits));
        break;
      case "ror":
        r = (A >> BigInt(sh)) | (A << BigInt((bits - sh) % bits));
        break;
      case "add":
        r = sa + sb;
        break;
      case "sub":
        r = sa - sb;
        break;
      case "mul":
        r = sa * sb;
        break;
      case "div":
      case "mod":
        if (sb === 0n) {
          notify(t.errDivZero, "error");
          return;
        }
        r = op === "div" ? sa / sb : sa % sb;
        break;
    }
    const res = wrap(r, bits);
    const label = OPS.find((o) => o.op === op)!;
    const shown = (x: bigint) => show(x, 10, bits, st.signed);
    pushHistory(label.unary ? `${label.label} ${shown(A)}` : `${shown(A)} ${label.label} ${shown(B)}`, `${shown(res)} (0x${res.toString(16).toUpperCase()})`, "programmer");
    setVal("a", res);
  };

  const field = (which: "a" | "b", base: Base, name: string) => {
    const v = which === "a" ? A : B;
    const editing = edit && edit.which === which && edit.base === base;
    const text = editing ? edit.text : show(v, base, bits, st.signed);
    const bad = editing && parseIn(edit.text, base) === null;
    return (
      <label key={which + base} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2">
        <span className="font-mono text-[12px] font-semibold text-text-tertiary">{name}</span>
        <input
          value={text}
          onFocus={() => setEdit({ which, base, text: show(v, base, bits, st.signed).replace(/ /g, "") })}
          onBlur={() => setEdit(null)}
          onChange={(e) => {
            const s = e.target.value;
            setEdit({ which, base, text: s });
            const p = parseIn(s, base);
            if (p !== null) setVal(which, p);
          }}
          aria-label={fmt(t.progField, { name, op: which.toUpperCase() })}
          aria-invalid={bad || undefined}
          spellCheck={false}
          autoComplete="off"
          dir="ltr"
          className={cn("field h-9 min-w-0 font-mono text-[13px]", bad && "border-semantic-error")}
        />
        <CopyButton text={show(v, base, bits, st.signed).replace(/ /g, "")} c={c} variant="ghost" />
      </label>
    );
  };

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4" dir="ltr">
      <div className="flex flex-wrap items-center gap-4">
        <Segmented
          value={st.bits}
          onChange={(b) => setSt((s) => ({ ...s, bits: b, a: wrap(big(s.a), Number(b)).toString(), b: wrap(big(s.b), Number(b)).toString() }))}
          label={t.wordSize}
          options={(["8", "16", "32", "64"] as Bits[]).map((b) => ({ value: b, label: `${b}-bit` }))}
        />
        <Switch checked={st.signed} onChange={(signed) => setSt((s) => ({ ...s, signed }))} label={st.signed ? t.signed : t.unsigned} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {(["a", "b"] as const).map((w) => (
          <section key={w} className="space-y-2 rounded-xl border border-border bg-surface-card p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-text-primary">{w === "a" ? t.operandA : t.operandB}</h3>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setVal(w, 0n)}>
                  {c.clear}
                </Button>
                {w === "a" && (
                  <Button size="sm" variant="ghost" onClick={() => setSt((s) => ({ ...s, a: s.b, b: s.a }))}>
                    {t.swap}
                  </Button>
                )}
              </div>
            </div>
            {field(w, 16, "HEX")}
            {field(w, 10, "DEC")}
            {field(w, 8, "OCT")}
            {field(w, 2, "BIN")}
          </section>
        ))}
      </div>
      <div>
        <p className="mb-1.5 text-[12px] text-text-tertiary">{t.progOpsHint}</p>
        <div className="grid grid-cols-6 gap-1 sm:grid-cols-9">
          {OPS.map((o) => (
            <Button key={o.op} size="sm" variant="secondary" onClick={() => apply(o.op)} title={t["pop_" + o.op]} aria-label={t["pop_" + o.op]} className="font-mono">
              {o.label}
            </Button>
          ))}
        </div>
      </div>
      <section className="rounded-xl border border-border bg-surface-card p-3">
        <h3 className="mb-2 text-[13px] font-semibold text-text-secondary">{t.bitGrid}</h3>
        <BitGrid value={A} bits={bits} onToggle={(i) => setVal("a", A ^ (1n << BigInt(i)))} />
      </section>
    </div>
  );
}

function BitGrid({ value, bits, onToggle }: { value: bigint; bits: number; onToggle: (i: number) => void }) {
  const { t } = useCalc();
  const rows: number[][] = [];
  for (let start = bits - 1; start >= 0; start -= 16) rows.push(Array.from({ length: Math.min(16, start + 1) }, (_, k) => start - k));
  return (
    <div className="space-y-2 overflow-x-auto">
      {rows.map((row) => (
        <div key={row[0]} className="flex gap-2">
          {[0, 1, 2, 3].map((nib) => {
            const group = row.slice(nib * 4, nib * 4 + 4);
            if (!group.length) return null;
            return (
              <div key={nib} className="flex flex-col items-center gap-0.5">
                <div className="flex gap-0.5">
                  {group.map((i) => {
                    const on = ((value >> BigInt(i)) & 1n) === 1n;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onToggle(i)}
                        aria-pressed={on}
                        aria-label={fmt(t.bitLabel, { n: i })}
                        className={cn(
                          "h-8 w-6 rounded font-mono text-[13px] transition-colors focus-visible:shadow-focus focus-visible:outline-none sm:w-7",
                          on ? "bg-brand-primary text-brand-on-primary" : "bg-surface-section text-text-tertiary hover:text-text-primary",
                        )}
                      >
                        {on ? 1 : 0}
                      </button>
                    );
                  })}
                </div>
                <span className="font-mono text-[10px] text-text-muted">{group[group.length - 1]}</span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
