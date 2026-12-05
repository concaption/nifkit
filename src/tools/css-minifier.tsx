"use client";
import { useMemo, useState } from "react";
import { Check, Field, Segmented, Stat, Stats, baseName, formatBytes, type ToolProps } from "./kit";
import { TwoPane, useDeferred } from "./_developer-2/ui";
import { beautifyCss, minifyCss } from "./_developer-2/css";

const SAMPLE = `/*! Theme v2 | MIT */
/* Layout */
.container {
  max-width: 1200px;
  margin: 0px auto;
  padding: 0.50rem 1.0rem;
}

.card > .title ,
.card + .card {
  color: #FFFFFF;
  background: url( "images/bg.png" ) no-repeat;
  width: calc(100% - 0px);
  transition: opacity 0.30s ease-in-out;
}

.empty { }

@media (min-width: 768px) {
  .container { padding: 0px 2rem; }
}

.quote::before { content: "  /* not a comment */  "; }`;

export default function CssMinifier({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [name, setName] = useState("styles.min.css");
  const [mode, setMode] = useState<"min" | "pretty">("min");
  const [keep, setKeep] = useState(true);
  const [colors, setColors] = useState(true);
  const [zeros, setZeros] = useState(true);
  const [dropEmpty, setDropEmpty] = useState(true);
  const src = useDeferred(input, input.length > 200_000);
  const out = useMemo(() => {
    if (!src.trim()) return "";
    const m = minifyCss(src, { keepImportant: keep, colors, zeros, dropEmpty });
    return mode === "min" ? m : beautifyCss(m);
  }, [src, mode, keep, colors, zeros, dropEmpty]);
  const before = new Blob([input]).size;
  const after = new Blob([out]).size;
  return (
    <div className="space-y-4">
      <TwoPane
        example={{ label: t.example, value: SAMPLE }}
        file={{
          label: t.openFile,
          accept: ".css,.scss,.txt,text/css",
          onFile: async (f) => {
            setInput(await f.text());
            setName(`${baseName(f.name)}.min.css`);
          },
        }}
        c={c}
        input={input}
        setInput={setInput}
        output={out}
        inputLabel="CSS"
        outputLabel={mode === "min" ? t.minified : t.pretty}
        outName={mode === "min" ? name : name.replace(/\.min\.css$/, ".css")}
        ltr="both"
        minH="min-h-96"
        controls={
          <>
            <Field label={t.output}>
              <Segmented label={t.output} value={mode} onChange={setMode} options={[{ value: "min", label: t.minified }, { value: "pretty", label: t.pretty }]} />
            </Field>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.keep} v={keep} set={setKeep} />
              <Check label={t.colors} v={colors} set={setColors} />
              <Check label={t.zeros} v={zeros} set={setZeros} />
              <Check label={t.dropEmpty} v={dropEmpty} set={setDropEmpty} />
            </div>
          </>
        }
        below={
          <Stats>
            <Stat label={t.before} value={formatBytes(before)} />
            <Stat label={t.after} value={formatBytes(after)} />
            <Stat label={t.saved} value={before ? `${Math.round((1 - after / before) * 100)}%` : "-"} />
          </Stats>
        }
      />
    </div>
  );
}
