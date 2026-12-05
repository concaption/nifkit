"use client";
import type { ToolProps } from "./kit";
import Converter from "./_image-2/Converter";

export default function JpgToWebp(p: ToolProps) {
  return <Converter {...p} from="image/jpeg" to="image/webp" note={p.t.note} />;
}
