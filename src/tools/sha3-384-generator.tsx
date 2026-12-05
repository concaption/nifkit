"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function Sha3_384Generator(p: ToolProps) {
  return <HashTool {...p} variants={["sha3-384", "keccak-384"]} />;
}
