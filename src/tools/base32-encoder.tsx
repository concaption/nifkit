"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Field, Segmented, fmt, type ToolProps } from "./kit";
import { base32Decode, base32Encode, fromUtf8, toHex, utf8, type B32Variant } from "./_developer/bytes";
import { TwoPane, useDeferredText } from "./_developer/ui";

export default function Base32Encoder({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"enc" | "dec">("enc");
  const [variant, setVariant] = useState<B32Variant>("rfc4648");
  const [pad, setPad] = useState(true);
  const [lower, setLower] = useState(false);
  const [inHex, setInHex] = useState(false);
  const [outAs, setOutAs] = useState<"text" | "hex">("text");
  const [input, setInput] = useState("Hello!");
  const d = useDeferredText(input);
  let output = "";
  let error: string | null = null;
  let warn: string | null = null;
  if (d) {
    try {
      if (mode === "enc") {
        let bytes: Uint8Array;
        if (inHex) {
          const h = d.replace(/0x|[\s:,-]/gi, "");
          if (!/^[0-9a-f]*$/i.test(h) || h.length % 2) throw new Error(t.badHex);
          bytes = Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
        } else bytes = utf8(d);
        output = base32Encode(bytes, variant, pad);
        if (lower) output = output.toLowerCase();
      } else {
        let bytes: Uint8Array;
        try {
          bytes = base32Decode(d, variant);
        } catch (e) {
          throw new Error(fmt(t.invalid, { ch: e instanceof Error ? e.message : "" }));
        }
        if (outAs === "hex") output = toHex(bytes);
        else {
          const r = fromUtf8(bytes);
          output = r.text;
          if (!r.ok) warn = t.notUtf8;
        }
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }
  return (
    <TwoPane
      c={c}
      input={input}
      setInput={setInput}
      output={output}
      error={error}
      warn={warn}
      inputLabel={mode === "enc" ? (inHex ? t.hexBytes : t.text) : "Base32"}
      outputLabel={mode === "enc" ? "Base32" : outAs === "hex" ? t.hexBytes : t.text}
      placeholder={mode === "enc" ? t.placeholderText : "JBSWY3DPEE======"}
      ltr={mode === "enc" ? "out" : "both"}
      outName={mode === "enc" ? "base32.txt" : "decoded.txt"}
      note={t.totpNote}
      controls={
        <>
          <Field label={t.direction}>
            <Segmented
              value={mode}
              onChange={(m) => {
                if (!error && !inHex && outAs === "text") setInput(output);
                setMode(m);
              }}
              options={[
                { value: "enc", label: c.encode },
                { value: "dec", label: c.decode },
              ]}
              label={t.direction}
            />
          </Field>
          <Select
            label={t.alphabet}
            containerClassName="w-56"
            value={variant}
            onChange={(v) => setVariant(v as B32Variant)}
            options={[
              { value: "rfc4648", label: t.altStandard },
              { value: "hex", label: t.altHex },
              { value: "crockford", label: t.altCrockford },
            ]}
          />
          {mode === "enc" ? (
            <>
              <Check label={t.padding} v={pad && variant !== "crockford"} set={setPad} disabled={variant === "crockford"} />
              <Check label={t.lowercase} v={lower} set={setLower} />
              <Check label={t.inputIsHex} v={inHex} set={setInHex} />
            </>
          ) : (
            <Field label={t.outputAs}>
              <Segmented
                value={outAs}
                onChange={setOutAs}
                options={[
                  { value: "text", label: t.text },
                  { value: "hex", label: "Hex" },
                ]}
                label={t.outputAs}
              />
            </Field>
          )}
        </>
      }
    />
  );
}
