"use client";
import { HashTool } from "./_hashes-crypto/HashTool";
import type { ToolProps } from "./kit";

export default function Adler32Generator(p: ToolProps) {
  return <HashTool {...p} variants={["adler32"]} sample="Wikipedia" checksum />;
}
