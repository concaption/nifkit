"use client";
import type { ToolProps } from "./kit";
import PageImages from "./_pdf-2/PageImages";

export default function PdfToWebp({ t, c }: ToolProps) {
  return <PageImages t={t} c={c} type="image/webp" ext="webp" />;
}
