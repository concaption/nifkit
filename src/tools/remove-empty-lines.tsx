"use client";
import { useState } from "react";
import { Check, Field, Segmented, fmt, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { splitLines } from "./_text/text";

export default function RemoveEmptyLines({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"all" | "collapse">("all");
  const [ws, setWs] = useState(true);
  const [ends, setEnds] = useState(true);
  return (
    <Transform
      c={c}
      t={t}
      summary={(a, b) => fmt(t.summary, { n: Math.max(0, a.split(/\r?\n/).length - (b ? b.split(/\r?\n/).length : 0)).toLocaleString() })}
      example={"First paragraph line\n\n\n\nSecond paragraph line\n   \nThird line\n\n"}
      outName="no-empty-lines.txt"
      controls={
        <>
          <Field label={t.mode}>
            <Segmented
              label={t.mode}
              value={mode}
              onChange={setMode}
              options={[
                { value: "all", label: t.removeAll },
                { value: "collapse", label: t.collapse },
              ]}
            />
          </Field>
          <Check label={t.whitespaceOnly} v={ws} set={setWs} />
          {mode === "collapse" && <Check label={t.trimEnds} v={ends} set={setEnds} />}
        </>
      }
      transform={(s) => {
        const empty = (l: string) => (ws ? !l.trim() : l === "");
        const lines = splitLines(s);
        if (mode === "all") return lines.filter((l) => !empty(l)).join("\n");
        const out: string[] = [];
        for (const l of lines) {
          if (empty(l)) {
            if (out.length && out[out.length - 1] !== "") out.push("");
            else if (!out.length && !ends) out.push("");
          } else out.push(l);
        }
        if (ends) while (out.length && out[out.length - 1] === "") out.pop();
        return out.join("\n");
      }}
    />
  );
}
