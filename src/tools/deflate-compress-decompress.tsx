"use client";
import { Compressor } from "./_encode/Compressor";
import { type ToolProps } from "./kit";

export default function DeflateCompressDecompress({ t, c }: ToolProps) {
  return (
    <Compressor
      t={t}
      c={c}
      formats={[
        { value: "deflate", label: t.fmtZlib },
        { value: "deflate-raw", label: t.fmtRaw },
      ]}
      ext={{ gzip: ".gz", deflate: ".zz", "deflate-raw": ".deflate" }}
    />
  );
}
