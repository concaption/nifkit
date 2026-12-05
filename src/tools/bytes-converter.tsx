"use client";
import type { ToolProps } from "./kit";
import { Converter } from "./_utilities/Converter";

export default function BytesConverter({ t, c }: ToolProps) {
  return <Converter groups={["data"]} t={t} c={c} initial="500" />;
}
