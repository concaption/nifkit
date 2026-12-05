"use client";
import { useState } from "react";
import { Check, Field, Segmented, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { curlyQuotes, straightDashes, straightEllipsis, straightQuotes } from "./_text/clean";

export default function SmartQuotes({ t, c }: ToolProps) {
  const [dir, setDir] = useState<"straight" | "curly">("straight");
  const [dashes, setDashes] = useState(true);
  const [ellipsis, setEllipsis] = useState(true);
  return (
    <Transform
      c={c}
      t={t}
      example={"“It’s a ‘smart’ quote,” she said — and then…"}
      outName="quotes.txt"
      controls={
        <>
          <Field label={t.direction}>
            <Segmented
              label={t.direction}
              value={dir}
              onChange={setDir}
              options={[
                { value: "straight", label: t.toStraight },
                { value: "curly", label: t.toCurly },
              ]}
            />
          </Field>
          <Check label={dir === "straight" ? t.dashesStraight : t.dashesCurly} v={dashes} set={setDashes} />
          <Check label={dir === "straight" ? t.ellipsisStraight : t.ellipsisCurly} v={ellipsis} set={setEllipsis} />
        </>
      }
      transform={(s) => {
        if (dir === "straight") {
          let out = straightQuotes(s);
          if (dashes) out = straightDashes(out);
          if (ellipsis) out = straightEllipsis(out);
          return out;
        }
        let out = curlyQuotes(s);
        if (dashes) out = out.replace(/ -- | - /g, " — ").replace(/(\d)-(\d)/g, "$1–$2").replace(/--/g, "—");
        if (ellipsis) out = out.replace(/\.\.\./g, "…");
        return out;
      }}
    />
  );
}
