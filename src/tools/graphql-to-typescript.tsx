"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { CodeIO, TextOpt } from "./_codegen/ui";
import { GQL_SAMPLE, gqlToTs } from "./_codegen/graphql";

type Gql = typeof import("graphql");
let gqlPromise: Promise<Gql> | null = null;

export default function GraphqlToTypescript({ t, c }: ToolProps) {
  const [enums, setEnums] = useState<"union" | "enum" | "const">("union");
  const [maybe, setMaybe] = useState<"null" | "Maybe">("null");
  const [optionalNullable, setOptionalNullable] = useState(true);
  const [typename, setTypename] = useState(false);
  const [args, setArgs] = useState(true);
  const [readonly, setReadonly] = useState(false);
  const [exported, setExported] = useState(true);
  const [scalars, setScalars] = useState("DateTime=string, JSON=unknown");
  return (
    <CodeIO
      t={t}
      c={c}
      sample={GQL_SAMPLE}
      accept=".graphql,.gql,.graphqls,text/plain"
      inputLabel="GraphQL SDL"
      outputLabel="TypeScript"
      outName={(b) => `${b ?? "schema"}.ts`}
      loadingNote={t.loading}
      deps={[enums, maybe, optionalNullable, typename, args, readonly, exported, scalars]}
      transform={async (s) => {
        if (!s.trim()) return "";
        gqlPromise ??= import("graphql");
        const { parse } = await gqlPromise;
        let ast;
        try {
          ast = parse(s, { noLocation: true });
        } catch (e) {
          throw new Error(t.invalidSchema.replace("{detail}", e instanceof Error ? e.message : String(e)));
        }
        return gqlToTs(ast, { enums, maybe, optionalNullable, typename, args, readonly, exported, scalars });
      }}
      controls={
        <>
          <Segmented label={t.enums} showLabel value={enums} onChange={setEnums} options={[{ value: "union", label: t.enumUnion }, { value: "enum", label: "enum" }, { value: "const", label: "as const" }]} />
          <Segmented label={t.nullable} showLabel value={maybe} onChange={setMaybe} options={[{ value: "null", label: "T | null" }, { value: "Maybe", label: "Maybe<T>" }]} />
          <TextOpt label={t.scalars} value={scalars} onChange={setScalars} className="min-w-64" placeholder="DateTime=string" />
          <Check label={t.optionalNullable} v={optionalNullable} set={setOptionalNullable} />
          <Check label={t.args} v={args} set={setArgs} />
          <Check label={t.typename} v={typename} set={setTypename} />
          <Check label={t.readonly} v={readonly} set={setReadonly} />
          <Check label={t.exported} v={exported} set={setExported} />
        </>
      }
    />
  );
}
