"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { cssToJs, jsToCss } from "./_codegen/cssjs";
import { CodeIO, TextOpt } from "./_codegen/ui";

const CSS_SAMPLE = `.card {
  display: flex;
  flex-direction: column;
  padding: 16px 24px;
  background-color: #ffffff;
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  z-index: 10;
  -webkit-line-clamp: 3;
}

.card:hover {
  transform: translateY(-2px);
}

@media (max-width: 640px) {
  .card {
    padding: 12px;
  }
}`;

const JS_SAMPLE = `const styles = {
  card: {
    display: "flex",
    flexDirection: "column",
    padding: 16,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    zIndex: 10,
    "&:hover": { transform: "translateY(-2px)" },
    "@media (max-width: 640px)": { padding: 12 },
  },
  title: { fontSize: 20, fontWeight: 600, lineHeight: 1.4 },
};`;

export default function CssToJsObject({ t, c }: ToolProps) {
  const [dir, setDir] = useState<"css" | "js">("css");
  const [format, setFormat] = useState<"object" | "json">("object");
  const [pxToNumber, setPxToNumber] = useState(true);
  const [nest, setNest] = useState(true);
  const [quote, setQuote] = useState<'"' | "'">('"');
  const [selector, setSelector] = useState(".element");
  const [addPx, setAddPx] = useState(true);
  const toJs = dir === "css";
  return (
    <div className="space-y-4">
      <Segmented
        label={t.direction}
        value={dir}
        onChange={setDir}
        options={[
          { value: "css", label: t.cssToJs },
          { value: "js", label: t.jsToCss },
        ]}
      />
      <CodeIO
        key={dir}
        t={t}
        c={c}
        sample={toJs ? CSS_SAMPLE : JS_SAMPLE}
        accept=".css,.js,.ts,.jsx,.tsx,.json,text/css,text/plain,application/json"
        inputLabel={toJs ? "CSS" : t.jsObject}
        outputLabel={toJs ? t.jsObject : "CSS"}
        outName={(b) => `${b ?? "styles"}.${toJs ? (format === "json" ? "json" : "js") : "css"}`}
        deps={[format, pxToNumber, nest, quote, selector, addPx]}
        transform={(s) => {
          if (toJs) return cssToJs(s, { format, pxToNumber, quote, nest, indent: "  " });
          try {
            return jsToCss(s, { selector, addPx, indent: "  " });
          } catch (e) {
            throw new Error(e instanceof Error && e.message === "NOT_OBJECT" ? t.notObject : e instanceof Error ? e.message : String(e));
          }
        }}
        controls={
          toJs ? (
            <>
              <Segmented label={t.format} showLabel value={format} onChange={setFormat} options={[{ value: "object", label: t.jsLiteral }, { value: "json", label: "JSON" }]} />
              {format === "object" && <Segmented label={t.quotes} showLabel value={quote} onChange={setQuote} options={[{ value: '"', label: '"double"' }, { value: "'", label: "'single'" }]} />}
              <Check label={t.pxToNumber} v={pxToNumber} set={setPxToNumber} />
              <Check label={t.nest} v={nest} set={setNest} />
            </>
          ) : (
            <>
              <TextOpt label={t.selector} value={selector} onChange={setSelector} />
              <Check label={t.addPx} v={addPx} set={setAddPx} />
            </>
          )
        }
      />
    </div>
  );
}
