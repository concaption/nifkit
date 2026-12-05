"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Codec } from "./_encode/Codec";
import { ByteFormatSelect, type ByteFormat } from "./_encode/formats";
import { a85Decode, a85Encode, type A85Variant } from "./_encode/base-n";
import { readInput, showBytes } from "./_encode/bytes";
import { Check, fmt, type ToolProps } from "./kit";

export default function Ascii85EncodeDecode({ t, c }: ToolProps) {
  const [variant, setVariant] = useState<A85Variant>("adobe");
  const [inAs, setInAs] = useState<ByteFormat>("text");
  const [outAs, setOutAs] = useState<ByteFormat>("text");
  const [wrap, setWrap] = useState(false);
  const [width, setWidth] = useState(76);
  const [padZ85, setPadZ85] = useState(true);
  const variantSelect = (
    <Select
      label={t.variant}
      containerClassName="w-56"
      value={variant}
      onChange={(v) => setVariant(v as A85Variant)}
      options={[
        { value: "adobe", label: t.vAdobe },
        { value: "plain", label: t.vPlain },
        { value: "btoa", label: t.vBtoa },
        { value: "z85", label: t.vZ85 },
      ]}
    />
  );
  return (
    <Codec
      t={t}
      c={c}
      samples={{ enc: "Man is distinguished, not only by his reason.", dec: "<~9jqo^BlbD-BleB1DJ+*+F(f,q/0JhKF<GL>Cj@.4Gp$d7F!,L7@<6@)/0JDEF<G%<+EV:2F!,O~>" }}
      deps={[variant, inAs, outAs, wrap, width, padZ85]}
      outName={(m) => (m === "enc" ? "ascii85.txt" : "decoded.txt")}
      transform={(s, mode) => {
        if (mode === "enc") {
          let b = readInput(inAs === "text" ? s : s.trim(), inAs);
          let padded = 0;
          if (variant === "z85" && padZ85 && b.length % 4) {
            padded = 4 - (b.length % 4);
            const p = new Uint8Array(b.length + padded);
            p.set(b);
            b = p;
          }
          const out = a85Encode(b, variant, wrap ? width : 0);
          return { out, note: padded ? fmt(t.padded, { n: padded }) : fmt(t.encNote, { bytes: b.length, chars: out.length }) };
        }
        const b = a85Decode(s, variant);
        const shown = showBytes(b, outAs);
        return { out: shown.out, warn: shown.fellBack ? t.notText : null, note: fmt(t.decNote, { bytes: b.length }) };
      }}
      controls={(mode) => (
        <>
          {variantSelect}
          {mode === "enc" ? (
            <>
              <ByteFormatSelect t={t} label={t.inputAs} value={inAs} onChange={setInAs} base64 />
              {variant === "z85" && <Check label={t.padZ85} v={padZ85} set={setPadZ85} />}
              <Check label={t.wrap} v={wrap} set={setWrap} />
              {wrap && <NumberField label={t.lineLength} value={width} onChange={(n) => setWidth(n ?? 76)} min={10} max={1000} className="w-32" />}
            </>
          ) : (
            <ByteFormatSelect t={t} label={t.outputAs} value={outAs} onChange={setOutAs} base64 />
          )}
        </>
      )}
    />
  );
}
