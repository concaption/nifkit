"use client";
import { useState } from "react";
import { Check, type ToolProps } from "./kit";
import { DiffTool } from "./_text/DiffTool";
import { eachLine } from "./_text/md";

/** Markdown source reduced to its words, so pure formatting changes do not count. */
function plain(src: string) {
  const out: string[] = [];
  eachLine(src, (line, _i, inCode) => {
    if (inCode) {
      if (!/^\s{0,3}(`{3,}|~{3,})/.test(line)) out.push(line);
      return;
    }
    out.push(
      line
        .replace(/^\s{0,3}#{1,6}\s+/, "")
        .replace(/\s+#+\s*$/, "")
        .replace(/^\s*>\s?/, "")
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, "")
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
        .replace(/(\*\*|__)(.+?)\1/g, "$2")
        .replace(/(\*|_)(.+?)\1/g, "$2")
        .replace(/~~(.+?)~~/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/^\s*([-*_]\s*){3,}$/, "")
        .replace(/^\s{0,3}(=+|-+)\s*$/, "")
        .replace(/\s+/g, " ")
        .trim(),
    );
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export default function MarkdownDiff({ t, c }: ToolProps) {
  const [textOnly, setTextOnly] = useState(false);
  return (
    <DiffTool
      t={t}
      c={c}
      accept=".md,.markdown,.mdx,.txt,text/*"
      fileExt="md"
      prepare={textOnly ? plain : undefined}
      extraControls={<Check label={t.textOnly} v={textOnly} set={setTextOnly} />}
      initialA={"# Release notes\n\n- Added **dark mode**\n- Fixed login bug\n\nSee [docs](https://example.com/docs)."}
      initialB={"# Release notes\n\n* Added *dark mode*\n* Fixed the login bug\n* New export menu\n\nSee [the docs](https://example.com/docs)."}
    />
  );
}
