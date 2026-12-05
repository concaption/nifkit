"use client";
import { useState } from "react";
import { Codec } from "./_encode/Codec";
import { ByteFormatSelect, type ByteFormat } from "./_encode/formats";
import { fromBase64, readInput, showBytes, toBase64 } from "./_encode/bytes";
import { Check, fmt, type ToolProps } from "./kit";

export default function Base64UrlEncodeDecode({ t, c }: ToolProps) {
  const [inAs, setInAs] = useState<ByteFormat>("text");
  const [outAs, setOutAs] = useState<ByteFormat>("text");
  const [pad, setPad] = useState(false);
  return (
    <Codec
      t={t}
      c={c}
      samples={{ enc: "user=ada&scope=read write&next=/docs?page=2", dec: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9" }}
      deps={[inAs, outAs, pad]}
      outName={(m) => (m === "enc" ? "base64url.txt" : "decoded.txt")}
      transform={(s, mode) => {
        if (mode === "enc") {
          const b = readInput(inAs === "text" ? s : s.trim(), inAs);
          const out = toBase64(b, true, pad);
          return { out, note: fmt(t.encNote, { bytes: b.length, chars: out.length }) };
        }
        const clean = s.trim();
        const std = /[+/]/.test(clean);
        const b = fromBase64(clean);
        const r = showBytes(b, outAs);
        return {
          out: r.out,
          warn: r.fellBack ? t.notText : std ? t.standardInput : null,
          note: fmt(t.decNote, { bytes: b.length }),
        };
      }}
      controls={(mode) =>
        mode === "enc" ? (
          <>
            <ByteFormatSelect t={t} label={t.inputAs} value={inAs} onChange={setInAs} base64 />
            <Check label={t.padding} v={pad} set={setPad} />
          </>
        ) : (
          <>
            <ByteFormatSelect t={t} label={t.outputAs} value={outAs} onChange={setOutAs} base64 />
            <p className="text-sm text-text-tertiary">{t.decodeHint}</p>
          </>
        )
      }
    />
  );
}
