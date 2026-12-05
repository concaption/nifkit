"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseSqlInput } from "./_codegen/common";
import { SQL_SAMPLE } from "./_codegen/sql";
import { renderSqlAlchemy, type SqlAlchemyOptions } from "./_codegen/sqlgen";
import { CodeIO } from "./_codegen/ui";

export default function SqlToSqlalchemy({ t, c }: ToolProps) {
  const [style, setStyle] = useState<SqlAlchemyOptions["style"]>("2.0");
  const [relationships, setRelationships] = useState(true);
  const [singular, setSingular] = useState(true);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SQL_SAMPLE}
      accept=".sql,application/sql,text/plain"
      inputLabel="SQL"
      outputLabel="SQLAlchemy"
      outName={(b) => `${b ?? "models"}.py`}
      deps={[style, relationships, singular]}
      transform={(s) => renderSqlAlchemy(parseSqlInput(s, t), { style, relationships, singular })}
      controls={
        <>
          <Segmented label={t.style} showLabel value={style} onChange={setStyle} options={[{ value: "2.0", label: t.style20 }, { value: "1.4", label: t.style14 }]} />
          <Check label={t.relationships} v={relationships} set={setRelationships} />
          <Check label={t.singular} v={singular} set={setSingular} />
        </>
      }
    />
  );
}
