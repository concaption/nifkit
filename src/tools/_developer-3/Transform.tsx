"use client";
// Thin wrapper over the kit's TextTransform (which now has Open file / drop, the sample button and `summary`),
// kept so this pack's call sites can keep passing `t`. New code: use TextTransform from "../kit" directly.
import type { ComponentProps } from "react";
import { TextTransform } from "../kit";

export function Transform({ t, initial = "", ...rest }: Omit<ComponentProps<typeof TextTransform>, "openLabel" | "exampleLabel"> & { t: Record<string, string> }) {
  return <TextTransform {...rest} initial={initial} openLabel={t.openFile} exampleLabel={t.example} />;
}
