"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, CopyButton, ErrorText, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, H, Mono } from "./_eng-computer/ui";

type Fmt = "dec" | "bin" | "hex";

const group = (s: string) => s.replace(/(?=(?:[01]{4})+$)/g, " ").trim();
const toBin = (v: bigint, n: number) => v.toString(2).padStart(n, "0");
const toHex = (v: bigint, n: number) => v.toString(16).toUpperCase().padStart(Math.ceil(n / 4), "0");
const mask = (n: number) => (1n << BigInt(n)) - 1n;

/** Parse into a raw n-bit pattern. Decimal may be signed (two's complement) or unsigned. */
function parse(s: string, f: Fmt, n: number): { bits: bigint; dec?: bigint } | { err: string } {
  const x = s.trim().replace(/[\s_]/g, "");
  if (!x) return { err: "empty" };
  const N = BigInt(n);
  if (f === "dec") {
    if (!/^[-+]?\d+$/.test(x)) return { err: "badDec" };
    const v = BigInt(x);
    if (v < -(1n << (N - 1n)) || v > mask(n)) return { err: "range" };
    return { bits: v < 0n ? (1n << N) + v : v, dec: v };
  }
  const body = x.replace(f === "bin" ? /^0b/i : /^0x/i, "");
  if (f === "bin" ? !/^[01]+$/.test(body) : !/^[0-9a-f]+$/i.test(body)) return { err: f === "bin" ? "badBin" : "badHex" };
  const v = BigInt((f === "bin" ? "0b" : "0x") + body);
  if (v > mask(n)) return { err: "tooWide" };
  return { bits: v };
}

/** Auto-detect 0b / 0x prefixes, else signed decimal. */
const parseAuto = (s: string, n: number) => {
  const x = s.trim();
  return parse(x, /^0b/i.test(x) ? "bin" : /^0x/i.test(x) ? "hex" : "dec", n);
};

function decode(p: bigint, n: number) {
  const N = BigInt(n);
  const sign = (p >> (N - 1n)) & 1n;
  const mag = p & mask(n - 1);
  return {
    unsigned: p,
    twos: sign ? p - (1n << N) : p,
    ones: sign ? -(mask(n) ^ p) : p,
    signMag: sign ? -mag : mag,
    excess: p - (1n << (N - 1n)),
  };
}

