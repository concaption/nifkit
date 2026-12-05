"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Codec } from "./_encode/Codec";
import { decodeEncodedWords, decodeWith, encodeWords, qpDecodeBytes, qpEncode } from "./_encode/qp";
import { Check, fmt, type ToolProps } from "./kit";

const CHARSETS = ["utf-8", "iso-8859-1", "iso-8859-2", "iso-8859-15", "windows-1250", "windows-1251", "windows-1252", "koi8-r", "shift_jis", "euc-jp", "iso-2022-jp", "gb18030", "big5", "euc-kr"];

type EncKind = "body" | "Q" | "B";

export default function QuotedPrintableDecoder({ t, c }: ToolProps) {
  const [charset, setCharset] = useState("utf-8");
  const [words, setWords] = useState(true);
  const [kind, setKind] = useState<EncKind>("body");
  const [width, setWidth] = useState(76);
  const [binary, setBinary] = useState(false);
  return (
    <Codec
      t={t}
      c={c}
      ltr={false}
      initialMode="dec"
      samples={{
        dec: "Subject: =?UTF-8?Q?Gr=C3=BC=C3=9Fe_aus_M=C3=BCnchen?=\n\nHallo Anna,=0A\nder Preis betr=C3=A4gt 5=E2=82=AC pro St=C3=BCck. Die Lieferung erfolgt inner=\nhalb von drei Werktagen.\n\nViele Gr=C3=BC=C3=9Fe",
        enc: "Grüße aus München! The price is 5€ = a bargain.",
      }}
      deps={[charset, words, kind, width, binary]}
      outName={(m) => (m === "enc" ? "encoded.txt" : "decoded.txt")}
      transform={(s, mode) => {
        if (mode === "enc") return kind === "body" ? qpEncode(s, { width, binary }) : encodeWords(s, kind);
        let src = s;
        let count = 0;
        if (words) {
          const r = decodeEncodedWords(src);
          src = r.text;
          count = r.count;
        }
        const { bytes, badEscapes } = qpDecodeBytes(src);
        const out = decodeWith(bytes, charset);
        return {
          out,
          warn: badEscapes ? fmt(t.badEscapes, { n: badEscapes }) : out.includes("�") ? t.wrongCharset : null,
          note: count ? fmt(t.wordsDecoded, { n: count }) : null,
        };
      }}
      controls={(mode) =>
        mode === "dec" ? (
          <>
            <Select label={t.charset} containerClassName="w-44" value={charset} onChange={setCharset} options={CHARSETS.map((v) => ({ value: v, label: v.toUpperCase() }))} searchable />
            <Check label={t.decodeWords} v={words} set={setWords} />
          </>
        ) : (
          <>
            <Select
              label={t.encodeAs}
              containerClassName="w-60"
              value={kind}
              onChange={(v) => setKind(v as EncKind)}
              options={[
                { value: "body", label: t.kindBody },
                { value: "Q", label: t.kindQ },
                { value: "B", label: t.kindB },
              ]}
            />
            {kind === "body" && <NumberField label={t.lineLength} value={width} onChange={(n) => setWidth(n ?? 76)} min={20} max={998} className="w-36" />}
            {kind === "body" && <Check label={t.binary} v={binary} set={setBinary} />}
            <p className="text-sm text-text-tertiary">{t.utf8Note}</p>
          </>
        )
      }
    />
  );
}
