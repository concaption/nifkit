"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function WhirlpoolGenerator(p: ToolProps) {
  return <HashTool {...p} variants={["whirlpool"]} />;
}
