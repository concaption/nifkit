"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, MoreOptions, PresetCards, Presets, usePresets, type ToolProps } from "./kit";
import { entropyBits, randInt, shuffle } from "./_security/random";
import { Highlighted, Pill, Readout, Strength, ValueList } from "./_security/ui";

const SETS = { upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", lower: "abcdefghijklmnopqrstuvwxyz", digits: "0123456789", symbols: "!@#$%^&*()-_=+[]{};:,.<>?/" };
type SetKey = keyof typeof SETS;
const KEYS = Object.keys(SETS) as SetKey[];
const SIMILAR = /[O0Il1|]/g;
const AMBIGUOUS = /[{}[\]()/\\'"`~,;:.<>]/g;

export default function PasswordGenerator({ t, c }: ToolProps) {
  const [len, setLen] = useState(20);
  const [on, setOn] = useState<Record<SetKey, boolean>>({ upper: true, lower: true, digits: true, symbols: true });
  const [noSimilar, setNoSimilar] = useState(false);
  const [noAmbiguous, setNoAmbiguous] = useState(false);
  const [exclude, setExclude] = useState("");
  const [count, setCount] = useState<number | null>(1);
  const [pws, setPws] = useState<string[]>([]);

  const pools = useMemo(() => {
    const ex = new Set(Array.from(exclude));
    return KEYS.filter((k) => on[k])
      .map((k) => {
        let s = SETS[k];
        if (noSimilar) s = s.replace(SIMILAR, "");
        if (noAmbiguous) s = s.replace(AMBIGUOUS, "");
        return Array.from(s)
          .filter((ch) => !ex.has(ch))
          .join("");
      })
      .filter(Boolean);
  }, [on, noSimilar, noAmbiguous, exclude]);
  const alphabet = pools.join("");

  const gen = useCallback(() => {
    if (!pools.length) return setPws([]);
    const n = Math.min(100, Math.max(1, count ?? 1));
    const out: string[] = [];
    for (let k = 0; k < n; k++) {
      // One character from each chosen set guarantees every set appears, then fill and shuffle.
      const chars = len >= pools.length ? pools.map((p) => p[randInt(p.length)]) : [];
      while (chars.length < len) chars.push(alphabet[randInt(alphabet.length)]);
      out.push(shuffle(chars).join(""));
    }
    setPws(out);
  }, [pools, alphabet, len, count]);
  useEffect(gen, [gen]);

  const set = (k: SetKey) => (v: boolean) => setOn((o) => ({ ...o, [k]: v }));
  const all = { upper: true, lower: true, digits: true, symbols: true };
  const presets = usePresets(
    [
      { id: "strong", label: t.pStrong ?? "Strong", hint: t.pStrongHint, values: { len: 20, ...all, noSimilar: false, noAmbiguous: false } },
      { id: "easy-to-type", label: t.pEasy ?? "Easy to type", hint: t.pEasyHint, values: { len: 16, upper: true, lower: true, digits: true, symbols: false, noSimilar: true, noAmbiguous: false } },
      { id: "wifi", label: t.pWifi ?? "Wi-Fi key", hint: t.pWifiHint, values: { len: 20, upper: true, lower: true, digits: true, symbols: false, noSimilar: true, noAmbiguous: false } },
      { id: "pin", label: t.pPin ?? "PIN", hint: t.pPinHint, values: { len: 6, upper: false, lower: false, digits: true, symbols: false, noSimilar: false, noAmbiguous: false } },
      { id: "maximum", label: t.pMax ?? "Maximum", hint: t.pMaxHint, values: { len: 64, ...all, noSimilar: false, noAmbiguous: false } },
    ],
    { len: [len, setLen], upper: [on.upper, set("upper")], lower: [on.lower, set("lower")], digits: [on.digits, set("digits")], symbols: [on.symbols, set("symbols")], noSimilar: [noSimilar, setNoSimilar], noAmbiguous: [noAmbiguous, setNoAmbiguous] },
  );

  const bits = entropyBits(len, alphabet.length);
  const sl = { weak: t.weak, fair: t.fair, strong: t.strong, veryStrong: t.veryStrong, bits: t.bits };
  const first = pws[0] ?? "";

  return (
    <div className="space-y-4">
      <Readout value={first} display={<Highlighted value={first} />} c={c} regenerate={gen} regenerateLabel={t.regenerate} empty={t.pickSet}>
        <Strength bits={bits} l={sl} />
      </Readout>
      <Controls>
        <Presets ctl={presets} c={c} className="w-full" />
        <div className="min-w-56 flex-1">
          <Slider label={t.length} value={len} onChange={setLen} min={4} max={128} showValue thumbLabel={t.length} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[12, 16, 20, 32, 64].map((n) => (
              <Pill key={n} on={len === n} onClick={() => setLen(n)}>
                <span dir="ltr">{n}</span>
              </Pill>
            ))}
          </div>
        </div>
        <div className="w-full">
          <div className="flex flex-wrap gap-1.5">
            {KEYS.map((k) => (
              <Pill key={k} mono on={on[k]} onClick={() => setOn({ ...on, [k]: !on[k] })}>
                <span dir="ltr">{t[k]}</span>
              </Pill>
            ))}
          </div>
        </div>
        <Check label={t.noSimilar} v={noSimilar} set={setNoSimilar} />
        <MoreOptions c={c} className="w-full">
          <Check label={t.noAmbiguous} v={noAmbiguous} set={setNoAmbiguous} />
          <div className="w-full sm:w-64">
            <Input label={t.exclude} value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder={t.excludePlaceholder} dir="ltr" spellCheck={false} autoComplete="off" />
          </div>
          <div className="w-32">
            <NumberField label={t.count} value={count} onChange={setCount} min={1} max={100} />
          </div>
        </MoreOptions>
      </Controls>
      {pws.length > 1 && <ValueList values={pws} c={c} label={t.passwords} filename="passwords.txt" />}
      <PresetCards ctl={presets} c={c} className="pt-4" />
    </div>
  );
}
