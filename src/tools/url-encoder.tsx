"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Field, Segmented, fmt, type ToolProps } from "./kit";
import { QueryTable } from "./_developer/QueryTable";
import { encodeStrict, lenientDecode, queryPairs } from "./_developer/url";
import { TwoPane, useDeferredText } from "./_developer/ui";

type Kind = "component" | "uri" | "strict" | "form";

function encode(s: string, k: Kind) {
  switch (k) {
    case "component":
      return encodeURIComponent(s);
    case "uri":
      return encodeURI(s);
    case "strict":
      return encodeStrict(s);
    case "form":
      return encodeURIComponent(s).replace(/%20/g, "+");
  }
}

export default function UrlEncoder({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"enc" | "dec">("enc");
  const [kind, setKind] = useState<Kind>("component");
  const [plus, setPlus] = useState(true);
  const [input, setInput] = useState("Café & crêpes: 50% off!");
  const d = useDeferredText(input);
  let output = "";
  let warn: string | null = null;
  if (d) {
    if (mode === "enc") {
      try {
        output = encode(d, kind);
      } catch {
        // lone surrogates cannot be encoded
        output = encode(d.replace(/[\ud800-\udfff]/g, "�"), kind);
        warn = t.loneSurrogate;
      }
    } else {
      const r = lenientDecode(d, plus);
      output = r.text;
      if (r.broken) warn = fmt(t.broken, { n: r.broken });
    }
  }
  const pairs = queryPairs(mode === "enc" ? d : output);
  return (
    <div className="space-y-4">
      <TwoPane
        c={c}
        input={input}
        setInput={setInput}
        output={output}
        warn={warn}
        placeholder={mode === "enc" ? t.placeholderEnc : t.placeholderDec}
        outName={mode === "enc" ? "encoded.txt" : "decoded.txt"}
        ltr={mode === "enc" ? "out" : undefined}
        minH="min-h-52"
        controls={
          <>
            <Field label={t.direction}>
              <Segmented
                value={mode}
                onChange={(m) => {
                  setInput(output);
                  setMode(m);
                }}
                options={[
                  { value: "enc", label: c.encode },
                  { value: "dec", label: c.decode },
                ]}
                label={t.direction}
              />
            </Field>
            {mode === "enc" ? (
              <Select
                label={t.kind}
                containerClassName="w-72"
                value={kind}
                onChange={(v) => setKind(v as Kind)}
                options={[
                  { value: "component", label: t.kindComponent, description: t.kindComponentHint },
                  { value: "uri", label: t.kindUri, description: t.kindUriHint },
                  { value: "strict", label: t.kindStrict, description: t.kindStrictHint },
                  { value: "form", label: t.kindForm, description: t.kindFormHint },
                ]}
              />
            ) : (
              <Check label={t.plusAsSpace} v={plus} set={setPlus} />
            )}
          </>
        }
      />
      <QueryTable pairs={pairs} c={c} title={t.params} keyLabel={t.key} valueLabel={t.value} />
    </div>
  );
}
