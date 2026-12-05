"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function Ripemd160Generator(p: ToolProps) {
  return <HashTool {...p} variants={["ripemd160"]} />;
}
