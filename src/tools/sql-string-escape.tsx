"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Codec } from "./_encode/Codec";
import { sqlEscape, sqlUnescape, type Dialect } from "./_encode/escapes";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";

export default function SqlStringEscape({ t, c }: ToolProps) {
  const [dialect, setDialect] = useState<Dialect>("postgres");
  const [kind, setKind] = useState<"value" | "identifier">("value");
  const [perLine, setPerLine] = useState(false);
  const [inList, setInList] = useState(true);
  const [nullEmpty, setNullEmpty] = useState(false);
  const [numbers, setNumbers] = useState(false);
  const [nPrefix, setNPrefix] = useState(true);
  const [likeEscape, setLikeEscape] = useState(false);
  const dialects = (
    <Select
      label={t.dialect}
      containerClassName="w-48"
      value={dialect}
      onChange={(v) => setDialect(v as Dialect)}
      options={[
        { value: "postgres", label: "PostgreSQL" },
        { value: "mysql", label: "MySQL / MariaDB" },
        { value: "mssql", label: "SQL Server" },
        { value: "oracle", label: "Oracle" },
        { value: "sqlite", label: "SQLite" },
        { value: "standard", label: t.standard },
      ]}
    />
  );
  return (
    <Codec
      t={t}
      c={c}
      ltr={false}
      encLabel={t.escape}
      decLabel={t.unescape}
      samples={{ enc: "O'Brien's Pub & Grill\nZoë's Café\n100% organic_cotton", dec: "('O''Brien''s Pub & Grill', 'Zoë''s Café', '100% organic_cotton')" }}
      deps={[dialect, kind, perLine, inList, nullEmpty, numbers, nPrefix, likeEscape]}
      outName={(m) => (m === "enc" ? "values.sql" : "values.txt")}
      transform={(s, mode) => (mode === "enc" ? sqlEscape(s, { dialect, kind, perLine, inList, nullEmpty, numbers, nPrefix, likeEscape }) : sqlUnescape(s, dialect))}
      controls={(mode) =>
        mode === "enc" ? (
          <div className="flex w-full flex-col gap-3">
            <div className="flex flex-wrap items-end gap-4">
              {dialects}
              <Segmented label={t.kind} showLabel value={kind} onChange={setKind} options={[{ value: "value", label: t.kindValue }, { value: "identifier", label: t.kindIdent }]} />
              <Check label={t.perLine} v={perLine} set={setPerLine} />
              {perLine && <Check label={t.inList} v={inList} set={setInList} />}
            </div>
            {kind === "value" && (
              <MoreOptions c={c}>
                <Check label={t.numbers} v={numbers} set={setNumbers} />
                <Check label={t.nullEmpty} v={nullEmpty} set={setNullEmpty} />
                <Check label={t.likeEscape} v={likeEscape} set={setLikeEscape} />
                {dialect === "mssql" && <Check label={t.nPrefix} v={nPrefix} set={setNPrefix} />}
              </MoreOptions>
            )}
            <p className="text-xs text-text-tertiary">{t.paramNote}</p>
          </div>
        ) : (
          <>
            {dialects}
            <p className="text-sm text-text-tertiary">{t.decodeHint}</p>
          </>
        )
      }
    />
  );
}
