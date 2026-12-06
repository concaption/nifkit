"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CopyButton, Segmented, fmt, type ToolProps } from "./kit";
import { Outputs } from "./_utilities-3/ui";
import { FORMATS, constants, decode, encode, errorSci, parseDecimal, shortest, type Fmt } from "./_utilities-3/fp";

function parseInput(raw: string, f: Fmt): bigint | null {
  const s = raw.trim().toLowerCase().replace(/_/g, "");
  if (!s) return null;
  if (/^0x[0-9a-f]+$/.test(s)) {
    const v = BigInt(s);
    return v < 1n << BigInt(f.bits) ? v : null;
  }
  if (/^0b[01]+$/.test(s)) {
    const v = BigInt(s);
    return v < 1n << BigInt(f.bits) ? v : null;
  }
  if (s === "nan") return encode(NaN, f);
  if (/^[-+]?inf(inity)?$/.test(s)) return encode(s.startsWith("-") ? -Infinity : Infinity, f);
  if (!parseDecimal(s)) return null;
  return encode(Number(s), f);
}

export default function FloatingPointVisualizer({ t, c }: ToolProps) {
  const [fid, setFid] = useState<Fmt["id"]>("single");
  const f = FORMATS.find((x) => x.id === fid)!;
  const [text, setText] = useState("0.1");
  const [bits, setBits] = useState<bigint>(() => encode(0.1, FORMATS[2]));

  const d = useMemo(() => decode(bits, f), [bits, f]);
  const k = useMemo(() => constants(f), [f]);
  const inputDec = parseDecimal(text);
  const err = inputDec && d.kind !== "nan" && d.kind !== "infinity" ? errorSci({ num: d.num, den2: d.den2 }, inputDec) : null;

  const onText = (v: string) => {
    setText(v);
    const b = parseInput(v, f);
    if (b !== null) setBits(b);
  };
  const setFromBits = (b: bigint) => {
    setBits(b);
    const dd = decode(b, f);
    setText(dd.kind === "nan" ? "0x" + b.toString(16).toUpperCase() : shortest(b, f));
  };
  const changeFormat = (id: Fmt["id"]) => {
    const nf = FORMATS.find((x) => x.id === id)!;
    setFid(id);
    const b = parseInput(text, nf) ?? encode(d.number, nf);
    setBits(b);
  };

  const all = bits.toString(2).padStart(f.bits, "0");
  const max = (1n << BigInt(f.bits)) - 1n;
  const positive = d.sign === 0;
  const nextUp = d.kind === "nan" || (positive && d.kind === "infinity") ? null : positive ? bits + 1n : bits === 1n << BigInt(f.bits - 1) ? 1n : bits - 1n;
  const nextDown = d.kind === "nan" || (!positive && d.kind === "infinity") ? null : !positive ? (bits + 1n <= max ? bits + 1n : null) : bits === 0n ? (1n << BigInt(f.bits - 1)) | 1n : bits - 1n;
  const mantBin = all.slice(1 + f.e);
  const hidden = d.kind === "normal" ? "1" : "0";
  const kindVariant = d.kind === "normal" ? "success" : d.kind === "nan" || d.kind === "infinity" ? "error" : "warning";

  const seg = (from: number, to: number, cls: string, role: string) =>
    [...all.slice(from, to)].map((b, i) => {
      const pos = f.bits - 1 - (from + i);
      return (
        <button
          key={pos}
          type="button"
          onClick={() => setFromBits(bits ^ (1n << BigInt(pos)))}
          aria-label={`${role} bit ${pos}`}
          aria-pressed={b === "1"}
          title={`${role}, bit ${pos}`}
          className={`h-8 w-5 shrink-0 rounded-sm font-mono text-xs font-medium transition-[filter] hover:brightness-95 ${cls} ${b === "1" ? "" : "opacity-60"}`}
        >
          {b}
        </button>
      );
    });

  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <Segmented label={t.format} showLabel value={fid} onChange={changeFormat} options={FORMATS.map((x) => ({ value: x.id, label: t[`f_${x.id}`] }))} />
        <Input label={t.input} value={text} onChange={(e) => onText(e.target.value)} dir="ltr" className="font-mono" placeholder="0.1, -2.5e-3, NaN, Infinity, 0x3DCCCCCD" error={text.trim() && parseInput(text, f) === null ? t.invalid : undefined} />
        <div className="flex flex-wrap gap-2">
          {["0.1", "1", "-0", "65504", "1e-7", "3.141592653589793", "NaN", "Infinity"].map((s) => (
            <Button key={s} size="sm" variant="secondary" onClick={() => onText(s)}>
              <span dir="ltr">{s}</span>
            </Button>
          ))}
        </div>
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={kindVariant}>{t[`kind_${d.kind}`]}</Badge>
          <code dir="ltr" className="font-mono text-sm text-text-secondary">
            0x{bits.toString(16).toUpperCase().padStart(f.bits / 4, "0")}
          </code>
          <span className="ms-auto">
            <CopyButton c={c} text={"0x" + bits.toString(16).toUpperCase().padStart(f.bits / 4, "0")} />
          </span>
        </div>
        <div dir="ltr" className="flex flex-wrap gap-0.5 overflow-x-auto pb-1">
          {seg(0, 1, "bg-semantic-error-muted text-semantic-error-muted-foreground", t.sign)}
          <span className="w-1.5" />
          {seg(1, 1 + f.e, "bg-semantic-info-muted text-semantic-info-muted-foreground", t.exponent)}
          <span className="w-1.5" />
          {seg(1 + f.e, f.bits, "bg-brand-primary/15 text-brand-primary-ink dark:text-brand-primary", t.mantissa)}
        </div>
        <p className="text-xs text-text-tertiary">{t.clickBits}</p>
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-xl bg-semantic-error-muted/40 p-3">
            <p className="font-medium text-text-primary">{t.sign}</p>
            <p dir="ltr" className="text-start font-mono text-text-secondary">
              {d.sign} &rarr; {d.sign ? "-1" : "+1"}
            </p>
          </div>
          <div className="rounded-xl bg-semantic-info-muted/40 p-3">
            <p className="font-medium text-text-primary">{t.exponent}</p>
            <p dir="ltr" className="text-start font-mono text-text-secondary">
              {d.expField} - {k.bias} = {d.unbiased ?? "-"}
            </p>
            <p className="text-xs text-text-tertiary">{fmt(t.biasNote, { bias: k.bias })}</p>
          </div>
          <div className="rounded-xl bg-brand-primary/10 p-3">
            <p className="font-medium text-text-primary">{t.mantissa}</p>
            <p dir="ltr" className="break-all text-start font-mono text-xs text-text-secondary">
              {hidden}.{mantBin}
            </p>
            <p className="text-xs text-text-tertiary">{d.kind === "subnormal" ? t.subnormalNote : t.hiddenNote}</p>
          </div>
        </div>
        {d.unbiased !== null && (
          <p dir="ltr" className="text-start font-mono text-sm text-text-primary">
            (-1)<sup>{d.sign}</sup> &times; {hidden}.{mantBin.replace(/0+$/, "") || "0"}<sub>2</sub> &times; 2<sup>{d.unbiased}</sup>
          </p>
        )}
      </div>

      <Outputs
        c={c}
        rows={[
          [t.exact, d.exact],
          [t.shortest, shortest(bits, f)],
          ...(err ? ([[t.error, err]] as [string, string][]) : []),
          [t.nextUp, nextUp === null ? "-" : decode(nextUp, f).exact],
          [t.nextDown, nextDown === null ? "-" : decode(nextDown, f).exact],
          [t.binary, `${all[0]} ${all.slice(1, 1 + f.e)} ${mantBin}`],
        ]}
      />

      <div className="panel grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
        {[
          [t.layout, `1 / ${f.e} / ${f.m}`],
          [t.epsilon, k.epsilon.toExponential(3)],
          [t.digits, `~${k.digits}`],
          [t.maxValue, Number(k.max).toExponential(4)],
          [t.minNormal, Number(k.minNormal).toExponential(4)],
          [t.minSub, Number(k.minSub).toExponential(4)],
        ].map(([l, v]) => (
          <div key={l} className="min-w-0">
            <p className="text-xs text-text-tertiary">{l}</p>
            <p dir="ltr" className="truncate text-start font-mono text-text-primary">
              {v}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
