"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, ErrorText, Stat, Stats, fmt, type ToolProps } from "./kit";
import { CopyIcon } from "./_developer/ui";

const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const PREFIX: Record<number, string> = { 2: "0b", 8: "0o", 16: "0x" };

function parse(raw: string, base: number): bigint {
  let s = raw.trim().replace(/[\s_,']/g, "").toLowerCase();
  let neg = false;
  if (s.startsWith("-")) {
    neg = true;
    s = s.slice(1);
  }
  if (PREFIX[base] && s.startsWith(PREFIX[base])) s = s.slice(2);
  if (!s) throw new Error("");
  let v = 0n;
  const B = BigInt(base);
  for (const ch of s) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= base) throw new Error(ch);
    v = v * B + BigInt(d);
  }
  return neg ? -v : v;
}

function group(s: string, n: number, sep: string) {
  const neg = s.startsWith("-");
  const x = neg ? s.slice(1) : s;
  const out = x.replace(new RegExp(`\\B(?=(.{${n}})+(?!.))`, "g"), sep);
  return (neg ? "-" : "") + out;
}

export default function NumberBaseConverter({ t, c }: ToolProps) {
  const [val, setVal] = useState<bigint | null>(255n);
  const [edit, setEdit] = useState<{ b: number; s: string; key?: string } | null>(null);
  const [err, setErr] = useState("");
  const [custom, setCustom] = useState<number | null>(36);
  const [grouped, setGrouped] = useState(false);
  const [upper, setUpper] = useState(true);

  const cb = Math.max(2, Math.min(36, custom || 36));
  const bases = [
    { b: 2, label: t.binary, g: 4 },
    { b: 8, label: t.octal, g: 3 },
    { b: 10, label: t.decimal, g: 3 },
    { b: 16, label: t.hex, g: 2 },
    { b: cb, label: fmt(t.custom, { base: cb }), g: 4, key: "custom" },
  ];

  const render = (b: number, g: number) => {
    if (val === null) return "";
    let s = val.toString(b);
    if (upper) s = s.toUpperCase();
    if (grouped) s = group(s, g, b === 10 ? "," : " ");
    return s;
  };

  const abs = val === null ? 0n : val < 0n ? -val : val;
  const bits = abs === 0n ? 1 : abs.toString(2).length;

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <NumberField className="w-36" label={t.customBase} value={custom} onChange={setCustom} min={2} max={36} allowEmpty />
        <Check label={t.grouped} v={grouped} set={setGrouped} />
        <Check label={t.uppercase} v={upper} set={setUpper} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {bases.map(({ b, label, g, key }) => {
          const id = `base-${key ?? b}`;
          const shown = edit && edit.b === b && editKey(edit, key) ? edit.s : render(b, g);
          return (
            <div key={key ?? b} className="panel min-w-0">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="text-sm font-medium text-text-primary" htmlFor={id}>
                  {label} <span className="text-text-muted">({b})</span>
                </label>
                <CopyIcon text={shown} c={c} />
              </div>
              <input
                id={id}
                className="field font-mono"
                dir="ltr"
                spellCheck={false}
                autoComplete="off"
                value={shown}
                onChange={(e) => {
                  setEdit({ b, s: e.target.value, key });
                  if (!e.target.value.trim()) return setVal(null), setErr("");
                  try {
                    setVal(parse(e.target.value, b));
                    setErr("");
                  } catch (x) {
                    setErr(fmt(t.invalid, { ch: x instanceof Error ? x.message : "", base: b }));
                  }
                }}
                onBlur={() => setEdit(null)}
              />
              {PREFIX[b] && !key && val !== null && <p className="mt-1 font-mono text-xs text-text-tertiary" dir="ltr">{PREFIX[b] + (val < 0n ? "-" : "") + abs.toString(b)}</p>}
            </div>
          );
        })}
      </div>
      <ErrorText msg={err} />
      {val !== null && (
        <Stats className="lg:grid-cols-3">
          <Stat label={t.bits} value={bits} />
          <Stat label={t.bytes} value={Math.ceil(bits / 8)} />
          <Stat label={t.digits} value={abs.toString(10).length} />
        </Stats>
      )}
    </div>
  );
}

function editKey(e: { key?: string } | null, key?: string) {
  return (e?.key ?? "") === (key ?? "");
}
