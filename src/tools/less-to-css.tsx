"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { CodeIO } from "./_codegen/ui";

const SAMPLE = `// Variables, mixins, guards and operations compile in your browser.
@brand: #16a34a;
@radius: 10px;
@gutter: 8px;

.rounded(@r: @radius) {
  border-radius: @r;
}

.tone(@c) when (lightness(@c) > 50%) { color: #111; }
.tone(@c) when (lightness(@c) <= 50%) { color: #fff; }

.badge {
  .rounded(999px);
  .tone(@brand);
  padding: (@gutter / 2) @gutter;
  background: @brand;

  &:hover { background: darken(@brand, 10%); }
  &-outline {
    background: transparent;
    border: 1px solid fade(@brand, 60%);
  }
}`;

type Less = (typeof import("less/dist/less.js"))["default"];
let lessPromise: Promise<Less> | null = null;

export default function LessToCss({ t, c }: ToolProps) {
  const [compress, setCompress] = useState(false);
  const [math, setMath] = useState<"parens-division" | "always">("parens-division");
  const [strictUnits, setStrictUnits] = useState(false);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SAMPLE}
      accept=".less,text/x-less,text/plain"
      inputLabel="LESS"
      outputLabel="CSS"
      outName={(b) => `${b ?? "styles"}.css`}
      loadingNote={t.loading}
      deps={[compress, math, strictUnits]}
      transform={async (s) => {
        lessPromise ??= import("less/dist/less.js").then((m) => (m as unknown as { default?: Less }).default ?? (m as unknown as Less));
        const less = await lessPromise;
        try {
          const r = await less.render(s, { compress, math, strictUnits, javascriptEnabled: false });
          return r.css.trimEnd() + "\n";
        } catch (e) {
          const err = e as { message?: string; line?: number; column?: number; type?: string };
          const where = err.line ? ` (line ${err.line}, column ${(err.column ?? 0) + 1})` : "";
          const msg = (err.message ?? String(e)) + where;
          throw new Error(err.type === "File" || /import|Failed to fetch|404/i.test(msg) ? `${t.noImports}\n${msg}` : msg);
        }
      }}
      controls={
        <>
          <Segmented label={t.output} showLabel value={compress ? "min" : "pretty"} onChange={(v) => setCompress(v === "min")} options={[{ value: "pretty", label: t.expanded }, { value: "min", label: t.compressed }]} />
          <Segmented label={t.math} showLabel value={math} onChange={setMath} options={[{ value: "parens-division", label: t.mathParens }, { value: "always", label: t.mathAlways }]} />
          <Check label={t.strictUnits} v={strictUnits} set={setStrictUnits} />
        </>
      }
    />
  );
}
