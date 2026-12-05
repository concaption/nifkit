"use client";
import StyleList from "./_social/StyleList";
import type { ToolProps } from "./kit";

export default function UpsideDownText({ t, c }: ToolProps) {
  return <StyleList t={t} c={c} styles={["upsideDown", "reversed"]} />;
}
