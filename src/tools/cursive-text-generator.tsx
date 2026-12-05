"use client";
import StyleList from "./_social/StyleList";
import type { ToolProps } from "./kit";

export default function CursiveTextGenerator({ t, c }: ToolProps) {
  return <StyleList t={t} c={c} styles={["script", "boldScript", "italic", "boldItalic", "fraktur", "boldFraktur"]} />;
}
