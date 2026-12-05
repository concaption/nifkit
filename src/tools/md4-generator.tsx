"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function Md4Generator(p: ToolProps) {
  return <HashTool {...p} variants={["md4", "ntlm"]} />;
}
