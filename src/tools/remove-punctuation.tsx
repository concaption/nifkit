"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, fmt, type ToolProps } from "./kit";
import { removePunctuation } from "./_text-3/logic";
import { TwoPane } from "./_text-3/ui";

const SAMPLE = `"Wait... what?!" she said - it's 5:30 (already).
Don't forget: e-mail #42, price $9.99 & 50% off; well-known «quotes» and ¿preguntas?`;

export default function RemovePunctuation({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [keepApostrophes, setKA] = useState(true);
  const [keepHyphens, setKH] = useState(true);
  const [symbols, setSymbols] = useState(false);
  const [collapse, setCollapse] = useState(true);
  const [keep, setKeep] = useState("");
  const text = useDeferredValue(s);
  const r = useMemo(() => removePunctuation(text, { keepApostrophes, keepHyphens, symbols, collapse, keep }), [text, keepApostrophes, keepHyphens, symbols, collapse, keep]);
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.keepApostrophes} v={keepApostrophes} set={setKA} />
        <Check label={t.keepHyphens} v={keepHyphens} set={setKH} />
        <Check label={t.symbols} v={symbols} set={setSymbols} />
        <Check label={t.collapse} v={collapse} set={setCollapse} />
        <div className="w-44">
          <label className="label" htmlFor="rp-keep">
            {t.keep}
          </label>
          <input id="rp-keep" className="field font-mono" dir="ltr" value={keep} onChange={(e) => setKeep(e.target.value)} placeholder=".,?" spellCheck={false} />
        </div>
      </Controls>
      <TwoPane
        value={s}
        set={setS}
        output={r.out}
        c={c}
        openLabel={t.openFile}
        example={SAMPLE}
        exampleLabel={t.example}
        outName="no-punctuation.txt"
        below={<p className="mt-2 text-sm text-text-secondary" aria-live="polite">{fmt(t.removed, { n: r.removed.toLocaleString() })}</p>}
      />
    </div>
  );
}
