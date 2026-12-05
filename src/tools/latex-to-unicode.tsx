"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, Panel, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { latexToUnicode, type ToUnicodeOpts } from "./_latex/unicode";
import { MathSpan, useKatex } from "./_latex/ui";

const SAMPLE = String.raw`E = mc^2
\alpha^2 + \beta^2 = \gamma^2
\sum_{i=1}^{n} x_i \leq \sqrt{n}
\forall \epsilon > 0, \exists \delta > 0
f: \mathbb{R}^n \to \mathbb{R}, \quad \frac{1}{2} \approx 0.5`;

export default function LatexToUnicode({ t, c }: ToolProps) {
  const k = useKatex();
  const [src, setSrc] = useState(SAMPLE);
  const [fractions, setFractions] = useState<ToUnicodeOpts["fractions"]>("unicode");
  const [italic, setItalic] = useState(false);
  const [minus, setMinus] = useState(true);
  const lines = src.split("\n");
  const out = useMemo(() => lines.map((l) => latexToUnicode(l, { fractions, italic, minus })).join("\n"), [src, fractions, italic, minus]); // eslint-disable-line react-hooks/exhaustive-deps
  const leftover = /\\[a-zA-Z]+/.exec(out);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.fractions}
          showLabel
          value={fractions}
          onChange={setFractions}
          options={[
            { value: "unicode", label: t.fracUnicode },
            { value: "slash", label: t.fracSlash },
          ]}
        />
        <Check label={t.italic} v={italic} set={setItalic} />
        <Check label={t.minus} v={minus} set={setMinus} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="l2u-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="l2u-in" className="code-field min-h-64" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder="\alpha^2 + \beta^2" />
          <p className="mt-1 text-xs text-text-tertiary">{t.inputHint}</p>
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.output}>
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea readOnly className="code-field min-h-64 bg-surface-section text-base" dir="ltr" spellCheck={false} value={out} aria-label={t.output} />
          {leftover && <p className="mt-1 text-xs text-semantic-warning">{fmt(t.leftover, { cmd: leftover[0] })}</p>}
        </div>
      </div>
      {src.trim() && (
        <Panel className="space-y-2 overflow-x-auto">
          <p className="text-sm font-medium text-text-primary">{t.compare}</p>
          <ul className="space-y-2 text-sm">
            {lines.map((l, i) =>
              l.trim() ? (
                <li key={i} className="grid grid-cols-1 gap-1 sm:grid-cols-2" dir="ltr">
                  <span className="rounded-md bg-white px-2 py-1 text-black">
                    <MathSpan k={k} tex={l} />
                  </span>
                  <span className="px-2 py-1 text-text-primary">{out.split("\n")[i]}</span>
                </li>
              ) : null,
            )}
          </ul>
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
