"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, Segmented, fmt, type ToolProps } from "./kit";
import { truncate } from "./_text-3/logic";
import { TwoPane } from "./_text-3/ui";

const SAMPLE = `Nifkit is a set of free browser tools that run on your device, so nothing you paste is uploaded.
Short line.
A product description that is far too long for a card on a phone screen and needs a clean cut at a word boundary.
Meta descriptions over about 155 characters get cut off in search results, so it helps to see exactly where your text would stop before you publish the page.`;

export default function TextTruncate({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [unit, setUnit] = useState<"chars" | "words">("chars");
  const [max, setMax] = useState<number | null>(60);
  const [ellipsis, setEllipsis] = useState("...");
  const [wordBoundary, setWB] = useState(true);
  const [position, setPosition] = useState<"end" | "middle" | "start">("end");
  const [countEllipsis, setCE] = useState(true);
  const [perLine, setPerLine] = useState(true);
  const text = useDeferredValue(s);
  const r = useMemo(() => {
    const o = { unit, max: max ?? 0, ellipsis, wordBoundary, position, countEllipsis };
    if (!perLine) {
      const x = truncate(text, o);
      return { out: x.out, cut: x.cut ? 1 : 0, total: text ? 1 : 0 };
    }
    let cut = 0;
    const lines = text.split(/\r?\n/);
    const out = lines.map((l) => {
      const x = truncate(l, o);
      if (x.cut) cut++;
      return x.out;
    });
    return { out: out.join("\n"), cut, total: lines.filter((l) => l).length };
  }, [text, unit, max, ellipsis, wordBoundary, position, countEllipsis, perLine]);
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.unit} showLabel value={unit} onChange={setUnit} options={[{ value: "chars", label: t.chars }, { value: "words", label: t.words }]} />
        <NumberField label={t.max} value={max} onChange={setMax} min={0} max={100000} step={1} className="w-32" />
        <div className="w-28">
          <label className="label" htmlFor="tt-ell">
            {t.ellipsis}
          </label>
          <input id="tt-ell" className="field font-mono" dir="ltr" value={ellipsis} onChange={(e) => setEllipsis(e.target.value)} spellCheck={false} />
        </div>
        <Segmented
          label={t.position}
          showLabel
          value={position}
          onChange={setPosition}
          options={[
            { value: "end", label: t.end },
            { value: "middle", label: t.middle },
            { value: "start", label: t.start },
          ]}
        />
        <Check label={t.perLine} v={perLine} set={setPerLine} />
        {unit === "chars" && <Check label={t.wordBoundary} v={wordBoundary} set={setWB} />}
        {unit === "chars" && <Check label={t.countEllipsis} v={countEllipsis} set={setCE} />}
      </Controls>
      <TwoPane
        value={s}
        set={setS}
        output={r.out}
        c={c}
        openLabel={t.openFile}
        example={SAMPLE}
        exampleLabel={t.example}
        outName="truncated.txt"
        below={<p className="mt-2 text-sm text-text-secondary" aria-live="polite">{fmt(t.summary, { cut: r.cut.toLocaleString(), total: r.total.toLocaleString() })}</p>}
      />
    </div>
  );
}
