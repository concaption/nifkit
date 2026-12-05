"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseSqlInput } from "./_codegen/common";
import { SQL_SAMPLE } from "./_codegen/sql";
import { renderJpa, type JpaOptions } from "./_codegen/sqlgen";
import { CodeIO, TextOpt } from "./_codegen/ui";

export default function SqlToJpa({ t, c }: ToolProps) {
  const [pkg, setPkg] = useState("com.example.domain");
  const [ns, setNs] = useState<JpaOptions["ns"]>("jakarta");
  const [lombok, setLombok] = useState(true);
  const [relations, setRelations] = useState(true);
  const [singular, setSingular] = useState(true);
  const [dates, setDates] = useState<JpaOptions["dates"]>("java.time");
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SQL_SAMPLE}
      accept=".sql,application/sql,text/plain"
      inputLabel="SQL"
      outputLabel="JPA"
      outName={(b) => `${b ?? "entities"}.java`}
      deps={[pkg, ns, lombok, relations, singular, dates]}
      transform={(s) => renderJpa(parseSqlInput(s, t), { pkg, ns, lombok, relations, singular, dates })}
      controls={
        <>
          <TextOpt label={t.pkg} value={pkg} onChange={setPkg} className="w-56" />
          <Segmented label={t.ns} showLabel value={ns} onChange={setNs} options={[{ value: "jakarta", label: "jakarta.*" }, { value: "javax", label: "javax.*" }]} />
          <Segmented label={t.dates} showLabel value={dates} onChange={setDates} options={[{ value: "java.time", label: "java.time" }, { value: "legacy", label: "java.util.Date" }]} />
          <Check label="Lombok" v={lombok} set={setLombok} />
          <Check label={t.relations} v={relations} set={setRelations} />
          <Check label={t.singular} v={singular} set={setSingular} />
        </>
      }
    />
  );
}
