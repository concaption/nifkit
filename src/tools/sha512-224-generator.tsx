"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function Sha512_224Generator(p: ToolProps) {
  return <HashTool {...p} variants={["sha512-224"]} />;
}
