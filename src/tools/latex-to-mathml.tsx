"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Panel, PaneHeader, fmt, type ToolProps } from "./kit";
import { texToMathml } from "./_latex/katex";
import { prettyXml } from "./_latex/mathml";
import { useKatex } from "./_latex/ui";

const SAMPLE = String.raw`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`;

export default function LatexToMathml({ t, c }: ToolProps) {
  const k = useKatex();
  const [src, setSrc] = useState(SAMPLE);
  const [display, setDisplay] = useState(true);
  const [annotation, setAnnotation] = useState(true);
  const [pretty, setPretty] = useState(true);
  const [xmlns, setXmlns] = useState(true);
  const r = useMemo(() => {
    if (!k || !src.trim()) return { out: "", err: null as string | null };
    try {
      let m = texToMathml(k, src, display);
      if (!annotation) m = m.replace(/<semantics>([\s\S]*)<annotation encoding="application\/x-tex">[\s\S]*?<\/annotation><\/semantics>/, "$1");
      if (!annotation) m = m.replace(/^(<math[^>]*>)<mrow>([\s\S]*)<\/mrow>(<\/math>)$/, "$1$2$3");
      if (!xmlns) m = m.replace(/ xmlns="[^"]*"/, "");
      return { out: pretty ? prettyXml(m) : m, err: null };
    } catch (e) {
      const msg = e instanceof Error ? e.message.replace(/^KaTeX parse error: /, "") : String(e);
      return { out: "", err: fmt(t.error, { msg }) };
    }
  }, [k, src, display, annotation, pretty, xmlns, t.error]);

  return (
    <div className="space-y-4">
      <div>
        <PaneHeader label={t.input} htmlFor="l2mml-in">
          <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="l2mml-in" className="code-field min-h-28" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder="\frac{a}{b}" />
        <ErrorText msg={r.err} />
      </div>
      <Controls>
        <Check label={t.display} v={display} set={setDisplay} />
        <Check label={t.annotation} v={annotation} set={setAnnotation} />
        <Check label={t.xmlns} v={xmlns} set={setXmlns} />
        <Check label={t.pretty} v={pretty} set={setPretty} />
      </Controls>
      {r.out && (
        <Panel className="overflow-x-auto">
          <p className="mb-2 text-sm font-medium text-text-primary">{t.preview}</p>
          <div className="rounded-md bg-white p-3 text-lg text-black" dir="ltr" dangerouslySetInnerHTML={{ __html: r.out }} />
        </Panel>
      )}
      <div>
        <PaneHeader label={t.output}>
          <DownloadButton data={r.out} filename="equation.mml" c={c} type="application/mathml+xml" />
          <CopyButton text={r.out} c={c} />
        </PaneHeader>
        <textarea readOnly className="code-field min-h-72 bg-surface-section" dir="ltr" spellCheck={false} value={k ? r.out : c.processing} aria-label={t.output} />
        <p className="mt-1 text-xs text-text-tertiary">{t.note}</p>
      </div>
    </div>
  );
}
