"use client";
import { type ToolProps } from "./kit";
import { TOML_SAMPLE, TomlConvert } from "./_data-2/toml";

export default function TomlToYaml({ t, c }: ToolProps) {
  return <TomlConvert t={t} c={c} from="toml" to="yaml" initial={TOML_SAMPLE} accept=".toml,text/plain" />;
}
