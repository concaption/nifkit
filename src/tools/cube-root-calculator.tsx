"use client";
import type { ToolProps } from "./kit";
import RootTool from "./_tk-math/RootTool";

export default function CubeRootCalculator(props: ToolProps) {
  return <RootTool {...props} index={3} />;
}
