"use client";
// Typing speed test. All logic lives in _typing/TypingTest.tsx.
import TypingTest from "./_typing/TypingTest";
import type { ToolProps } from "./kit";

export default function Tool(props: ToolProps) {
  return <TypingTest {...props} />;
}
