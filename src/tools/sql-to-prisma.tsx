"use client";
import { useState } from "react";
import { Check, type ToolProps } from "./kit";
import { parseSqlInput } from "./_codegen/common";
import { SQL_SAMPLE } from "./_codegen/sql";
import { renderPrisma, type PrismaOptions } from "./_codegen/sqlgen";
import { CodeIO, SelectOpt } from "./_codegen/ui";

export default function SqlToPrisma({ t, c }: ToolProps) {
  const [provider, setProvider] = useState<PrismaOptions["provider"]>("postgresql");
  const [camelFields, setCamelFields] = useState(true);
  const [singular, setSingular] = useState(true);
  const [nativeTypes, setNativeTypes] = useState(true);
  const [relations, setRelations] = useState(true);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SQL_SAMPLE}
      accept=".sql,application/sql,text/plain"
      inputLabel="SQL"
      outputLabel="schema.prisma"
      outName={() => "schema.prisma"}
      deps={[provider, camelFields, singular, nativeTypes, relations]}
      transform={(s) => renderPrisma(parseSqlInput(s, t), { provider, camelFields, singular, nativeTypes, relations })}
      controls={
        <>
          <SelectOpt label={t.provider} value={provider} onChange={setProvider} options={[{ value: "postgresql", label: "PostgreSQL" }, { value: "mysql", label: "MySQL" }, { value: "sqlite", label: "SQLite" }, { value: "sqlserver", label: "SQL Server" }]} className="w-40" />
          <Check label={t.camelFields} v={camelFields} set={setCamelFields} />
          <Check label={t.singular} v={singular} set={setSingular} />
          <Check label={t.nativeTypes} v={nativeTypes} set={setNativeTypes} />
          <Check label={t.relations} v={relations} set={setRelations} />
        </>
      }
    />
  );
}
