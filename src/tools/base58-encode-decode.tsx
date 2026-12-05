"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Codec } from "./_encode/Codec";
import { ByteFormatSelect, type ByteFormat } from "./_encode/formats";
import { B58_ALPHABETS, base58Decode, base58Encode, checkDecode, checkEncode, type B58Alphabet } from "./_encode/base-n";
import { readInput, showBytes, toHex } from "./_encode/bytes";
import { Check, fmt, type ToolProps } from "./kit";

export default function Base58EncodeDecode({ t, c }: ToolProps) {
  const [alphabet, setAlphabet] = useState<B58Alphabet>("bitcoin");
  const [inAs, setInAs] = useState<ByteFormat>("text");
  const [outAs, setOutAs] = useState<ByteFormat>("text");
  const [check, setCheck] = useState(false);
  const alpha = B58_ALPHABETS[alphabet];
  const alphaSelect = (
    <Select
      label={t.alphabet}
      containerClassName="w-44"
      value={alphabet}
      onChange={(v) => setAlphabet(v as B58Alphabet)}
      options={[
        { value: "bitcoin", label: t.alphaBitcoin },
        { value: "flickr", label: "Flickr" },
        { value: "ripple", label: "Ripple (XRP)" },
      ]}
    />
  );
  return (
    <Codec
      t={t}
      c={c}
      samples={{ enc: "Hello World!", dec: "2NEpo7TZRRrLZSi2U" }}
      deps={[alphabet, inAs, outAs, check]}
      outName={(m) => (m === "enc" ? "base58.txt" : "decoded.txt")}
      transform={async (s, mode) => {
        if (mode === "enc") {
          const b = readInput(inAs === "text" ? s : s.trim(), inAs);
          const out = check ? await checkEncode(b, alpha) : base58Encode(b, alpha);
          return { out, note: fmt(t.encNote, { bytes: b.length, chars: out.length }) };
        }
        if (check) {
          const r = await checkDecode(s.trim(), alpha);
          const shown = showBytes(r.payload, outAs);
          return {
            out: shown.out,
            warn: r.ok ? (shown.fellBack ? t.notText : null) : t.badChecksum,
            note: r.ok ? fmt(t.checkOk, { version: toHex(r.payload.subarray(0, 1)), bytes: r.payload.length }) : null,
          };
        }
        const b = base58Decode(s.trim(), alpha);
        const shown = showBytes(b, outAs);
        return { out: shown.out, warn: shown.fellBack ? t.notText : null, note: fmt(t.decNote, { bytes: b.length }) };
      }}
      controls={(mode) => (
        <>
          {alphaSelect}
          {mode === "enc" ? <ByteFormatSelect t={t} label={t.inputAs} value={inAs} onChange={setInAs} base64 /> : <ByteFormatSelect t={t} label={t.outputAs} value={outAs} onChange={setOutAs} base64 />}
          <Check label={t.check} v={check} set={setCheck} />
        </>
      )}
    />
  );
}
