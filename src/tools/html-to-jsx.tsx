"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseHtml, toJsx } from "./_codegen/markup";
import { CodeIO, SelectOpt, TextOpt } from "./_codegen/ui";

const SAMPLE = `<!-- Sign-up card -->
<div class="card" style="padding: 16px; background-color: #f8fafc; border-radius: 12px">
  <h2 class="title">Join the beta</h2>
  <p>Early access for <strong>{curious}</strong> people &amp; teams.</p>
  <form onsubmit="handleSubmit(event)">
    <label for="email">Email</label>
    <input id="email" type="email" placeholder="you@example.com" required autofocus>
    <select name="plan"><option value="free" selected>Free</option><option value="pro">Pro</option></select>
    <textarea rows="3" maxlength="200"></textarea>
    <button class="button button-primary" tabindex="0" disabled>Sign up</button>
  </form>
  <br>
  <img src="/logo.svg" alt="Logo" width="32" height="32">
  <svg viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round"><path d="M5 12h14" /></svg>
</div>`;

export default function HtmlToJsx({ t, c }: ToolProps) {
  const [wrap, setWrap] = useState<"none" | "component">("component");
  const [name, setName] = useState("Component");
  const [ts, setTs] = useState(false);
  const [selfClose, setSelfClose] = useState(true);
  const [comments, setComments] = useState(true);
  const [pxNum, setPxNum] = useState(false);
  const [indent, setIndent] = useState<"2" | "4" | "tab">("2");
  const [quote, setQuote] = useState<'"' | "'">('"');
  const ind = indent === "tab" ? "\t" : " ".repeat(Number(indent));
  const convert = (s: string) => {
    const nodes = parseHtml(s);
    const comp = wrap === "component";
    const jsx = toJsx(nodes, { indent: ind, svg: false, selfCloseEmpty: selfClose, pxToNumber: pxNum, quote, keepComments: comments }, comp ? 2 : 0);
    if (!jsx.trim()) throw new Error(t.empty);
    if (!comp) return jsx + "\n";
    const fn = name.replace(/[^A-Za-z0-9_$]/g, "") || "Component";
    return `export default function ${fn}() {\n${ind}return (\n${jsx}\n${ind});\n}\n`;
  };
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SAMPLE}
      accept=".html,.htm,text/html,text/plain"
      inputLabel="HTML"
      outputLabel="JSX"
      outName={(b) => `${b ?? name}.${ts ? "tsx" : "jsx"}`}
      deps={[wrap, name, ts, selfClose, comments, pxNum, indent, quote]}
      transform={convert}
      controls={
        <>
          <Segmented label={t.wrap} showLabel value={wrap} onChange={setWrap} options={[{ value: "component", label: t.wrapComponent }, { value: "none", label: t.wrapNone }]} />
          {wrap === "component" && <TextOpt label={t.componentName} value={name} onChange={setName} />}
          {wrap === "component" && <Check label="TypeScript" v={ts} set={setTs} />}
          <SelectOpt label={t.indent} value={indent} onChange={setIndent} options={[{ value: "2", label: t.spaces2 }, { value: "4", label: t.spaces4 }, { value: "tab", label: t.tab }]} className="w-36" />
          <SelectOpt label={t.quotes} value={quote} onChange={setQuote} options={[{ value: '"', label: t.doubleQuotes }, { value: "'", label: t.singleQuotes }]} className="w-36" />
          <Check label={t.selfClose} v={selfClose} set={setSelfClose} />
          <Check label={t.comments} v={comments} set={setComments} />
          <Check label={t.pxNum} v={pxNum} set={setPxNum} />
        </>
      }
    />
  );
}
