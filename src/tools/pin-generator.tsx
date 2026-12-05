"use client";
import { useCallback, useEffect, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, MoreOptions, fmt, type ToolProps } from "./kit";
import { randInt } from "./_security/random";
import { Chips, Readout, ValueList } from "./_security/ui";

// Frequently chosen PINs (published PIN-frequency studies); avoided when "Avoid common PINs" is on.
const COMMON = new Set(["1234", "1111", "0000", "1212", "7777", "1004", "2000", "4444", "2222", "6969", "9999", "3333", "5555", "6666", "1122", "1313", "8888", "4321", "2001", "1010", "2580", "0852", "1990", "1987", "2468", "1357", "123456", "654321", "111111", "000000", "121212", "112233", "123123", "696969", "159753", "147258", "789456", "999999", "123321", "666666", "555555", "777777", "888888", "222222", "333333", "444444"]);

function weak(p: string) {
  if (COMMON.has(p)) return true;
  if (/^(\d)\1+$/.test(p)) return true; // all the same digit
  const d = Array.from(p, Number);
  const up = d.every((x, i) => !i || x === (d[i - 1] + 1) % 10);
  const down = d.every((x, i) => !i || x === (d[i - 1] + 9) % 10);
  if (up || down) return true; // straight runs like 3456 or 8765
  if (p.length % 2 === 0 && p.slice(0, p.length / 2) === p.slice(p.length / 2)) return true; // repeated halves 1212
  if (p.length >= 4 && /^(19|20)\d{2}$/.test(p)) return true; // looks like a year
  return false;
}

export default function PinGenerator({ t, c }: ToolProps) {
  const [len, setLen] = useState(6);
  const [count, setCount] = useState<number | null>(1);
  const [avoidWeak, setAvoidWeak] = useState(true);
  const [unique, setUnique] = useState(false);
  const [noRepeat, setNoRepeat] = useState(false);
  const [pins, setPins] = useState<string[]>([]);

  const gen = useCallback(() => {
    const n = Math.min(1000, Math.max(1, count ?? 1));
    const out: string[] = [];
    const seen = new Set<string>();
    let guard = 0;
    while (out.length < n && guard++ < n * 200) {
      let p = "";
      if (unique && len <= 10) {
        const pool = "0123456789".split("");
        for (let i = 0; i < len; i++) p += pool.splice(randInt(pool.length), 1)[0];
      } else {
        for (let i = 0; i < len; i++) {
          let d: string;
          do d = String(randInt(10));
          while (noRepeat && p.endsWith(d));
          p += d;
        }
      }
      if (avoidWeak && weak(p)) continue;
      if (n > 1 && seen.has(p)) continue;
      seen.add(p);
      out.push(p);
    }
    setPins(out);
  }, [len, count, avoidWeak, unique, noRepeat]);
  useEffect(gen, [gen]);

  const first = pins[0] ?? "";
  return (
    <div className="space-y-4">
      <Readout value={first} c={c} regenerate={gen} regenerateLabel={t.regenerate} size="xl">
        <p className="text-xs text-text-secondary">{fmt(t.combos, { n: (10 ** len).toLocaleString() })}</p>
      </Readout>
      <Controls>
        <Chips label={t.length} value={len} onChange={setLen} className="w-full" options={[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => ({ value: n, label: String(n) }))} />
        <Check label={t.avoidWeak} v={avoidWeak} set={setAvoidWeak} />
        <MoreOptions c={c} className="w-full">
          <Check label={t.unique} v={unique} set={setUnique} disabled={len > 10} />
          <Check label={t.noRepeat} v={noRepeat} set={setNoRepeat} disabled={unique} />
          <div className="w-32">
            <NumberField label={t.count} value={count} onChange={setCount} min={1} max={1000} />
          </div>
        </MoreOptions>
      </Controls>
      {pins.length > 1 && <ValueList values={pins} c={c} label={t.pins} filename="pins.txt" />}
    </div>
  );
}
