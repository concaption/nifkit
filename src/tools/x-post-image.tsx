"use client";
import ImageEditor from "./_social/ImageEditor";
import type { ToolProps } from "./kit";

export default function XPostImage({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={["x-post", "x-square", "x-portrait"]} starter={{ size: 11 }} prefix="x-post" />;
}
