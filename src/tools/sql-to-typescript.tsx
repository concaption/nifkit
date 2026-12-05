"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseSqlInput } from "./_codegen/common";
import { SQL_SAMPLE } from "./_codegen/sql";
import { renderTsFromSql, type TsSqlOptions } from "./_codegen/sqlgen";
import { CodeIO, SelectOpt } from "./_codegen/ui";

export default function SqlToTypescript({ t, c }: ToolProps) {
  const [style, setStyle] = useState<TsSqlOptions["style"]>("interface");
  const [naming, setNaming] = useState<TsSqlOptions["naming"]>("keep");
  const [dates, setDates] = useState<TsSqlOptions["dates"]>("Date");
  const [bigint, setBigint] = useState<TsSqlOptions["bigint"]>("number");
  const [decimal, setDecimal] = useState<TsSqlOptions["decimal"]>("string");
  const [nullStyle, setNullStyle] = useState<TsSqlOptions["nullStyle"]>("null");
  const [insertTypes, setInsertTypes] = useState(false);
  const [singular, setSingular] = useState(true);
  const [exported, setExported] = useState(true);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SQL_SAMPLE}
      accept=".sql,application/sql,text/plain"
      inputLabel="SQL"
      outputLabel="TypeScript"
      outName={(b) => `${b ?? "schema"}.ts`}
      deps={[style, naming, dates, bigint, decimal, nullStyle, insertTypes, singular, exported]}
      transform={(s) => renderTsFromSql(parseSqlInput(s, t), { style, naming, dates, bigint, decimal, nullStyle, insertTypes, singular, exported })}
      controls={
        <>
          <Segmented label={t.style} showLabel value={style} onChange={setStyle} options={[{ value: "interface", label: "interface" }, { value: "type", label: "type" }]} />
          <Segmented label={t.naming} showLabel value={naming} onChange={setNaming} options={[{ value: "keep", label: "snake_case" }, { value: "camel", label: "camelCase" }]} />
          <SelectOpt label={t.dates} value={dates} onChange={setDates} options={[{ value: "Date", label: "Date" }, { value: "string", label: "string" }]} className="w-32" />
          <SelectOpt label="BIGINT" value={bigint} onChange={setBigint} options={[{ value: "number", label: "number" }, { value: "string", label: "string" }, { value: "bigint", label: "bigint" }]} className="w-32" />
          <SelectOpt label="DECIMAL" value={decimal} onChange={setDecimal} options={[{ value: "string", label: "string" }, { value: "number", label: "number" }]} className="w-32" />
          <SelectOpt label={t.nullStyle} value={nullStyle} onChange={setNullStyle} options={[{ value: "null", label: "T | null" }, { value: "optional", label: "field?: T" }]} className="w-36" />
          <Check label={t.insertTypes} v={insertTypes} set={setInsertTypes} />
          <Check label={t.singular} v={singular} set={setSingular} />
          <Check label={t.exported} v={exported} set={setExported} />
        </>
      }
    />
  );
}
