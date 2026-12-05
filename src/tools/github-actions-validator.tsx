"use client";
import { useCallback } from "react";
import { type ToolProps } from "./kit";
import { StructTool } from "./_dev-validate/struct";
import { checkGha } from "./_dev-validate/gha-check";

const SAMPLE = `name: CI
on:
  push:
    branches: [main]
    branches-ignore: [wip]
  pull_requests:
  schedule:
    - cron: "0 25 * * *"

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: [18, 20, 22]
    steps:
      - uses: actions/checkout@v2
      - uses: actions/setup-node@v4
        with:
          node-version: \${{ matrix.node }}
      - run: npm ci
        with:
          cache: npm
      - name: Test
        run: npm test
        timeout: 10
  deploy:
    needs: [test, lint]
    steps:
      - run: echo "::set-output name=url::https://example.com"
      - uses: some-org/deploy-action
        if: \${{ github.ref == 'refs/heads/main' }}
`;

export default function GithubActionsValidator({ t, c }: ToolProps) {
  const check = useCallback(
    async (text: string) => {
      const r = await checkGha(text);
      return { issues: r.issues, stats: [[t.jobs, r.stats.jobs], [t.steps, r.stats.steps], [t.triggers, r.stats.triggers || "-"]] as [string, string | number][] };
    },
    [t],
  );
  return <StructTool t={t} c={c} id="gha-in" sample={SAMPLE} accept=".yml,.yaml,text/yaml,text/plain" check={check} reportName="workflow-report.txt" note={t.note} />;
}
