"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, DownloadButton, FileDrop, PaneHeader, Stat, Stats, type ToolProps } from "./kit";
import { formatLatex, type FormatOpts } from "./_latex/format";

const SAMPLE = String.raw`\documentclass{article}
\usepackage{amsmath}
\begin{document}
\section{Results}
Our method beats the baseline on every dataset. The gap is largest on the small sets, e.g. CIFAR-10. See Table~\ref{tab:res} for details.
\begin{table}[h]
\centering
\begin{tabular}{lcc}
\hline
Method & Accuracy & Time \\ \hline
Baseline & 91.2 & 3.1s \\
Ours (full model) & 94.8 & 2.7s \\
\hline
\end{tabular}
\caption{Results.}\label{tab:res}
\end{table}
\begin{align}
f(x) &= x^2 + 2x + 1 \\
&= (x+1)^2
\end{align}
\begin{itemize}
\item First point
\item Second point that goes on
for two lines
\end{itemize}



\end{document}`;

export default function LatexFormatter({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE);
  const [indent, setIndent] = useState("  ");
  const [indentDocument, setIndentDocument] = useState(false);
  const [alignAmp, setAlignAmp] = useState(true);
  const [wrap, setWrap] = useState<FormatOpts["wrap"]>("none");
  const [width, setWidth] = useState(80);
  const [collapseBlank, setCollapseBlank] = useState(true);
  const [itemIndent, setItemIndent] = useState(true);
  const out = useMemo(() => (src.trim() ? formatLatex(src, { indent, indentDocument, alignAmp, wrap, width, collapseBlank, itemIndent }) : ""), [src, indent, indentDocument, alignAmp, wrap, width, collapseBlank, itemIndent]);
  const changed = out ? out.split("\n").filter((l, i) => l !== src.split("\n")[i]).length : 0;

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.indent}
          value={indent}
          onChange={setIndent}
          containerClassName="w-36"
          options={[
            { value: "  ", label: t.spaces2 },
            { value: "    ", label: t.spaces4 },
            { value: "\t", label: t.tab },
          ]}
        />
        <Select
          label={t.wrap}
          value={wrap}
          onChange={(v) => setWrap(v as FormatOpts["wrap"])}
          containerClassName="w-52"
          options={[
            { value: "none", label: t.wrapNone },
            { value: "width", label: t.wrapWidth },
            { value: "sentence", label: t.wrapSentence },
          ]}
        />
        {wrap === "width" && <NumberField label={t.width} value={width} onChange={(v) => setWidth(v ?? 80)} min={40} max={200} className="w-28" />}
        <Check label={t.alignAmp} v={alignAmp} set={setAlignAmp} />
        <Check label={t.indentDocument} v={indentDocument} set={setIndentDocument} />
        <Check label={t.itemIndent} v={itemIndent} set={setItemIndent} />
        <Check label={t.collapseBlank} v={collapseBlank} set={setCollapseBlank} />
      </Controls>
      <Stats>
        <Stat label={t.lines} value={out ? out.split("\n").length - 1 : 0} />
        <Stat label={t.changed} value={changed} live />
      </Stats>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.input} htmlFor="lf-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="lf-in" className="code-field min-h-96" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} />
          <FileDrop c={c} compact accept=".tex,.ltx,.sty,.cls,.txt" onFiles={(fs) => void fs[0]?.text().then(setSrc)} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.output}>
            <DownloadButton data={out} filename="formatted.tex" c={c} />
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea readOnly className="code-field min-h-96 bg-surface-section" dir="ltr" spellCheck={false} value={out} aria-label={t.output} />
          <p className="mt-1 text-xs text-text-tertiary">{t.note}</p>
        </div>
      </div>
    </div>
  );
}
