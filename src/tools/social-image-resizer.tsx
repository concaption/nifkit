"use client";
import ImageEditor from "./_social/ImageEditor";
import { ALL_PLATFORM } from "./_social/presets";
import type { ToolProps } from "./kit";

export default function SocialImageResizer({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={ALL_PLATFORM} mode="resize" custom prefix="resized" />;
}
