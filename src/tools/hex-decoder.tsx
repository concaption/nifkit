"use client";
import ByteCodec from "./_developer/ByteCodec";
import type { ToolProps } from "./kit";

export default function HexDecoder(props: ToolProps) {
  return <ByteCodec {...props} radix={16} initialMode={"dec"} twoWay={false} prefixes={["0x", "\\x", "%"]} sample={"48 65 6c 6c 6f 2c 20 77 6f 72 6c 64"} />;
}
