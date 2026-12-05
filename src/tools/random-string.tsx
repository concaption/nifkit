"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Refresh } from "@/components/icons";
import { Check, Controls, ErrorText, Output, Stat, Stats, fmt, type ToolProps } from "./kit";
import { randomInts } from "./_developer-3/bytes";
import { MoreToggle } from "./_developer-3/ui";

const SETS = {
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lower: "abcdefghijklmnopqrstuvwxyz",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.<>/?~",
} as const;
type SetKey = keyof typeof SETS;
const AMBIGUOUS = "Il1O0o|`'\"";

const PRESETS: Record<string, { sets: SetKey[]; custom?: string }> = {
  alnum: { sets: ["upper", "lower", "digits"] },
  all: { sets: ["upper", "lower", "digits", "symbols"] },
  letters: { sets: ["upper", "lower"] },
  lowerDigits: { sets: ["lower", "digits"] },
  digits: { sets: ["digits"] },
  hex: { sets: [], custom: "0123456789abcdef" },
  hexUpper: { sets: [], custom: "0123456789ABCDEF" },
  base58: { sets: [], custom: "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz" },
  urlSafe: { sets: ["upper", "lower", "digits"], custom: "-_" },
};

export default function RandomString({ t, c }: ToolProps) {
  const [len, setLen] = useState<number | null>(24);
  const [count, setCount] = useState<number | null>(10);
  const [preset, setPreset] = useState("alnum");
  const [sets, setSets] = useState<Record<SetKey, boolean>>({ upper: true, lower: true, digits: true, symbols: false });
  const [custom, setCustom] = useState("");
  const [exclude, setExclude] = useState("");
  const [noAmbig, setNoAmbig] = useState(false);
  const [eachSet, setEachSet] = useState(false);
  const [noRepeat, setNoRepeat] = useState(false);
  const [prefix, setPrefix] = useState("");
  const [sep, setSep] = useState("newline");
  const [out, setOut] = useState("");

  const applyPreset = (p: string) => {
    setPreset(p);
    const d = PRESETS[p];
    if (!d) return;
    setSets({ upper: d.sets.includes("upper"), lower: d.sets.includes("lower"), digits: d.sets.includes("digits"), symbols: d.sets.includes("symbols") });
    setCustom(d.custom ?? "");
  };

  const groups = useMemo(() => {
    const drop = new Set([...exclude, ...(noAmbig ? AMBIGUOUS : "")]);
    const g = (Object.keys(SETS) as SetKey[]).filter((k) => sets[k]).map((k) => [...SETS[k]].filter((ch) => !drop.has(ch)));
    const cu = [...new Set([...custom])].filter((ch) => !drop.has(ch));
    if (cu.length) g.push(cu);
    return g.filter((x) => x.length);
  }, [sets, custom, exclude, noAmbig]);
  const alphabet = useMemo(() => [...new Set(groups.flat())], [groups]);

  const L = Math.max(1, Math.min(len ?? 1, 10000));
  const N = Math.max(1, Math.min(count ?? 1, 10000));
  const err = !alphabet.length ? t.noChars : noRepeat && L > alphabet.length ? fmt(t.tooLongUnique, { n: alphabet.length }) : eachSet && L < groups.length ? fmt(t.tooShortEach, { n: groups.length }) : null;

  const generate = useCallback(() => {
    if (err) return setOut("");
    const one = () => {
      let chars: string[];
      if (noRepeat) {
        const pool = [...alphabet];
        chars = [];
        for (let i = 0; i < L; i++) chars.push(pool.splice(randomInts(1, pool.length)[0], 1)[0]);
      } else chars = randomInts(L, alphabet.length).map((i) => alphabet[i]);
      if (eachSet) {
        // Place one guaranteed char from each group at distinct random positions.
        const pos = new Set<number>();
        groups.forEach((g) => {
          let p: number;
          do p = randomInts(1, L)[0];
          while (pos.has(p));
          pos.add(p);
          if (!g.includes(chars[p])) {
            const ch = g[randomInts(1, g.length)[0]];
            if (!(noRepeat && chars.includes(ch))) chars[p] = ch;
          }
        });
      }
      return prefix + chars.join("");
    };
    const list = Array.from({ length: N }, one);
    setOut(list.join(sep === "newline" ? "\n" : sep === "comma" ? ", " : sep === "space" ? " " : ""));
  }, [err, alphabet, groups, L, N, noRepeat, eachSet, prefix, sep]);

  useEffect(() => {
    generate();
  }, [generate]);

  const entropy = alphabet.length ? L * Math.log2(alphabet.length) : 0;
  const strength = entropy < 40 ? t.weak : entropy < 64 ? t.fair : entropy < 100 ? t.strong : t.veryStrong;

  const [more, setMore] = useState(false);
  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.preset}
          value={preset}
          onChange={applyPreset}
          containerClassName="w-full sm:w-56"
          options={[...Object.keys(PRESETS).map((k) => ({ value: k, label: t[`pr_${k}`] })), { value: "custom", label: t.pr_custom }]}
        />
        <NumberField label={t.length} value={len} onChange={setLen} min={1} max={10000} className="w-32" />
        <NumberField label={t.count} value={count} onChange={setCount} min={1} max={10000} className="w-32" />
        <Select
          label={t.separator}
          value={sep}
          onChange={setSep}
          containerClassName="w-full sm:w-40"
          options={[
            { value: "newline", label: t.sepNewline },
            { value: "comma", label: t.sepComma },
            { value: "space", label: t.sepSpace },
          ]}
        />
      </Controls>
      <Controls>
        {(Object.keys(SETS) as SetKey[]).map((k) => (
          <Check
            key={k}
            label={`${t[k]} (${SETS[k].slice(0, k === "symbols" ? 6 : 3)}...)`}
            v={sets[k]}
            set={(v) => {
              setSets((s) => ({ ...s, [k]: v }));
              setPreset("custom");
            }}
          />
        ))}
        <MoreToggle className="ms-auto" open={more} set={setMore} more={t.moreOptions} fewer={t.fewerOptions} />
      </Controls>
      {more && (
      <Controls>
        <div className="min-w-48 flex-1">
          <Input
            label={t.custom}
            value={custom}
            onChange={(e) => {
              setCustom(e.target.value);
              setPreset("custom");
            }}
            dir="ltr"
            className="font-mono"
            spellCheck={false}
          />
        </div>
        <div className="min-w-48 flex-1">
          <Input label={t.exclude} value={exclude} onChange={(e) => setExclude(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} />
        </div>
        <div className="min-w-40 flex-1">
          <Input label={t.prefix} value={prefix} onChange={(e) => setPrefix(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} />
        </div>
        <div className="w-full" />
        <Check label={t.noAmbig} v={noAmbig} set={setNoAmbig} />
        <Check label={t.eachSet} v={eachSet} set={setEachSet} />
        <Check label={t.noRepeat} v={noRepeat} set={setNoRepeat} />
      </Controls>
      )}
      <ErrorText msg={err} />
      <Stats>
        <Stat label={t.poolSize} value={alphabet.length} />
        <Stat label={t.entropy} value={`${Math.round(entropy)} ${t.bits}`} hint={strength} />
        <Stat label={t.total} value={(N * L).toLocaleString()} hint={t.chars} />
      </Stats>
      <div className="flex justify-end">
        <Button className="gap-1.5" onClick={generate} disabled={!!err}>
          <Refresh size={16} aria-hidden="true" />
          {t.regenerate}
        </Button>
      </div>
      <Output value={out} c={c} rows={Math.min(14, Math.max(4, N + 1))} filename="random-strings.txt" />
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