export default function TwosComplementCalculator({ t, c }: ToolProps) {
  const [n, setN] = useState(8);
  const [val, setVal] = useState("-42");
  const [f, setF] = useState<Fmt>("dec");
  const [a, setA] = useState("100");
  const [b, setB] = useState("50");
  const [op, setOp] = useState<"add" | "sub">("add");

  const N = BigInt(n);
  const minS = -(1n << (N - 1n)), maxS = (1n << (N - 1n)) - 1n;
  const parsed = useMemo(() => parse(val, f, n), [val, f, n]);

  const arith = useMemo(() => {
    const pa = parseAuto(a, n), pb = parseAuto(b, n);
    if ("err" in pa || "err" in pb) return null;
    const A = pa.bits, B0 = pb.bits;
    const B = op === "add" ? B0 : (mask(n) ^ B0); // subtraction adds the inverted B with carry-in 1
    const cin = op === "add" ? 0n : 1n;
    let carry = cin;
    const carries: number[] = [];
    let r = 0n;
    for (let i = 0n; i < N; i++) {
      const x = (A >> i) & 1n, y = (B >> i) & 1n;
      const s = x ^ y ^ carry;
      carries.push(Number(carry));
      carry = (x & y) | (x & carry) | (y & carry);
      r |= s << i;
    }
    const cout = Number(carry);
    const cIntoMsb = carries[n - 1];
    const V = cIntoMsb !== cout;
    const dA = decode(A, n).twos, dB = decode(B0, n).twos;
    const exact = op === "add" ? dA + dB : dA - dB;
    return { A, B0, B, r, cout, V, carries, exact, dA, dB, cin };
  }, [a, b, op, n, N]);

  const err = "err" in parsed ? fmt(t["err_" + parsed.err], { min: minS.toString(), max: mask(n).toString(), n }) : null;
  const p = "err" in parsed ? null : parsed;
  const d = p ? decode(p.bits, n) : null;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.width} showLabel value={[4, 8, 16, 32, 64].includes(n) ? String(n) : "x"} options={[4, 8, 16, 32, 64].map((k) => ({ value: String(k), label: String(k) })).concat([{ value: "x", label: t.custom }])} onChange={(v) => v !== "x" ? setN(+v) : setN(12)} />
        <div className="w-36">
          <NumberField label={t.bits} value={n} min={2} max={128} onChange={(v) => setN(v ?? 8)} />
        </div>
      </Controls>

      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t.value} className="min-w-48 flex-1">
            <Input value={val} dir="ltr" className="font-mono" aria-label={t.value} onChange={(e) => setVal(e.target.value)} />
          </Field>
          <Segmented label={t.inputFormat} showLabel value={f} options={[{ value: "dec", label: t.decimal }, { value: "bin", label: t.binary }, { value: "hex", label: "Hex" }]} onChange={setF} />
        </div>
        <ErrorText msg={err} />
        <p className="text-xs text-text-tertiary" dir="auto">{fmt(t.rangeNote, { n, smin: minS.toString(), smax: maxS.toString(), umax: mask(n).toString() })}</p>
      </Panel>

      {p && d && (
        <Panel className="space-y-4">
          <H end={<CopyButton text={toBin(p.bits, n)} c={c} />}>{t.pattern}</H>
          <p className="break-all rounded-xl bg-surface-section px-3 py-2 font-mono text-lg tracking-wide text-text-primary" dir="ltr">
            <span className="text-brand-primary">{toBin(p.bits, n)[0]}</span>
            {group(toBin(p.bits, n)).slice(1)}
          </p>
          <Stats>
            <Stat label="Hex" value={<span dir="ltr">0x{toHex(p.bits, n)}</span>} />
            <Stat label={t.twos} value={<span dir="ltr">{d.twos.toString()}</span>} />
            <Stat label={t.unsigned} value={<span dir="ltr">{d.unsigned.toString()}</span>} />
            <Stat label={t.signBit} value={toBin(p.bits, n)[0]} />
          </Stats>
          <div>
            <p className="label">{t.decodeTitle}</p>
            <DataTable
              head={[t.scheme, t.meaning, t.range]}
              rows={[
                [t.unsigned, d.unsigned.toString(), `0 .. ${mask(n)}`],
                [t.twos, d.twos.toString(), `${minS} .. ${maxS}`],
                [t.ones, d.ones === 0n && p.bits === mask(n) ? "-0" : d.ones.toString(), `${-maxS} .. ${maxS}`],
                [t.signMag, d.signMag === 0n && p.bits !== 0n ? "-0" : d.signMag.toString(), `${-maxS} .. ${maxS}`],
                [fmt(t.excess, { k: (1n << (N - 1n)).toString() }), d.excess.toString(), `${minS} .. ${maxS}`],
              ]}
            />
          </div>
          {p.dec !== undefined && <Encode t={t} n={n} v={p.dec} />}
        </Panel>
      )}

      <Panel className="space-y-4">
        <H>{t.arithmetic}</H>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="A" className="min-w-32 flex-1">
            <Input value={a} dir="ltr" className="font-mono" aria-label="A" onChange={(e) => setA(e.target.value)} />
          </Field>
          <Segmented label={t.operation} showLabel value={op} options={[{ value: "add", label: "A + B" }, { value: "sub", label: "A - B" }]} onChange={setOp} />
          <Field label="B" className="min-w-32 flex-1">
            <Input value={b} dir="ltr" className="font-mono" aria-label="B" onChange={(e) => setB(e.target.value)} />
          </Field>
        </div>
        {!arith && <ErrorText msg={fmt(t.err_operand, { min: minS.toString(), max: mask(n).toString(), n })} />}
        {arith && (
          <>
            <div className="overflow-auto rounded-xl bg-surface-section px-3 py-2 font-mono text-sm leading-6 text-text-primary" dir="ltr">
              <div className="text-text-tertiary">{"  "}{arith.carries.slice().reverse().join("")}<span className="ms-3 text-xs">{t.carries}</span></div>
              <div>{"  "}{toBin(arith.A, n)}<span className="ms-3 text-xs text-text-tertiary">A = {arith.dA.toString()}</span></div>
              <div>{op === "add" ? "+ " : "+ "}{toBin(arith.B, n)}<span className="ms-3 text-xs text-text-tertiary">{op === "add" ? `B = ${arith.dB}` : fmt(t.invB, { b: arith.dB.toString() })}</span></div>
              <div className="border-t border-border">{arith.cout}{" "}{toBin(arith.r, n)}<span className="ms-3 text-xs text-text-tertiary">{t.result}</span></div>
            </div>
            <Stats>
              <Stat label={t.signedResult} value={<span dir="ltr">{decode(arith.r, n).twos.toString()}</span>} hint={arith.V ? fmt(t.trueValue, { v: arith.exact.toString() }) : undefined} />
              <Stat label={t.unsignedResult} value={<span dir="ltr">{arith.r.toString()}</span>} />
              <Stat label={t.flags} live value={<span dir="ltr">C={arith.cout} V={arith.V ? 1 : 0} N={Number((arith.r >> (N - 1n)) & 1n)} Z={arith.r === 0n ? 1 : 0}</span>} />
              <Stat label={t.overflow} value={arith.V ? <span className="text-semantic-error">{t.yes}</span> : <span className="text-semantic-success">{t.no}</span>} hint={t.overflowHint} />
            </Stats>
          </>
        )}
      </Panel>
    </div>
  );
}

