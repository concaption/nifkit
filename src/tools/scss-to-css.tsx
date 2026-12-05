"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { CodeIO } from "./_codegen/ui";

const SAMPLE = `// Variables, nesting, mixins and loops compile in your browser.
$brand: #2563eb;
$radius: 12px;
$sizes: (sm: 0.875rem, md: 1rem, lg: 1.25rem);

@mixin focus-ring($color: $brand) {
  outline: 2px solid rgba($color, 0.4);
  outline-offset: 2px;
}

.button {
  display: inline-flex;
  padding: 0.5rem 1rem;
  border-radius: $radius;
  background: $brand;
  color: white;

  &:hover { background: darken($brand, 8%); }
  &:focus-visible { @include focus-ring; }

  @each $name, $size in $sizes {
    &--#{$name} { font-size: $size; }
  }
}`;

type Sass = typeof import("sass");
let sassPromise: Promise<Sass> | null = null;

export default function ScssToCss({ t, c }: ToolProps) {
  const [syntax, setSyntax] = useState<"scss" | "indented">("scss");
  const [style, setStyle] = useState<"expanded" | "compressed">("expanded");
  const [sourceMap, setSourceMap] = useState(false);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SAMPLE}
      accept=".scss,.sass,text/x-scss,text/plain"
      inputLabel={syntax === "scss" ? "SCSS" : "Sass"}
      outputLabel="CSS"
      outName={(b) => `${b ?? "styles"}.css`}
      loadingNote={t.loading}
      deps={[syntax, style, sourceMap]}
      transform={async (s) => {
        sassPromise ??= import("sass");
        const sass = await sassPromise;
        try {
          const r = sass.compileString(s, { syntax, style, sourceMap, sourceMapIncludeSources: sourceMap });
          let css = r.css;
          if (sourceMap && r.sourceMap) css += `\n/*# sourceMappingURL=data:application/json;base64,${btoa(unescape(encodeURIComponent(JSON.stringify(r.sourceMap))))} */`;
          return css + "\n";
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          throw new Error(/Can't find stylesheet|loadPaths|importer/i.test(msg) ? `${t.noImports}\n${msg}` : msg);
        }
      }}
      controls={
        <>
          <Segmented label={t.syntax} showLabel value={syntax} onChange={setSyntax} options={[{ value: "scss", label: "SCSS" }, { value: "indented", label: t.indented }]} />
          <Segmented label={t.style} showLabel value={style} onChange={setStyle} options={[{ value: "expanded", label: t.expanded }, { value: "compressed", label: t.compressed }]} />
          <Check label={t.sourceMap} v={sourceMap} set={setSourceMap} />
        </>
      }
    />
  );
}
