"use client";
import { Compressor } from "./_encode/Compressor";
import { type ToolProps } from "./kit";

export default function GzipCompressDecompress({ t, c }: ToolProps) {
  return <Compressor t={t} c={c} formats={[{ value: "gzip", label: "gzip" }]} ext={{ gzip: ".gz", deflate: ".zz", "deflate-raw": ".deflate" }} />;
}
