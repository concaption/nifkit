"use client";
import { useCallback, useEffect, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, MoreOptions, type ToolProps } from "./kit";
import { randomBytes, toB64, toB64Url, toHex } from "./_security/random";
import { Chips, Readout, ValueList } from "./_security/ui";

type Fmt = "hex" | "b64" | "b64url";
const PRESETS: { bytes: number; key: string }[] = [
  { bytes: 16, key: "p16" },
  { bytes: 24, key: "p24" },
  { bytes: 32, key: "p32" },
  { bytes: 64, key: "p64" },
];
const FMT_LABEL: Record<Fmt, string> = { b64: "Base64", b64url: "Base64URL", hex: "Hex" };
const enc = (u: Uint8Array, f: Fmt) => (f === "hex" ? toHex(u) : f === "b64" ? toB64(u) : toB64Url(u));

export default function RandomBase64({ t, c }: ToolProps) {
  const [bytes, setBytes] = useState<number | null>(32);
  const [count, setCount] = useState<number | null>(1);
  const [keys, setKeys] = useState<Uint8Array[]>([]);
  const [view, setView] = useState<Fmt>("b64");

  const n = Math.min(4096, Math.max(1, bytes ?? 1));
  const gen = useCallback(() => {
    const k = Math.min(100, Math.max(1, count ?? 1));
    setKeys(Array.from({ length: k }, () => randomBytes(n)));
  }, [n, count]);
  useEffect(gen, [gen]);

  const values = keys.map((k) => enc(k, view));
  const preset = PRESETS.find((p) => p.bytes === n);
  return (
    <div className="space-y-4">
      <Chips label={t.format} showLabel={false} value={view} onChange={setView} options={(["b64", "b64url", "hex"] as Fmt[]).map((f) => ({ value: f, label: FMT_LABEL[f] }))} />
      <Readout value={values[0] ?? ""} c={c} regenerate={gen} regenerateLabel={t.regenerate}>
        <p className="text-xs text-text-secondary">
          <span dir="ltr">
            {n * 8} {t.bits} · {values[0]?.length ?? 0} {t.chars}
          </span>
          {preset && ` · ${t[preset.key]}`}
        </p>
      </Readout>
      <Controls>
        <Chips label={t.bytes} value={preset ? n : 0} onChange={setBytes} className="w-full" options={PRESETS.map((p) => ({ value: p.bytes, label: `${p.bytes} B`, title: t[p.key] }))} />
        <MoreOptions c={c} className="w-full">
          <div className="w-36">
            <NumberField label={t.bytes} value={bytes} onChange={setBytes} min={1} max={4096} />
          </div>
          <div className="w-32">
            <NumberField label={t.count} value={count} onChange={setCount} min={1} max={100} />
          </div>
        </MoreOptions>
      </Controls>
      {values.length > 1 && <ValueList values={values} c={c} label={t.results} filename={`random-${view}.txt`} />}
    </div>
  );
}
