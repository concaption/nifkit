"use client";
import ByteCodec from "./_developer/ByteCodec";
import type { ToolProps } from "./kit";

export default function BinaryConverter(props: ToolProps) {
  return <ByteCodec {...props} radix={2} initialMode={"enc"} twoWay={true} prefixes={["0b"]} sample={"Hi"} />;
}
