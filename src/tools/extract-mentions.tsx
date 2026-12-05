"use client";
import Extractor from "./_social/Extractor";
import { findMentions } from "./_social/text";
import type { ToolProps } from "./kit";

// "extra" = drop the @instance.domain part of Mastodon-style handles
const stripDomain = (x: string, on: boolean) => (on ? x.replace(/@.*$/, "") : x);

export default function ExtractMentions({ t, c }: ToolProps) {
  return <Extractor t={t} c={c} find={findMentions} symbol="@" file="mentions.txt" extra={stripDomain} />;
}
