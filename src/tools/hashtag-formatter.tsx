"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, TextTransform, type ToolProps } from "./kit";

type Split = "phrase" | "word";
type Case = "camel" | "pascal" | "lower" | "upper" | "keep";
type Sep = "space" | "newline" | "comma";

function caseWord(w: string, i: number, mode: Case) {
  const lower = w.toLocaleLowerCase();
  const cap = lower.charAt(0).toLocaleUpperCase() + lower.slice(1);
  switch (mode) {
    case "pascal":
      return cap;
    case "camel":
      return i === 0 ? lower : cap;
    case "lower":
      return lower;
    case "upper":
      return w.toLocaleUpperCase();
    default:
      return w;
  }
}

export default function HashtagFormatter({ t, c }: ToolProps) {
  const [split, setSplit] = useState<Split>("phrase");
  const [mode, setMode] = useState<Case>("pascal");
  const [sep, setSep] = useState<Sep>("space");
  const [accents, setAccents] = useState(false);
  const [dedupe, setDedupe] = useState(true);
  const [sort, setSort] = useState(false);
  const [max, setMax] = useState<number | null>(0);

  const transform = (s: string) => {
    const pieces = split === "phrase" ? s.split(/[\n,;]+/) : s.split(/[\s,;]+/);
    let tags = pieces
      .map((p) => {
        let x = p.replace(/^[\s#]+/, "").trim();
        if (accents) x = x.normalize("NFD").replace(/\p{M}/gu, "");
        // camel-case split of existing compounds is kept: only break on non-word characters
        const words = x.split(/[^\p{L}\p{M}\p{N}_]+/u).filter(Boolean);
        return words.map((w, i) => caseWord(w, i, mode)).join("");
      })
      .filter((x) => x && /[\p{L}_]/u.test(x));
    if (dedupe) {
      const seen = new Set<string>();
      tags = tags.filter((x) => {
        const k = x.toLocaleLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    if (sort) tags = [...tags].sort((a, b) => a.localeCompare(b));
    if (max && max > 0) tags = tags.slice(0, max);
    const joiner = sep === "newline" ? "\n" : sep === "comma" ? ", " : " ";
    return tags.map((x) => "#" + x).join(joiner);
  };

  return (
    <TextTransform
      c={c}
      transform={transform}
      outName="hashtags.txt"
      initial={t.sample}
      inputLabel={t.inputLabel}
      outputLabel={t.outputLabel}
      controls={
        <>
          <Select
            label={t.split}
            value={split}
            onChange={(v) => setSplit(v as Split)}
            options={[
              { value: "phrase", label: t.splitPhrase },
              { value: "word", label: t.splitWord },
            ]}
            containerClassName="w-full sm:w-60"
          />
          <Select
            label={t.case}
            value={mode}
            onChange={(v) => setMode(v as Case)}
            options={[
              { value: "pascal", label: t.casePascal },
              { value: "camel", label: t.caseCamel },
              { value: "lower", label: t.caseLower },
              { value: "upper", label: t.caseUpper },
              { value: "keep", label: t.caseKeep },
            ]}
            containerClassName="w-full sm:w-48"
          />
          <Select
            label={t.separator}
            value={sep}
            onChange={(v) => setSep(v as Sep)}
            options={[
              { value: "space", label: t.sepSpace },
              { value: "newline", label: t.sepNewline },
              { value: "comma", label: t.sepComma },
            ]}
            containerClassName="w-full sm:w-40"
          />
          <NumberField label={t.max} value={max} onChange={setMax} min={0} max={100} hint={t.maxHint} className="w-32" />
          <div className="flex flex-wrap gap-x-4">
            <Check label={t.dedupe} v={dedupe} set={setDedupe} />
            <Check label={t.sort} v={sort} set={setSort} />
            <Check label={t.accents} v={accents} set={setAccents} />
          </div>
        </>
      }
    />
  );
}
