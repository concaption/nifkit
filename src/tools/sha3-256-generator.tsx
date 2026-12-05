"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function Sha3_256Generator(p: ToolProps) {
  return <HashTool {...p} variants={["sha3-256", "keccak-256"]} />;
}
