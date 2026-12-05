"use client";
import ImageEditor from "./_social/ImageEditor";
import type { ToolProps } from "./kit";

export default function LinkedInBannerImage({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={["li-banner", "li-company"]} starter={{ size: 16, x: 0.62 }} prefix="linkedin-banner" />;
}
