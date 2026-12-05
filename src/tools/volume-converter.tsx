"use client";
import type { ToolProps } from "./kit";
import { Converter } from "./_utilities/Converter";

export default function VolumeConverter({ t, c }: ToolProps) {
  return <Converter groups={["volume"]} t={t} c={c} initial="1" />;
}
