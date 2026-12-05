"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Field, Segmented, fmt, type ToolProps } from "./kit";
import { countEntities, decodeEntities, encodeEntities, type EncodeScope } from "./_developer/html";
import { TwoPane, useDeferredText } from "./_developer/ui";

export default function HtmlEntities({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"enc" | "dec">("enc");
  const [scope, setScope] = useState<EncodeScope>("special");
  const [named, setNamed] = useState(true);
  const [hex, setHex] = useState(false);
  const [quotes, setQuotes] = useState(true);
  const [input, setInput] = useState('<a href="/search?q=café&lang=fr">Café & Crème</a>');
  const d = useDeferredText(input);
  const output = !d ? "" : mode === "enc" ? encodeEntities(d, { scope, named, hex, quotes }) : decodeEntities(d);
  const n = countEntities(mode === "enc" ? output : d);
  return (
    <TwoPane
      c={c}
      input={input}
      setInput={setInput}
      output={output}
      note={d ? fmt(t.count, { n }) : null}
      placeholder={mode === "enc" ? t.placeholderEnc : t.placeholderDec}
      outName={mode === "enc" ? "encoded.html" : "decoded.txt"}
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
          {mode === "enc" && (
            <>
              <Select
                label={t.scope}
                containerClassName="w-64"
                value={scope}
                onChange={(v) => setScope(v as EncodeScope)}
                options={[
                  { value: "special", label: t.scopeSpecial },
                  { value: "nonascii", label: t.scopeNonAscii },
                  { value: "all", label: t.scopeAll },
                ]}
              />
              {scope !== "special" && (
                <>
                  <Check label={t.named} v={named} set={setNamed} />
                  <Check label={t.hex} v={hex} set={setHex} />
                </>
              )}
              <Check label={t.quotes} v={quotes} set={setQuotes} />
            </>
          )}
        </>
      }
    />
  );
}
