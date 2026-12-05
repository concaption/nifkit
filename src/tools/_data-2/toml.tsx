"use client";
// Shared converter for the TOML tools: any of JSON / YAML / TOML in, any out.
// Reads t keys: indent, spaces, tab, minify, sortKeys, nulls, nullsDrop, nullsEmpty, rootKey, invalidJson, invalidYaml,
// invalidToml, wrappedRoot, nullsDropped, nullsEmptied, openFile, example.
import { useCallback, useState } from "react";
import yaml from "js-yaml";
import { parse as parseToml, stringify as stringifyToml } from "smol-toml";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, type Common } from "../kit";
import { indentOptions, jsonIndent, parseJson, prepareToml, sortKeysDeep, tomlPlain } from "./convert";
import { TextIO, type Result } from "./ui";

type Fmt = "json" | "yaml" | "toml";
type T = Record<string, string>;

const LABEL: Record<Fmt, string> = { json: "JSON", yaml: "YAML", toml: "TOML" };

export const TOML_SAMPLE = `# Example app config
title = "Nifkit"
version = "2.1.0"
debug = false
released = 2026-12-05

[server]
host = "0.0.0.0"
port = 8080
allowed = ["nifkit.com", "localhost"]

[database]
url = "postgres://localhost/app"
pool = { min = 2, max = 10 }

[[workers]]
name = "thumbnails"
threads = 4

[[workers]]
name = "emails"
threads = 1
`;

function read(from: Fmt, s: string, t: T): unknown {
  if (from === "json") return parseJson(s, t);
  if (from === "yaml") {
    try {
      return yaml.load(s);
    } catch (e) {
      throw new Error(`${t.invalidYaml}: ${e instanceof Error ? e.message.split("\n")[0] : ""}`);
    }
  }
  try {
    return tomlPlain(parseToml(s));
  } catch (e) {
    throw new Error(`${t.invalidToml}: ${e instanceof Error ? e.message.split("\n")[0] : ""}`);
  }
}

export function TomlConvert({ t, c, from, to, initial, accept }: { t: T; c: Common; from: Fmt; to: Fmt; initial: string; accept: string }) {
  const [indent, setIndent] = useState("2");
  const [sort, setSort] = useState(false);
  const [nulls, setNulls] = useState<"drop" | "empty">("drop");
  const [rootKey, setRootKey] = useState("items");
  const transform = useCallback(
    (s: string): Result => {
      let v = read(from, s, t);
      if (sort) v = sortKeysDeep(v);
      if (to === "json") return JSON.stringify(v, null, jsonIndent(indent));
      if (to === "yaml") return yaml.dump(v, { indent: indent === "4" ? 4 : 2, lineWidth: -1, noRefs: true });
      const p = prepareToml(v, nulls, rootKey.trim(), t);
      return { text: stringifyToml(p.value) + "\n", notes: p.notes };
    },
    [from, to, t, sort, indent, nulls, rootKey],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={initial}
      accept={accept}
      inputLabel={LABEL[from]}
      outputLabel={LABEL[to]}
      outName={(b) => `${b ?? (to === "toml" ? "config" : "data")}.${to === "yaml" ? "yaml" : to}`}
      transform={transform}
      controls={
        <>
          {to === "json" && <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={indentOptions(t)} />}
          {to === "yaml" && <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={[{ value: "2", label: `2 ${t.spaces}` }, { value: "4", label: `4 ${t.spaces}` }]} />}
          {to === "toml" && (
            <Select
              label={t.nulls}
              size="sm"
              containerClassName="w-56"
              value={nulls}
              onChange={(v) => setNulls(v as typeof nulls)}
              options={[
                { value: "drop", label: t.nullsDrop },
                { value: "empty", label: t.nullsEmpty },
              ]}
            />
          )}
          <Check label={t.sortKeys} v={sort} set={setSort} />
          {to === "toml" && (
            <MoreOptions c={c} className="w-full">
              <div className="w-44">
                <Input label={t.rootKey} value={rootKey} onChange={(e) => setRootKey(e.target.value)} dir="ltr" />
              </div>
            </MoreOptions>
          )}
        </>
      }
    />
  );
}
