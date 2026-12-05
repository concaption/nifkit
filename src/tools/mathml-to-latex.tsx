"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, ErrorText, Panel, PaneHeader, type ToolProps } from "./kit";
import { mathmlNodeToLatex, parseMathml } from "./_latex/mathml";
import { MathSpan, useKatex } from "./_latex/ui";

const SAMPLE = `<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">
  <mrow>
    <mi>x</mi>
    <mo>=</mo>
    <mfrac>
      <mrow>
        <mo>−</mo>
        <mi>b</mi>
        <mo>±</mo>
        <msqrt>
          <msup><mi>b</mi><mn>2</mn></msup>
          <mo>−</mo>
          <mn>4</mn><mi>a</mi><mi>c</mi>
        </msqrt>
      </mrow>
      <mrow><mn>2</mn><mi>a</mi></mrow>
    </mfrac>
  </mrow>
</math>`;

export default function MathmlToLatex({ t, c }: ToolProps) {
  const k = useKatex();
  const [src, setSrc] = useState(SAMPLE);
  const [useAnnotation, setUseAnnotation] = useState(true);
  const [dollars, setDollars] = useState(false);
  const r = useMemo(() => {
    if (!src.trim()) return { out: [] as string[], err: null as string | null };
    try {
      const nodes = parseMathml(src);
      const out = nodes.map((n) => {
        if (!useAnnotation) {
          // Drop TeX annotations so the conversion reads the MathML itself.
          const el = n as unknown as Element;
          el.querySelectorAll?.("annotation").forEach((a) => a.remove());
        }
        return mathmlNodeToLatex(n).replace(/[ \t]+/g, " ").trim();
      });
      return { out, err: null };
    } catch (e) {
      return { out: [], err: e instanceof Error && e.message === "no-math" ? t.noMath : String(e) };
    }
  }, [src, useAnnotation, t.noMath]);
  const text = r.out.map((l) => (dollars ? `$${l}$` : l)).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.useAnnotation} v={useAnnotation} set={setUseAnnotation} />
        <Check label={t.dollars} v={dollars} set={setDollars} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="mml2l-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="mml2l-in" className="code-field min-h-96" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder="<math>...</math>" />
          <p className="mt-1 text-xs text-text-tertiary">{t.inputHint}</p>
          <ErrorText msg={r.err} />
        </div>
        <div className="min-w-0 space-y-3">
          <div>
            <PaneHeader label={t.output}>
              <CopyButton text={text} c={c} />
            </PaneHeader>
            <textarea readOnly className="code-field min-h-40 bg-surface-section" dir="ltr" spellCheck={false} value={text} aria-label={t.output} />
          </div>
          {r.out.length > 0 && (
            <Panel className="overflow-x-auto">
              <p className="mb-2 text-sm font-medium text-text-primary">{t.preview}</p>
              <div className="space-y-2 rounded-md bg-white p-3 text-black" dir="ltr">
                {r.out.map((l, i) => (
                  <div key={i}>
                    <MathSpan k={k} tex={l} display />
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
