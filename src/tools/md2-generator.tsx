"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function Md2Generator(p: ToolProps) {
  return <HashTool {...p} variants={["md2"]} />;
}