function Encode({ t, n, v }: { t: Record<string, string>; n: number; v: bigint }) {
  const N = BigInt(n);
  const maxS = (1n << (N - 1n)) - 1n;
  const abs = v < 0n ? -v : v;
  const absBits = toBin(abs & mask(n), n);
  const inv = toBin(mask(n) ^ abs, n);
  const fits = abs <= maxS;
  const rows: string[][] = [];
  rows.push([t.signMag, fits ? (v < 0n ? "1" + toBin(abs, n - 1) : toBin(abs, n)) : t.outOfRange]);
  rows.push([t.ones, fits ? (v < 0n ? inv : toBin(abs, n)) : t.outOfRange]);
  rows.push([t.twos, v >= -(1n << (N - 1n)) && v <= maxS ? toBin(v < 0n ? (1n << N) + v : v, n) : t.outOfRange]);
  const ex = v + (1n << (N - 1n));
  rows.push([fmt(t.excess, { k: (1n << (N - 1n)).toString() }), ex >= 0n && ex <= mask(n) ? toBin(ex, n) : t.outOfRange]);
  return (
    <div className="space-y-3">
      <p className="label">{fmt(t.encodeTitle, { v: v.toString(), n })}</p>
      <DataTable head={[t.scheme, t.bitsCol]} rows={rows.map((r) => [r[0], <span key="b" className="font-mono">{r[1]}</span>])} />
      {v < 0n && abs <= (1n << (N - 1n)) && (
        <div className="space-y-1 text-sm text-text-secondary">
          <p className="label">{t.howTo}</p>
          <p>1. {t.step1} <Mono>{absBits}</Mono></p>
          <p>2. {t.step2} <Mono>{inv}</Mono></p>
          <p>3. {t.step3} <Mono>{toBin(((mask(n) ^ abs) + 1n) & mask(n), n)}</Mono></p>
        </div>
      )}
    </div>
  );
}
