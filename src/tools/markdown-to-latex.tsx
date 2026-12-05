"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, DownloadButton, FileDrop, PaneHeader, type ToolProps } from "./kit";
import { markdownToLatex, type ToLatexDocOpts } from "./_latex/markdown";

const SAMPLE = `---
title: "Notes on Attention"
---

# Introduction

Transformers rely on **self-attention** [@vaswani2017]. The score for a query $q$ and key $k$ is

$$
\\operatorname{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right) V
$$

## Key ideas

1. No recurrence, so training *parallelises* well.
2. Positional encodings add order.[^1]
   - sinusoidal
   - learned

| Model | Params | BLEU |
|:------|-------:|-----:|
| Base  | 65M    | 27.3 |
| Big   | 213M   | 28.4 |

\`\`\`python
def attention(q, k, v):
    return softmax(q @ k.T / sqrt(d)) @ v
\`\`\`

> Attention is all you need.

See [the paper](https://arxiv.org/abs/1706.03762).

[^1]: Without them the model sees a bag of tokens.
`;

export default function MarkdownToLatex({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE);
  const [standalone, setStandalone] = useState(true);
  const [topLevel, setTopLevel] = useState<ToLatexDocOpts["topLevel"]>("section");
  const [code, setCode] = useState<ToLatexDocOpts["code"]>("verbatim");
  const [tables, setTables] = useState<ToLatexDocOpts["tables"]>("booktabs");
  const out = useMemo(() => (src.trim() ? markdownToLatex(src, { standalone, topLevel, code, tables }) : ""), [src, standalone, topLevel, code, tables]);

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.topLevel} value={topLevel} onChange={(v) => setTopLevel(v as ToLatexDocOpts["topLevel"])} containerClassName="w-44" options={[{ value: "section", label: t.topSection }, { value: "chapter", label: t.topChapter }]} />
        <Select label={t.code} value={code} onChange={(v) => setCode(v as ToLatexDocOpts["code"])} containerClassName="w-44" options={[{ value: "verbatim", label: "verbatim" }, { value: "lstlisting", label: t.codeListings }]} />
        <Select label={t.tables} value={tables} onChange={(v) => setTables(v as ToLatexDocOpts["tables"])} containerClassName="w-44" options={[{ value: "booktabs", label: "booktabs" }, { value: "lines", label: t.tableLines }]} />
        <Check label={t.standalone} v={standalone} set={setStandalone} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.input} htmlFor="m2l-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="m2l-in" className="code-field min-h-96" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} />
          <FileDrop c={c} compact accept=".md,.markdown,.txt" onFiles={(fs) => void fs[0]?.text().then(setSrc)} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.output}>
            <DownloadButton data={out} filename="document.tex" c={c} />
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea readOnly className="code-field min-h-96 bg-surface-section" dir="ltr" spellCheck={false} value={out} aria-label={t.output} />
          <p className="mt-1 text-xs text-text-tertiary">{t.note}</p>
        </div>
      </div>
    </div>
  );
}
