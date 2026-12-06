"use client";
import type { ToolProps } from "./kit";
import ScoreConvert from "./_tk-study/ScoreConvert";

export default function CgpaToPercentage(props: ToolProps) {
  return <ScoreConvert {...props} dir="cgpa2pct" />;
}
