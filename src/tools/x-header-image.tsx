"use client";
import ImageEditor from "./_social/ImageEditor";
import type { ToolProps } from "./kit";

export default function XHeaderImage({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={["x-header"]} starter={{ size: 14, x: 0.6 }} prefix="x-header" />;
}
