"use client";
import ByteCodec from "./_developer/ByteCodec";
import type { ToolProps } from "./kit";

export default function HexEncoder(props: ToolProps) {
  return <ByteCodec {...props} radix={16} initialMode={"enc"} twoWay={false} prefixes={["0x", "\\x", "%"]} sample={"Hello, world"} />;
}
