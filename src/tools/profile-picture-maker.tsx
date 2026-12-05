"use client";
import ImageEditor from "./_social/ImageEditor";
import type { ToolProps } from "./kit";

export default function ProfilePictureMaker({ t, c }: ToolProps) {
  return <ImageEditor t={t} c={c} presets={["av-400", "av-800", "av-1080"]} mode="avatar" custom bg={{ kind: "color", color1: "#e5e7eb", color2: "#9ca3af" }} prefix="profile-picture" />;
}
