"use client";
import type { ToolProps } from "./kit";
import PageImages from "./_pdf-2/PageImages";

export default function PdfToPng({ t, c }: ToolProps) {
  return <PageImages t={t} c={c} type="image/png" ext="png" />;
}
