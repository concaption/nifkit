"use client";
import type { ToolProps } from "./kit";
import Converter from "./_image-2/Converter";

export default function GifToPng(p: ToolProps) {
  return <Converter {...p} from="image/gif" to="image/png" note={p.t.note} />;
}
