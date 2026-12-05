"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Check, Controls, CopyButton, DownloadButton, PaneHeader, Segmented, Stat, Stats, formatBytes, type ToolProps } from "./kit";
import { beautifyCss, minifyCss } from "./_design/a-css";
import { useDebounced } from "./_design/ui";

const SAMPLE = `/* Card */ .card,.card--wide{display:flex;gap:12px;padding:16px 24px;background:#fff;border-radius:12px;box-shadow:0 1px 2px rgb(0 0 0/.06),0 4px 12px rgb(0 0 0/.08)}.card>h2{margin:0;font:600 1.25rem/1.3 "Inter",system-ui,sans-serif}.card:hover{transform:translateY(-1px)}@media (max-width:640px){.card{flex-direction:column;padding:12px}}`;

export default function CssFormatter({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE);
  const [mode, setMode] = useState<"beautify" | "minify">("beautify");
  const [indent, setIndent] = useState("2");
  const [perLine, setPerLine] = useState(true);
  const [blank, setBlank] = useState(true);
  const [comments, setComments] = useState(true);
  const deb = useDebounced(src, src.length > 100_000 ? 250 : 0);
  const out = useMemo(() => {
    if (!deb.trim()) return "";
    return mode === "minify" ? minifyCss(deb) : beautifyCss(deb, { indent: indent === "tab" ? "\t" : " ".repeat(+indent), selectorPerLine: perLine, blankLines: blank, keepComments: comments });
  }, [deb, mode, indent, perLine, blank, comments]);
  const inB = new Blob([src]).size, outB = new Blob([out]).size;
  const rules = (out.match(/\{/g) ?? []).length;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "beautify", label: t.beautify }, { value: "minify", label: t.minify }]} />
        {mode === "beautify" && (
          <>
            <Select label={t.indent} value={indent} onChange={setIndent} containerClassName="w-40" options={[{ value: "2", label: t.spaces2 }, { value: "4", label: t.spaces4 }, { value: "tab", label: t.tabs }]} />
            <Check label={t.selectorPerLine} v={perLine} set={setPerLine} />
            <Check label={t.blankLines} v={blank} set={setBlank} />
            <Check label={t.keepComments} v={comments} set={setComments} />
          </>
        )}
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={c.input} htmlFor="cssf-in">
            <Button type="button" size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="cssf-in" className="code-field min-h-96" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder={t.placeholder} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={c.output} htmlFor="cssf-out">
            <DownloadButton data={out} filename={mode === "minify" ? "styles.min.css" : "styles.css"} type="text/css" c={c} />
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea id="cssf-out" className="code-field min-h-96 bg-surface-section" dir="ltr" spellCheck={false} readOnly value={out} />
        </div>
      </div>
      <Stats>
        <Stat label={t.inputSize} value={formatBytes(inB)} />
        <Stat label={t.outputSize} value={formatBytes(outB)} />
        <Stat label={t.change} value={inB ? `${outB <= inB ? "-" : "+"}${Math.abs(Math.round((1 - outB / inB) * 100))}%` : "-"} />
        <Stat label={t.blocks} value={rules} />
      </Stats>
    </div>
  );
}
