"use client";
import Extractor from "./_social/Extractor";
import { findHashtags } from "./_social/text";
import type { ToolProps } from "./kit";

export default function ExtractHashtags({ t, c }: ToolProps) {
  return <Extractor t={t} c={c} find={findHashtags} symbol="#" file="hashtags.txt" />;
}
