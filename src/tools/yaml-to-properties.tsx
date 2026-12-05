"use client";
import { useCallback, useState } from "react";
import yaml from "js-yaml";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { flatten, isObj } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { propEscape } from "./_data-3/config";

const SAMPLE = `spring:
  application:
    name: orders-service
  datasource:
    url: jdbc:postgresql://localhost:5432/orders
    username: app
    hikari:
      maximum-pool-size: 10
server:
  port: 8080
app:
  cors:
    allowed-origins:
      - https://nifkit.com
      - http://localhost:3000
  greeting: "Café: open every day"
---
spring:
  config:
    activate:
      on-profile: dev
server:
  port: 8081
`;

export default function YamlToProperties({ t, c }: ToolProps) {
  const [arrays, setArrays] = useState<"bracket" | "dot" | "comma">("bracket");
  const [sep, setSep] = useState("=");
  const [ascii, setAscii] = useState(false);
  const [sort, setSort] = useState(false);
  const [spaces, setSpaces] = useState(false);
  const transform = useCallback(
    (s: string) => {
      let docs: unknown[];
      try {
        docs = yaml.loadAll(s).filter((d) => d !== null && d !== undefined);
      } catch (e) {
        throw new Error(`${t.invalidYaml}: ${e instanceof Error ? e.message.split("\n")[0] : ""}`);
      }
      const eq = spaces ? ` ${sep} ` : sep;
      const blocks = docs.map((d) => {
        if (!isObj(d)) throw new Error(t.needMap);
        const prep = arrays === "comma" ? mapArrays(d) : d;
        let entries = Object.entries(flatten(prep, ".", arrays === "comma" ? "keep" : arrays));
        if (sort) entries = entries.sort((a, b) => a[0].localeCompare(b[0]));
        return entries
          .map(([k, v]) => {
            const val = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : Array.isArray(v) || isObj(v) ? (Array.isArray(v) && !v.length ? "" : JSON.stringify(v)) : String(v);
            return `${propEscape(k, true, ascii)}${eq}${propEscape(val, false, ascii)}`;
          })
          .join("\n");
      });
      return blocks.join("\n#---\n") + (blocks.length ? "\n" : "");
    },
    [t, arrays, sep, ascii, sort, spaces],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".yaml,.yml,text/yaml,text/plain"
      inputLabel="YAML"
      outputLabel=".properties"
      outName={(b) => `${b ?? "application"}.properties`}
      transform={transform}
      controls={
        <>
          <Select
            label={t.arrays}
            size="sm"
            containerClassName="w-60"
            value={arrays}
            onChange={(v) => setArrays(v as typeof arrays)}
            options={[
              { value: "bracket", label: t.arraysBracket },
              { value: "dot", label: t.arraysDot },
              { value: "comma", label: t.arraysComma },
            ]}
          />
          <Select
            label={t.sep}
            size="sm"
            containerClassName="w-36"
            value={sep}
            onChange={setSep}
            options={[
              { value: "=", label: "key=value" },
              { value: ":", label: "key:value" },
            ]}
          />
          <Check label={t.ascii} v={ascii} set={setAscii} />
          <MoreOptions c={c} className="w-full">
            <Check label={t.spaces} v={spaces} set={setSpaces} />
            <Check label={t.sortKeys} v={sort} set={setSort} />
          </MoreOptions>
        </>
      }
    />
  );
}

/** Arrays of scalars become comma-separated strings (Spring reads these as lists). */
function mapArrays(v: unknown): Record<string, unknown> {
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.every((y) => y === null || typeof y !== "object") ? x.map((y) => String(y ?? "")).join(",") : x.map(walk);
    if (isObj(x)) return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y)]));
    return x;
  };
  return walk(v) as Record<string, unknown>;
}
