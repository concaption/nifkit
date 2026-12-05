"use client";
import type { ToolProps } from "./kit";
import Converter from "./_image-2/Converter";

export default function WebpToJpg(p: ToolProps) {
  return <Converter {...p} from="image/webp" to="image/jpeg" note={p.t.note} />;
}
