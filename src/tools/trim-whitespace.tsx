"use client";
import { useState } from "react";
import { Check, Field, Segmented, fmt, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { splitLines } from "./_text/text";

export default function TrimWhitespace({ t, c }: ToolProps) {
  const [side, setSide] = useState<"both" | "start" | "end">("both");
  const [whole, setWhole] = useState(true);
  const [blank, setBlank] = useState(false);
  const [nbsp, setNbsp] = useState(true);
  return (
    <Transform
      c={c}
      t={t}
      summary={(a, b) => fmt(t.summary, { n: Math.max(0, [...a].length - [...b].length).toLocaleString() })}
      example={"   indented line   \n\ttabbed line\t\nline with trailing spaces    "}
      outName="trimmed.txt"
      controls={
        <>
          <Field label={t.trim}>
            <Segmented
              label={t.trim}
              value={side}
              onChange={setSide}
              options={[
                { value: "both", label: t.both },
                { value: "start", label: t.start },
                { value: "end", label: t.end },
              ]}
            />
          </Field>
          <Check label={t.unicode} v={nbsp} set={setNbsp} />
          <Check label={t.trimWhole} v={whole} set={setWhole} />
          <Check label={t.removeBlank} v={blank} set={setBlank} />
        </>
      }
      transform={(s) => {
        const sp = nbsp ? "[\\s\\u00A0\\u2000-\\u200B\\u3000\\uFEFF]" : "[ \\t]";
        const lead = new RegExp(`^${sp}+`);
        const trail = new RegExp(`${sp}+$`);
        let lines = splitLines(s).map((l) => {
          if (side !== "end") l = l.replace(lead, "");
          if (side !== "start") l = l.replace(trail, "");
          return l;
        });
        if (blank) lines = lines.filter((l) => l.trim());
        let out = lines.join("\n");
        if (whole) out = out.replace(/^\n+|\n+$/g, "");
        return out;
      }}
    />
  );
}
