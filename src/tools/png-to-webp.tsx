"use client";
import type { ToolProps } from "./kit";
import Converter from "./_image-2/Converter";

export default function PngToWebp(p: ToolProps) {
  return <Converter {...p} from="image/png" to="image/webp" note={p.t.note} />;
}
