"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function Sha512_256Generator(p: ToolProps) {
  return <HashTool {...p} variants={["sha512-256"]} />;
}
