"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { IndentSelect, type Indent } from "./_dev-format/controls";
import { engineError, taploFormat } from "./_dev-format/engines";
import { Check, MoreOptions, type ToolProps } from "./kit";

const SAMPLE = `[package]
name="my-app"
version   =  "0.3.1"
edition="2021"
authors=["Ada Lovelace <ada@example.com>","Grace Hopper"]
[dependencies]
tokio={version="1.38",features=["full"]}
serde = { version = "1", features = ["derive"] }
anyhow="1"
# HTTP client
reqwest={version="0.12",default-features=false,features=["json","rustls-tls"]}
[[bin]]
name="cli"
path="src/bin/cli.rs"
[profile.release]
lto=true
opt-level=3
`;

export default function TomlFormatter({ t, c }: ToolProps) {
  const [indent, setIndent] = useState<Indent>("2");
  const [sortKeys, setSortKeys] = useState(false);
  const [sortArrays, setSortArrays] = useState(false);
  const [align, setAlign] = useState(false);
  const [alignComments, setAlignComments] = useState(true);
  const [trailing, setTrailing] = useState(true);
  const [indentTables, setIndentTables] = useState(false);
  const [indentEntries, setIndentEntries] = useState(false);
  const [compactArrays, setCompactArrays] = useState(false);
  const [width, setWidth] = useState(80);
  const [blank, setBlank] = useState(2);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".toml,application/toml"
      sample={SAMPLE}
      outName="config.toml"
      deps={[indent, sortKeys, sortArrays, align, alignComments, trailing, indentTables, indentEntries, compactArrays, width, blank]}
      run={async (src) => {
        try {
          return await taploFormat(src, {
            indent_string: indent === "tab" ? "\t" : " ".repeat(Number(indent)),
            reorder_keys: sortKeys,
            reorder_arrays: sortArrays,
            reorder_inline_tables: sortKeys,
            align_entries: align,
            align_comments: alignComments,
            array_trailing_comma: trailing,
            array_auto_expand: true,
            array_auto_collapse: true,
            indent_tables: indentTables,
            indent_entries: indentEntries,
            compact_arrays: compactArrays,
            column_width: width,
            allowed_blank_lines: blank,
            trailing_newline: true,
          });
        } catch (e) {
          throw engineError(e);
        }
      }}
      controls={
        <div className="flex w-full flex-col gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <IndentSelect t={t} value={indent} onChange={setIndent} sizes={["2", "4", "tab"]} />
            <Check label={t.sortKeys} v={sortKeys} set={setSortKeys} />
            <Check label={t.alignEntries} v={align} set={setAlign} />
            <Check label={t.trailingComma} v={trailing} set={setTrailing} />
          </div>
          <MoreOptions c={c}>
            <NumberField label={t.printWidth} value={width} onChange={(n) => setWidth(n ?? 80)} min={20} max={240} className="w-36" />
            <NumberField label={t.blankLines} value={blank} onChange={(n) => setBlank(n ?? 2)} min={0} max={10} className="w-36" />
            <Check label={t.sortArrays} v={sortArrays} set={setSortArrays} />
            <Check label={t.alignComments} v={alignComments} set={setAlignComments} />
            <Check label={t.indentTables} v={indentTables} set={setIndentTables} />
            <Check label={t.indentEntries} v={indentEntries} set={setIndentEntries} />
            <Check label={t.compactArrays} v={compactArrays} set={setCompactArrays} />
          </MoreOptions>
        </div>
      }
      engine={t.engine}
    />
  );
}
