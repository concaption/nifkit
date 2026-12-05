"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function Sha3_512Generator(p: ToolProps) {
  return <HashTool {...p} variants={["sha3-512", "keccak-512"]} />;
}
