"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, Segmented, fmt, type ToolProps } from "./kit";
import { parseTree, renderBox, renderFlow, renderTree, type BoxStyle, type Charset } from "./_utilities-3/asciiflow";
import { CodeArea } from "./_utilities-3/ui";

type Mode = "flow" | "tree" | "box";

const SAMPLES: Record<Mode, string> = {
  flow: `Browser -> CDN -> Load balancer
Load balancer -> App 1, App 2
App 1 -> Cache, Database
App 2 -> Cache, Database`,
  tree: `src/app/layout.tsx
src/app/page.tsx
src/components/Button.tsx
src/lib/utils.ts
package.json
README.md`,
  box: `Build passed
42 tests, 0 failures`,
};

export default function AsciiDiagramGenerator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("flow");
  const [inputs, setInputs] = useState<Record<Mode, string>>(SAMPLES);
  const [charset, setCharset] = useState<Charset>("unicode");
  const [gap, setGap] = useState<number | null>(3);
  const [dirsFirst, setDirsFirst] = useState(true);
  const [boxStyle, setBoxStyle] = useState<BoxStyle>("rounded");
  const [align, setAlign] = useState<"left" | "center" | "right">("left");
  const [padding, setPadding] = useState<number | null>(1);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState<"none" | "slash" | "hash" | "block">("none");

  const text = inputs[mode];
  const result = useMemo(() => {
    if (mode === "flow") return renderFlow(text, charset, gap ?? 3);
    if (mode === "tree") return { text: renderTree(parseTree(text), charset, dirsFirst), dropped: 0 };
    return { text: text.trim() ? renderBox(text, boxStyle, align, padding ?? 1, title) : "", dropped: 0 };
  }, [mode, text, charset, gap, dirsFirst, boxStyle, align, padding, title]);

  const output = useMemo(() => {
    const body = result.text;
    if (!body || comment === "none") return body;
    const lines = body.split("\n");
    if (comment === "slash") return lines.map((l) => "// " + l).join("\n");
    if (comment === "hash") return lines.map((l) => "# " + l).join("\n");
    return ["/*", ...lines.map((l) => " * " + l), " */"].join("\n");
  }, [result.text, comment]);

  return (
    <div className="space-y-4">
      <Segmented label={t.mode} value={mode} onChange={setMode} options={(["flow", "tree", "box"] as Mode[]).map((m) => ({ value: m, label: t[`m_${m}`] }))} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel space-y-3">
          <CodeArea id="ascii-diag-in" label={t.input} value={text} onChange={(v) => setInputs((x) => ({ ...x, [mode]: v }))} rows={10} placeholder={t[`ph_${mode}`]} />
          <p className="text-xs text-text-tertiary">{t[`hint_${mode}`]}</p>
          <div className="flex flex-wrap items-end gap-4">
            {mode !== "box" && (
              <Segmented
                label={t.charset}
                showLabel
                value={charset}
                onChange={setCharset}
                options={[
                  { value: "unicode", label: t.unicode },
                  { value: "ascii", label: "ASCII" },
                ]}
              />
            )}
            {mode === "flow" && (
              <div className="w-32">
                <NumberField label={t.gap} value={gap} onChange={setGap} min={1} max={10} />
              </div>
            )}
            {mode === "tree" && <Check label={t.dirsFirst} v={dirsFirst} set={setDirsFirst} />}
          </div>
          {mode === "box" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label={t.boxStyle} value={boxStyle} onChange={(v) => setBoxStyle(v as BoxStyle)} options={(["single", "double", "rounded", "heavy", "ascii", "stars", "hash"] as BoxStyle[]).map((s) => ({ value: s, label: t[`b_${s}`] }))} />
              <Select
                label={t.align}
                value={align}
                onChange={(v) => setAlign(v as typeof align)}
                options={[
                  { value: "left", label: t.left },
                  { value: "center", label: t.center },
                  { value: "right", label: t.right },
                ]}
              />
              <NumberField label={t.padding} value={padding} onChange={setPadding} min={0} max={8} />
              <Input label={t.title} value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
          )}
          <Select
            label={t.comment}
            value={comment}
            onChange={(v) => setComment(v as typeof comment)}
            options={[
              { value: "none", label: t.cNone },
              { value: "slash", label: "// " + t.cLine },
              { value: "hash", label: "# " + t.cLine },
              { value: "block", label: "/* */ " + t.cBlock },
            ]}
          />
        </div>
        <div className="panel space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.output}</span>
            <div className="flex gap-2">
              <CopyButton c={c} text={output} />
              <DownloadButton c={c} data={output || null} filename={`diagram-${mode}.txt`} />
            </div>
          </div>
          <pre dir="ltr" className="min-h-48 overflow-x-auto whitespace-pre rounded-lg bg-surface-section p-3 text-start font-mono text-[13px] leading-[1.35] text-text-primary" aria-live="polite">
            {output || t.empty}
          </pre>
          {result.dropped > 0 && <p className="text-xs text-semantic-warning-muted-foreground">{fmt(t.dropped, { n: result.dropped })}</p>}
          <p className="text-xs text-text-tertiary">{t.fontNote}</p>
        </div>
      </div>
    </div>
  );
}
