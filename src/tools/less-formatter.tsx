"use client";
import { useState } from "react";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { IndentSelect, WidthField, indentWidth, type Indent } from "./_dev-format/controls";
import { prettierFormat } from "./_dev-format/engines";
import { Check, type ToolProps } from "./kit";

const SAMPLE = `@primary:#3b82f6;@radius:8px;
.rounded(@r:@radius){border-radius:@r}
.card{.rounded(12px);padding:16px;background:#fff;
  &-title{font-size:1.25rem;color:darken(@primary,10%)}
  &:hover{box-shadow:0 4px 12px fade(#000,12%)}
  @media (max-width:640px){padding:12px}}
.button when (lightness(@primary)>50%){color:#000}
.loop(@i) when (@i>0){.m-@{i}{margin:(@i*4px)}.loop(@i - 1)}
.loop(3);
`;

export default function LessFormatter({ t, c }: ToolProps) {
  const [width, setWidth] = useState(80);
  const [indent, setIndent] = useState<Indent>("2");
  const [single, setSingle] = useState(false);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".less,text/x-less"
      sample={SAMPLE}
      outName="styles.less"
      deps={[width, indent, single]}
      run={(src) => prettierFormat(src, "less", ["postcss"], { printWidth: width, tabWidth: indentWidth(indent), useTabs: indent === "tab", singleQuote: single })}
      controls={
        <>
          <WidthField t={t} value={width} onChange={setWidth} />
          <IndentSelect t={t} value={indent} onChange={setIndent} />
          <Check label={t.singleQuote} v={single} set={setSingle} />
        </>
      }
      engine={t.engine}
    />
  );
}
