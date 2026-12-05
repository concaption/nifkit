"use client";
import { useState } from "react";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { IndentSelect, WidthField, indentWidth, type Indent } from "./_dev-format/controls";
import { prettierFormat } from "./_dev-format/engines";
import { Check, type ToolProps } from "./kit";

const SAMPLE = `\$primary:#3b82f6;\$radius:8px;
@mixin card(\$pad:16px){padding:\$pad;border-radius:\$radius;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.card{@include card(24px);background:white;
  &__title{font-size:1.25rem;font-weight:600;color:darken(\$primary,10%)}
  &:hover{box-shadow:0 4px 12px rgba(0,0,0,.12)}
  @media (max-width:640px){padding:12px;&__title{font-size:1rem}}}
%button-base{display:inline-flex;align-items:center}
.btn{@extend %button-base;@each \$name,\$color in (primary:\$primary,danger:#ef4444){&--#{\$name}{background:\$color}}}
`;

export default function ScssFormatter({ t, c }: ToolProps) {
  const [width, setWidth] = useState(80);
  const [indent, setIndent] = useState<Indent>("2");
  const [single, setSingle] = useState(false);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".scss,.sass,text/x-scss"
      sample={SAMPLE}
      outName="styles.scss"
      deps={[width, indent, single]}
      run={(src) => prettierFormat(src, "scss", ["postcss"], { printWidth: width, tabWidth: indentWidth(indent), useTabs: indent === "tab", singleQuote: single })}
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
