"use client";
import { useCallback, useEffect, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, MoreOptions, type ToolProps } from "./kit";
import { EFF_WORDS } from "./_security/eff-words";
import { randInt } from "./_security/random";
import { Chips, Readout, Strength, ValueList } from "./_security/ui";

const SEPS: Record<string, string> = { hyphen: "-", space: " ", dot: ".", underscore: "_", comma: ",", none: "", digit: "#" };
const SYMBOLS = "!@#$%&*?+=";
type Case = "lower" | "title" | "upper" | "random";

export default function PassphraseGenerator({ t, c }: ToolProps) {
  const [words, setWords] = useState(6);
  const [sep, setSep] = useState("hyphen");
  const [kase, setKase] = useState<Case>("lower");
  const [addNum, setAddNum] = useState(false);
  const [addSym, setAddSym] = useState(false);
  const [count, setCount] = useState<number | null>(1);
  const [list, setList] = useState<string[]>([]);

  const gen = useCallback(() => {
    const n = Math.min(50, Math.max(1, count ?? 1));
    const out: string[] = [];
    for (let k = 0; k < n; k++) {
      const ws = Array.from({ length: words }, () => {
        const w = EFF_WORDS[randInt(EFF_WORDS.length)];
        const k2 = kase === "random" ? (["lower", "title", "upper"] as const)[randInt(3)] : kase;
        return k2 === "upper" ? w.toUpperCase() : k2 === "title" ? w[0].toUpperCase() + w.slice(1) : w;
      });
      // Extras go on a random word so they are not always at the end.
      if (addNum) {
        const i = randInt(ws.length);
        ws[i] += String(randInt(10));
      }
      if (addSym) {
        const i = randInt(ws.length);
        ws[i] += SYMBOLS[randInt(SYMBOLS.length)];
      }
      let s: string;
      if (sep === "digit") s = ws.reduce((acc, w, i) => (i ? acc + String(randInt(10)) + w : w), "");
      else s = ws.join(SEPS[sep]);
      out.push(s);
    }
    setList(out);
  }, [words, sep, kase, addNum, addSym, count]);
  useEffect(gen, [gen]);

  // Entropy: words from 7,776; random case adds log2(3) per word; extras add position + value; digit separators add log2(10) each.
  const bits = words * Math.log2(EFF_WORDS.length) + (kase === "random" ? words * Math.log2(3) : 0) + (addNum ? Math.log2(10 * words) : 0) + (addSym ? Math.log2(SYMBOLS.length * words) : 0) + (sep === "digit" ? (words - 1) * Math.log2(10) : 0);
  const sl = { weak: t.weak, fair: t.fair, strong: t.strong, veryStrong: t.veryStrong, bits: t.bits };
  const first = list[0] ?? "";

  return (
    <div className="space-y-4">
      <Readout value={first} c={c} regenerate={gen} regenerateLabel={t.regenerate}>
        <Strength bits={bits} l={sl} />
      </Readout>
      <Controls>
        <div className="min-w-56 flex-1">
          <Slider label={t.words} value={words} onChange={setWords} min={3} max={12} showValue thumbLabel={t.words} />
        </div>
        <Chips
          label={t.separator}
          value={sep}
          onChange={setSep}
          className="w-full"
          options={[
            { value: "hyphen", label: "-", title: t.sepHyphen },
            { value: "space", label: t.sepSpace },
            { value: "dot", label: ".", title: t.sepDot },
            { value: "underscore", label: "_", title: t.sepUnderscore },
            { value: "comma", label: ",", title: t.sepComma },
            { value: "digit", label: t.sepDigit },
            { value: "none", label: t.sepNone },
          ]}
        />
        <Chips
          label={t.case}
          value={kase}
          onChange={setKase}
          className="w-full"
          options={[
            { value: "lower", label: t.caseLower },
            { value: "title", label: t.caseTitle },
            { value: "upper", label: t.caseUpper },
            { value: "random", label: t.caseRandom },
          ]}
        />
        <MoreOptions c={c} className="w-full">
          <Check label={t.addNumber} v={addNum} set={setAddNum} />
          <Check label={t.addSymbol} v={addSym} set={setAddSym} />
          <div className="w-32">
            <NumberField label={t.count} value={count} onChange={setCount} min={1} max={50} />
          </div>
        </MoreOptions>
      </Controls>
      {list.length > 1 && <ValueList values={list} c={c} label={t.passphrases} filename="passphrases.txt" />}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
