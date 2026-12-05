"use client";
import { useState } from "react";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { IndentSelect, WidthField, indentWidth, type Indent } from "./_dev-format/controls";
import { prettierFormat } from "./_dev-format/engines";
import { Check, Segmented, type ToolProps } from "./kit";

const SAMPLE = `query GetRepo($owner:String!,$name:String!,$first:Int=10){repository(owner:$owner,name:$name){id name description stargazerCount issues(first:$first,states:[OPEN],orderBy:{field:CREATED_AT,direction:DESC}){totalCount nodes{...IssueFields author{login avatarUrl(size:64)}}}}}
fragment IssueFields on Issue{number title createdAt labels(first:5){nodes{name color}}}
type Mutation{addStar(input:AddStarInput!):AddStarPayload @deprecated(reason:"Use starRepository")}
`;

/** One-line GraphQL: drops comments and every whitespace run that is not needed between two names. */
function compact(src: string) {
  let out = "";
  let i = 0;
  let pendingSpace = false;
  const isName = (ch: string) => /[_A-Za-z0-9$@]/.test(ch);
  while (i < src.length) {
    const ch = src[i];
    if (ch === "#") {
      while (i < src.length && src[i] !== "\n") i++;
      pendingSpace = true;
      continue;
    }
    if (src.startsWith('"""', i)) {
      const end = src.indexOf('"""', i + 3);
      const stop = end < 0 ? src.length : end + 3;
      if (pendingSpace && out && isName(out[out.length - 1])) out += " ";
      out += src.slice(i, stop);
      i = stop;
      pendingSpace = false;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"' && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      if (pendingSpace && out && isName(out[out.length - 1])) out += " ";
      out += src.slice(i, j + 1);
      i = j + 1;
      pendingSpace = false;
      continue;
    }
    if (/[\s,]/.test(ch)) {
      pendingSpace = true;
      i++;
      continue;
    }
    if (pendingSpace && out && (isName(out[out.length - 1]) || out.endsWith("...")) && (isName(ch) || ch === "$")) out += " ";
    out += ch;
    pendingSpace = false;
    i++;
  }
  return out;
}

export default function GraphqlFormatter({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"pretty" | "compact">("pretty");
  const [width, setWidth] = useState(80);
  const [indent, setIndent] = useState<Indent>("2");
  const [spacing, setSpacing] = useState(true);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".graphql,.gql,.graphqls,application/graphql"
      sample={SAMPLE}
      outName={mode === "compact" ? "query.min.graphql" : "query.graphql"}
      deps={[mode, width, indent, spacing]}
      run={async (src) => {
        // Format first so invalid GraphQL reports a parse error in both modes.
        const pretty = await prettierFormat(src, "graphql", ["graphql"], { printWidth: width, tabWidth: indentWidth(indent), useTabs: indent === "tab", bracketSpacing: spacing });
        return mode === "compact" ? compact(pretty) : pretty;
      }}
      controls={
        <>
          <Segmented label={t.mode} showLabel value={mode} onChange={setMode} options={[{ value: "pretty", label: t.pretty }, { value: "compact", label: t.compact }]} />
          {mode === "pretty" && (
            <>
              <WidthField t={t} value={width} onChange={setWidth} />
              <IndentSelect t={t} value={indent} onChange={setIndent} />
              <Check label={t.bracketSpacing} v={spacing} set={setSpacing} />
            </>
          )}
        </>
      }
      engine={t.engine}
    />
  );
}
