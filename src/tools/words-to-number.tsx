"use client";
import { useState } from "react";
import { Field, Segmented, TextTransform, fmt, type ToolProps } from "./kit";
import { formatParsed, parseWords, type WordError } from "./_math-science/words";

type Sep = "none" | "comma" | "space" | "dot";
const SEP: Record<Sep, string> = { none: "", comma: ",", space: " ", dot: "." };

const EXAMPLE = `two thousand and five
one hundred twenty-three
minus seven point two five
three million four hundred thousand
1.5 billion
twenty-first
nineteen eighty-four
five lakh`;

export default function WordsToNumber({ t, c }: ToolProps) {
  const [sep, setSep] = useState<Sep>("comma");
  return (
    <TextTransform
      c={c}
      initial={EXAMPLE}
      inputLabel={t.words}
      outputLabel={t.numbers}
      outName="numbers.txt"
      placeholder={t.placeholder}
      transform={(s) =>
        s
          .split("\n")
          .map((line) => {
            if (!line.trim()) return "";
            try {
              const p = parseWords(line);
              // A dot as thousands separator would collide with the decimal point: use a comma for decimals then.
              const out = formatParsed(p, SEP[sep]);
              return sep === "dot" && p.frac ? out.replace(/\.(\d+)$/, ",$1") : out;
            } catch (e) {
              const w = (e as WordError).word;
              return w ? fmt(t.unknown, { w }) : t.empty;
            }
          })
          .join("\n")
      }
      controls={
        <Field label={t.separator}>
          <Segmented size="field"
            value={sep}
            onChange={setSep}
            label={t.separator}
            options={[
              { value: "comma", label: "1,000" },
              { value: "space", label: "1 000" },
              { value: "dot", label: "1.000" },
              { value: "none", label: "1000" },
            ]}
          />
        </Field>
      }
    />
  );
}
