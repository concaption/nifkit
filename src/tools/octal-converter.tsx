"use client";
import ByteCodec from "./_developer/ByteCodec";
import type { ToolProps } from "./kit";

export default function OctalConverter(props: ToolProps) {
  return <ByteCodec {...props} radix={8} initialMode={"enc"} twoWay={true} prefixes={["0o", "\\"]} sample={"Hello"} />;
}
