"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseSqlInput } from "./_codegen/common";
import { SQL_SAMPLE } from "./_codegen/sql";
import { renderGoFromSql, type GoSqlOptions } from "./_codegen/sqlgen";
import { CodeIO, TextOpt } from "./_codegen/ui";

export default function SqlToGoStruct({ t, c }: ToolProps) {
  const [pkg, setPkg] = useState("models");
  const [json, setJson] = useState(true);
  const [jsonCase, setJsonCase] = useState<GoSqlOptions["jsonCase"]>("keep");
  const [gorm, setGorm] = useState(false);
  const [nulls, setNulls] = useState<GoSqlOptions["nulls"]>("pointer");
  const [singular, setSingular] = useState(true);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SQL_SAMPLE}
      accept=".sql,application/sql,text/plain"
      inputLabel="SQL"
      outputLabel="Go"
      outName={(b) => `${b ?? "models"}.go`}
      deps={[pkg, json, jsonCase, gorm, nulls, singular]}
      transform={(s) => renderGoFromSql(parseSqlInput(s, t), { pkg, json, jsonCase, gorm, nulls, singular })}
      controls={
        <>
          <TextOpt label={t.pkg} value={pkg} onChange={setPkg} className="w-32" />
          <Segmented label={t.nulls} showLabel value={nulls} onChange={setNulls} options={[{ value: "pointer", label: "*T" }, { value: "sql", label: "sql.NullT" }]} />
          <Check label={t.json} v={json} set={setJson} />
          {json && <Segmented label={t.jsonCase} value={jsonCase} onChange={setJsonCase} options={[{ value: "keep", label: "snake_case" }, { value: "camel", label: "camelCase" }]} />}
          <Check label={t.gorm} v={gorm} set={setGorm} />
          <Check label={t.singular} v={singular} set={setSingular} />
        </>
      }
    />
  );
}
