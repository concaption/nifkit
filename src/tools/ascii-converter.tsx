"use client";
import ByteCodec from "./_developer/ByteCodec";
import type { ToolProps } from "./kit";

export default function AsciiConverter(props: ToolProps) {
  return <ByteCodec {...props} radix={10} initialMode={"enc"} twoWay={true} prefixes={[]} sample={"ABC abc"} />;
}
