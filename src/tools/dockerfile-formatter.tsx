"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { formatDockerfile } from "./_dev-format/dockerfile";
import { Check, MoreOptions, fmt, type ToolProps } from "./kit";

const SAMPLE = `# syntax=docker/dockerfile:1
from node:20-alpine   as   build
workdir /app
copy package*.json ./
run npm ci && npm cache clean --force
copy . .
   run   npm run build &&    npm prune --omit=dev


env NODE_ENV production
# runtime stage
from node:20-alpine
workdir /app
copy --from=build /app/dist ./dist
copy --from=build /app/node_modules ./node_modules
expose 3000
user node
cmd ["node","dist/server.js"]
`;

export default function DockerfileFormatter({ t, c }: ToolProps) {
  const [uppercase, setUppercase] = useState(true);
  const [indent, setIndent] = useState("4");
  const [splitChains, setSplitChains] = useState(true);
  const [normalizeJson, setNormalizeJson] = useState(true);
  const [envEquals, setEnvEquals] = useState(true);
  const [blankBeforeFrom, setBlankBeforeFrom] = useState(true);
  const [collapseBlank, setCollapseBlank] = useState(true);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".dockerfile,.containerfile,text/x-dockerfile,text/plain"
      sample={SAMPLE}
      outName="Dockerfile"
      deps={[uppercase, indent, splitChains, normalizeJson, envEquals, blankBeforeFrom, collapseBlank]}
      run={(src) => formatDockerfile(src, { uppercase, indent: Number(indent), splitChains, normalizeJson, envEquals, blankBeforeFrom, collapseBlank })}
      controls={
        <div className="flex w-full flex-col gap-3">
          <div className="flex flex-wrap items-end gap-4">
            <Select label={t.continuationIndent} containerClassName="w-44" value={indent} onChange={setIndent} options={["2", "4", "8"].map((n) => ({ value: n, label: fmt(t.spaces, { n }) }))} />
            <Check label={t.uppercase} v={uppercase} set={setUppercase} />
            <Check label={t.splitChains} v={splitChains} set={setSplitChains} />
          </div>
          <MoreOptions c={c}>
            <Check label={t.normalizeJson} v={normalizeJson} set={setNormalizeJson} />
            <Check label={t.envEquals} v={envEquals} set={setEnvEquals} />
            <Check label={t.blankBeforeFrom} v={blankBeforeFrom} set={setBlankBeforeFrom} />
            <Check label={t.collapseBlank} v={collapseBlank} set={setCollapseBlank} />
          </MoreOptions>
        </div>
      }
      engine={t.engine}
    />
  );
}
