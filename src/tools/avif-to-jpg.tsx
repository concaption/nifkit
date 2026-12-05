"use client";
import type { ToolProps } from "./kit";
import Converter from "./_image-2/Converter";

export default function AvifToJpg(p: ToolProps) {
  return <Converter {...p} from="image/avif" to="image/jpeg" note={p.t.note} />;
}
