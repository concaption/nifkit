"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Field, Segmented, baseName, type ToolProps } from "./kit";
import { TwoPane, useDeferred } from "./_developer-2/ui";
import { formatHtml } from "./_developer-2/html";

const SAMPLE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Demo</title><link rel="stylesheet" href="style.css"></head><body><header class="site-header"><nav><ul><li><a href="/">Home</a></li><li><a href="/about">About us</a></li></ul></nav></header><main><h1>Hello, <em>world</em></h1><p>This page was minified. Paste your own HTML to tidy it up.</p><img src="hero.jpg" alt="Hero"><button type="button" class="button button-primary" data-action="subscribe" aria-label="Subscribe to the newsletter">Subscribe</button></main><script>document.querySelector("button").addEventListener("click",()=>alert("Thanks"))</script></body></html>`;

export default function HtmlFormatter({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [name, setName] = useState("formatted.html");
  const [indent, setIndent] = useState<"2" | "4" | "tab">("2");
  const [width, setWidth] = useState<number | null>(100);
  const [wrapAttrs, setWrapAttrs] = useState(true);
  const [compact, setCompact] = useState(true);
  const src = useDeferred(input, input.length > 200_000);
  const out = useMemo(() => (src.trim() ? formatHtml(src, { indent: indent === "tab" ? "\t" : " ".repeat(Number(indent)), width: width ?? 100, wrapAttrs, inlineCompact: compact }) : ""), [src, indent, width, wrapAttrs, compact]);
  return (
    <div className="space-y-4">
      <TwoPane
        example={{ label: t.example, value: SAMPLE }}
        file={{
          label: t.openFile,
          accept: ".html,.htm,.xhtml,.svg,.xml,.vue,.txt,text/html",
          onFile: async (f) => {
            setInput(await f.text());
            setName(`${baseName(f.name)}-formatted.html`);
          },
        }}
        c={c}
        input={input}
        setInput={setInput}
        output={out}
        inputLabel="HTML"
        outputLabel={t.formatted}
        outName={name}
        ltr="both"
        minH="min-h-96"
        controls={
          <>
            <Field label={t.indent}>
              <Segmented label={t.indent} value={indent} onChange={setIndent} options={[{ value: "2", label: t.spaces2 }, { value: "4", label: t.spaces4 }, { value: "tab", label: t.tabs }]} />
            </Field>
            <div className="w-36">
              <NumberField label={t.width} value={width} onChange={setWidth} min={40} max={240} step={10} />
            </div>
            <Check label={t.wrapAttrs} v={wrapAttrs} set={setWrapAttrs} />
            <Check label={t.compact} v={compact} set={setCompact} />
          </>
        }
        below={<p className="text-xs text-text-tertiary">{t.note}</p>}
      />
    </div>
  );
}
