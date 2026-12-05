"use client";
import { useCallback, useState } from "react";
import yaml from "js-yaml";
import { Select } from "@/components/ui/Select";
import { Check, fmt, type ToolProps } from "./kit";
import { coerce, sortKeysDeep, unflatten } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { parseProperties } from "./_data-3/config";

const SAMPLE = `# Spring Boot application.properties
spring.application.name=orders-service
server.port=8080
server.servlet.context-path=/api

spring.datasource.url=jdbc:postgresql://localhost:5432/orders
spring.datasource.username=app
spring.datasource.hikari.maximum-pool-size=10

spring.jpa.show-sql=false
logging.level.root=INFO
logging.level.com.example.orders=DEBUG

app.cors.allowed-origins[0]=https://nifkit.com
app.cors.allowed-origins[1]=http://localhost:3000
app.greeting=Caf\\u00e9 open \\
  every day`;

export default function PropertiesToYaml({ t, c }: ToolProps) {
  const [indent, setIndent] = useState("2");
  const [types, setTypes] = useState(true);
  const [sort, setSort] = useState(false);
  const transform = useCallback(
    (s: string) => {
      const p = parseProperties(s);
      const u = unflatten(p.entries.map(([k, v]) => [k, types ? coerce(v) : v]), ".", true);
      const notes = [...p.issues.map((i) => fmt(t.badLine, { line: i.line, text: i.msg })), ...u.conflicts.map((k) => fmt(t.conflict, { key: k }))];
      const v = sort ? sortKeysDeep(u.value) : u.value;
      return { text: Object.keys(u.value).length ? yaml.dump(v, { indent: +indent, lineWidth: -1, noRefs: true }) : "", notes };
    },
    [indent, types, sort, t],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".properties,.txt,text/plain"
      inputLabel=".properties"
      outputLabel="YAML"
      outName={(b) => `${b ?? "application"}.yml`}
      transform={transform}
      controls={
        <>
          <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={[{ value: "2", label: `2 ${t.spaces}` }, { value: "4", label: `4 ${t.spaces}` }]} />
          <Check label={t.types} v={types} set={setTypes} />
          <Check label={t.sortKeys} v={sort} set={setSort} />
        </>
      }
    />
  );
}
