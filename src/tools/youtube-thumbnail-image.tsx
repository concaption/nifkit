"use client";
import ImageEditor from "./_social/ImageEditor";
import { FONT_STACKS } from "./_social/render";
import type { ToolProps } from "./kit";

export default function YouTubeThumbnailImage({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={["yt-thumb"]} starter={{ size: 17, font: FONT_STACKS[1].value, upper: true, outline: 6, maxWidth: 70, x: 0.4 }} prefix="youtube-thumbnail" />;
}
