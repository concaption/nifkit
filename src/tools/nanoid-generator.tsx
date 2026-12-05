"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { RefreshCw } from "@/components/icons";
import { Controls, CopyButton, DownloadButton, ErrorText, Stat, Stats, fmt, type ToolProps } from "./kit";

const PRESETS: Record<string, string> = {
  urlsafe: "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict",
  alnum: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  lower: "0123456789abcdefghijklmnopqrstuvwxyz",
  hex: "0123456789abcdef",
  numbers: "0123456789",
  nolook: "346789ABCDEFGHJKLMNPQRTUVWXYabcdefghijkmnpqrtwxyz",
};

/** Uniform random IDs: rejection sampling with a bit mask, like nanoid's customAlphabet. */
function makeId(alphabet: string[], size: number) {
  const len = alphabet.length;
  if (len === 1) return alphabet[0].repeat(size);
  const mask = (2 << (31 - Math.clz32((len - 1) | 1))) - 1;
  const step = Math.ceil((1.6 * mask * size) / len);
  let id = "";
  while (true) {
    const bytes = crypto.getRandomValues(new Uint8Array(Math.min(step, 65536)));
    for (let i = 0; i < bytes.length; i++) {
      const v = bytes[i] & mask;
      if (v < len) {
        id += alphabet[v];
        if (id.length === size) return id;
      }
    }
  }
}

function humanTime(seconds: number, t: Record<string, string>) {
  const units: [number, string][] = [
    [31557600 * 1e9, t.uBillionYears],
    [31557600 * 1e6, t.uMillionYears],
    [31557600 * 1000, t.uThousandYears],
    [31557600, t.uYears],
    [86400, t.uDays],
    [3600, t.uHours],
    [60, t.uMinutes],
    [1, t.uSeconds],
  ];
  if (!isFinite(seconds)) return t.forever;
  for (const [s, label] of units) if (seconds >= s) return fmt(label, { n: Math.round(seconds / s).toLocaleString() });
  return t.lessThanSecond;
}

export default function NanoidGenerator({ t, c }: ToolProps) {
  const [preset, setPreset] = useState("urlsafe");
  const [custom, setCustom] = useState("");
  const [size, setSize] = useState<number | null>(21);
  const [count, setCount] = useState<number | null>(10);
  const [rate, setRate] = useState<number | null>(1000);
  const [list, setList] = useState<string[]>([]);

  const alphaStr = preset === "custom" ? custom : PRESETS[preset];
  const alphabet = [...new Set(Array.from(alphaStr))];
  const tooSmall = alphabet.length < 2 || alphabet.length > 256;
  const sz = Math.max(2, Math.min(256, size || 21));

  const gen = useCallback(() => {
    if (tooSmall) return setList([]);
    setList(Array.from({ length: Math.max(1, Math.min(10000, count || 1)) }, () => makeId(alphabet, sz)));
  }, [alphaStr, sz, count, tooSmall]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(gen, [alphaStr, sz, count]); // eslint-disable-line react-hooks/exhaustive-deps

  // Birthday bound: IDs until a 1% chance of a collision.
  const bits = tooSmall ? 0 : sz * Math.log2(alphabet.length);
  const idsFor1pct = Math.sqrt(2 * Math.pow(2, bits) * -Math.log(1 - 0.01));
  const perSec = Math.max(1, rate || 1) / 3600;
  const text = list.join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.alphabet}
          containerClassName="w-64"
          value={preset}
          onChange={setPreset}
          options={[
            { value: "urlsafe", label: t.pUrlsafe },
            { value: "alnum", label: t.pAlnum },
            { value: "lower", label: t.pLower },
            { value: "hex", label: t.pHex },
            { value: "numbers", label: t.pNumbers },
            { value: "nolook", label: t.pNolook },
            { value: "custom", label: t.pCustom },
          ]}
        />
        <NumberField className="w-28" label={t.size} value={size} onChange={setSize} min={2} max={256} allowEmpty />
        <NumberField className="w-28" label={t.count} value={count} onChange={setCount} min={1} max={10000} allowEmpty />
        <Button type="button" variant="secondary" onClick={gen} className="gap-1.5" disabled={tooSmall}>
          <RefreshCw size={15} aria-hidden="true" />
          {c.generate}
        </Button>
      </Controls>
      {preset === "custom" && (
        <div className="panel">
          <Input label={t.customAlphabet} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="abcdef123456" dir="ltr" className="font-mono" />
          <ErrorText msg={tooSmall ? t.alphabetTooSmall : null} />
        </div>
      )}
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <code className="min-w-0 break-all text-xs text-text-tertiary" dir="ltr">
            {alphabet.join("")}
          </code>
          <div className="flex gap-2">
            <DownloadButton data={text} filename="ids.txt" c={c} />
            <CopyButton text={text} c={c} variant="primary" />
          </div>
        </div>
        <pre className="max-h-[24rem] overflow-auto rounded-xl bg-surface-section p-3 font-mono text-[13px] leading-6 text-text-primary" dir="ltr">
          {text}
        </pre>
      </div>
      {!tooSmall && (
        <div className="space-y-3">
          <div className="panel flex flex-wrap items-end gap-4">
            <NumberField className="w-56" label={t.rate} value={rate} onChange={setRate} min={1} allowEmpty suffix={t.perHour} />
            <p className="pb-2.5 text-sm text-text-secondary">{t.collisionHint}</p>
          </div>
          <Stats className="lg:grid-cols-3">
            <Stat label={t.entropy} value={`${bits.toFixed(1)} ${t.bits}`} />
            <Stat label={t.idsFor1pct} value={idsFor1pct > 1e15 ? idsFor1pct.toExponential(2) : Math.round(idsFor1pct).toLocaleString()} />
            <Stat label={t.timeFor1pct} value={humanTime(idsFor1pct / perSec, t)} />
          </Stats>
        </div>
      )}
    </div>
  );
}
