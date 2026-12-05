"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { ExtractTool } from "./_text/ExtractTool";
import { round } from "./_text/text";

type Fmt = "dot" | "comma";

function parse(s: string, f: Fmt) {
  let x = s.replace(/[\s  ']/g, "");
  if (f === "dot") x = x.replace(/,/g, "");
  else x = x.replace(/\./g, "").replace(",", ".");
  return parseFloat(x.replace(/%$/, ""));
}

export default function ExtractNumbers({ t, c }: ToolProps) {
  const [f, setF] = useState<Fmt>("dot");
  const [ints, setInts] = useState(false);
  const [neg, setNeg] = useState(true);
  const [normalize, setNormalize] = useState(false);
  const [inWords, setInWords] = useState(false);
  const extract = useCallback(
    (s: string) => {
      const dec = f === "dot" ? "\\." : ",";
      const grp = f === "dot" ? "[,\\u00A0\\u202F]" : "[.\\u00A0\\u202F]";
      const re = new RegExp(`${neg ? "[-−]?" : ""}(?:\\d{1,3}(?:${grp}\\d{3})+|\\d+)(?:${dec}\\d+)?(?:[eE][-+]?\\d+)?%?`, "g");
      let out: string[] = [];
      for (const m of s.matchAll(re)) {
        const i = m.index ?? 0;
        if (!inWords && (/[\p{L}_]/u.test(s[i - 1] ?? "") || /[\p{L}_]/u.test(s[i + m[0].length] ?? "")) && !/%$/.test(m[0])) continue;
        let v = m[0].replace("−", "-");
        if (ints && /[.,]\d+$/.test(v.replace(/%$/, "")) && new RegExp(`${dec}\\d+%?$`).test(v)) continue;
        if (normalize) {
          const n = parse(v, f);
          if (Number.isNaN(n)) continue;
          v = String(n) + (v.endsWith("%") ? "%" : "");
        }
        out.push(v);
      }
      return out;
    },
    [f, ints, neg, normalize, inWords],
  );
  return (
    <ExtractTool
      t={t}
      c={c}
      extract={extract}
      outName="numbers.txt"
      compare={(a, b) => parse(a, f) - parse(b, f)}
      initial={"Revenue grew 12.5% to $1,234,567.89 in 2025, up from 980,000.\nTemperatures ranged from -4 to 31 degrees; ratio 3.2e5."}
      controls={
        <>
          <Select
            label={t.format}
            value={f}
            onChange={(v) => setF(v as Fmt)}
            containerClassName="w-64"
            options={[
              { value: "dot", label: t.formatDot },
              { value: "comma", label: t.formatComma },
            ]}
          />
        </>
      }
      more={
        <>
          <Check label={t.negatives} v={neg} set={setNeg} />
          <Check label={t.integersOnly} v={ints} set={setInts} />
          <Check label={t.normalize} v={normalize} set={setNormalize} />
          <Check label={t.inWords} v={inWords} set={setInWords} />
        </>
      }
      stats={(items) => {
        const nums = items.map((x) => parse(x, normalize ? "dot" : f)).filter((n) => Number.isFinite(n));
        if (!nums.length) return [];
        const sum = nums.reduce((a, b) => a + b, 0);
        return [
          [t.sum, round(sum, 6).toLocaleString()],
          [t.average, round(sum / nums.length, 4).toLocaleString()],
          [t.min, Math.min(...nums).toLocaleString()],
          [t.max, Math.max(...nums).toLocaleString()],
        ];
      }}
    />
  );
}
