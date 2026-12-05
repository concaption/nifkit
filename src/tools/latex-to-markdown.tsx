"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, DownloadButton, FileDrop, PaneHeader, Segmented, type ToolProps } from "./kit";
import { latexToMarkdown, type ToMdOpts } from "./_latex/markdown";
import { TEMPLATES } from "./_latex/templates";

export default function LatexToMarkdown({ t, c }: ToolProps) {
  const [src, setSrc] = useState(TEMPLATES.article.files[0].data as string);
  const [citations, setCitations] = useState<ToMdOpts["citations"]>("pandoc");
  const [wrapPreamble, setWrapPreamble] = useState(true);
  const [mathDollars, setMathDollars] = useState(true);
  const out = useMemo(() => (src.trim() ? latexToMarkdown(src, { citations, wrapPreamble, mathDollars }) : ""), [src, citations, wrapPreamble, mathDollars]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.citations}
          showLabel
          value={citations}
          onChange={setCitations}
          options={[
            { value: "pandoc", label: t.citePandoc },
            { value: "keep", label: t.citeKeep },
          ]}
        />
        <Check label={t.frontMatter} v={wrapPreamble} set={setWrapPreamble} />
        <Check label={t.mathDollars} v={mathDollars} set={setMathDollars} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.input} htmlFor="l2m-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="l2m-in" className="code-field min-h-96" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} />
          <FileDrop c={c} compact accept=".tex,.ltx,.txt" onFiles={(fs) => void fs[0]?.text().then(setSrc)} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.output}>
            <DownloadButton data={out} filename="document.md" c={c} type="text/markdown" />
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea readOnly className="code-field min-h-96 bg-surface-section" dir="ltr" spellCheck={false} value={out} aria-label={t.output} />
          <p className="mt-1 text-xs text-text-tertiary">{t.note}</p>
        </div>
      </div>
    </div>
  );
}
