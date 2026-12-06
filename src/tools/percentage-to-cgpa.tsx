"use client";
import type { ToolProps } from "./kit";
import ScoreConvert from "./_tk-study/ScoreConvert";

export default function PercentageToCgpa(props: ToolProps) {
  return <ScoreConvert {...props} dir="pct2cgpa" />;
}
