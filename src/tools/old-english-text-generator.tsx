"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, fmt, type ToolProps } from "./kit";
import { toOlde } from "./_text-3/olde";
import { TwoPane } from "./_text-3/ui";

const SAMPLE = "Hello friend! You are very kind. Thank you for the food, it is amazing.\nDo you want to come to the Old Town shop before dinner? I think it will be a great party.";

export default function OldEnglishTextGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [olde, setOlde] = useState(true);
  const [thouCase, setThou] = useState(true);
  const [blackletter, setBlackletter] = useState(false);
  const text = useDeferredValue(s);
  const r = useMemo(() => toOlde(text, { olde, thouCase }), [text, olde, thouCase]);
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.thou} v={thouCase} set={setThou} />
        <Check label={t.olde} v={olde} set={setOlde} />
        <Check label={t.blackletter} v={blackletter} set={setBlackletter} />
      </Controls>
      <TwoPane
        value={s}
        set={setS}
        output={r.out}
        c={c}
        openLabel={t.openFile}
        example={SAMPLE}
        exampleLabel={t.example}
        outName="olde-english.txt"
        below={<p className="mt-2 text-sm text-text-secondary" aria-live="polite">{fmt(t.changes, { n: r.changes.toLocaleString() })}</p>}
      />
      {blackletter && r.out && (
        <div className="panel">
          <p dir="auto" className="whitespace-pre-wrap break-words text-2xl leading-relaxed text-text-primary" style={{ fontFamily: '"Old English Text MT", "UnifrakturMaguntia", "Cloister Black", "Goudy Text", fantasy, serif' }}>
            {r.out}
          </p>
          <p className="mt-2 text-xs text-text-tertiary">{t.blackletterHint}</p>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
