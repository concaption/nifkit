"use client";
import type { ToolProps } from "./kit";
import Converter from "./_image-2/Converter";

export default function PngToJpg(p: ToolProps) {
  return <Converter {...p} from="image/png" to="image/jpeg" note={p.t.note} />;
}
