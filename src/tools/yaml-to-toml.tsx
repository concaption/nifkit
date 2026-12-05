"use client";
import { type ToolProps } from "./kit";
import { TomlConvert } from "./_data-2/toml";

const YAML_S = `title: Nifkit
debug: false
server:
  host: 0.0.0.0
  port: 8080
  allowed:
    - nifkit.com
    - localhost
database:
  url: postgres://localhost/app
  pool: { min: 2, max: 10 }
workers:
  - name: thumbnails
    threads: 4
  - name: emails
    threads: 1
`;

export default function YamlToToml({ t, c }: ToolProps) {
  return <TomlConvert t={t} c={c} from="yaml" to="toml" initial={YAML_S} accept=".yaml,.yml,text/yaml,text/plain" />;
}
