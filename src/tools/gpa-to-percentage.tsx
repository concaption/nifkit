"use client";
import type { ToolProps } from "./kit";
import ScoreConvert from "./_tk-study/ScoreConvert";

export default function GpaToPercentage(props: ToolProps) {
  return <ScoreConvert {...props} dir="gpa2pct" />;
}
