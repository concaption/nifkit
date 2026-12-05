"use client";
import ImageEditor from "./_social/ImageEditor";
import { ALL_PLATFORM } from "./_social/presets";
import type { ToolProps } from "./kit";

export default function SocialImageMaker({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={ALL_PLATFORM} custom starter={{ size: 9 }} prefix="social-image" />;
}
