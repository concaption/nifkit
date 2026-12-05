"use client";
import { useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/Checkbox";
import { MoreOptions, Panel, Stat, Stats, type ToolProps } from "./kit";
import { CodeInput, IssuesPanel, useDeferred } from "./_dev-validate/ui";
import { DOCKER_RULES, lintDockerfile } from "./_dev-validate/dockerfile-check";

const SAMPLE = `FROM node
MAINTAINER dev@example.com
RUN apt-get update
RUN apt-get install curl git
WORKDIR app
COPY package.json yarn.lock .
RUN cd /app && npm install express
ADD src /app/src
ENV API_TOKEN=abc123
RUN curl -sL https://example.com/install.sh | bash
EXPOSE 3000 70000
USER root
CMD npm start
`;

export default function DockerfileLinter({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [ignored, setIgnored] = useState<Set<string>>(new Set());
  const d = useDeferred(text);
  const res = useMemo(() => (d.trim() ? lintDockerfile(d, ignored) : null), [d, ignored]);
  const toggle = (id: string, on: boolean) =>
    setIgnored((s) => {
      const n = new Set(s);
      if (on) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeInput id="dockerfile-in" value={text} onChange={setText} label="Dockerfile" sample={SAMPLE} t={t} c={c} placeholder={t.placeholder} className="min-h-[28rem]" />
        <IssuesPanel
          issues={res?.issues ?? null}
          t={t}
          c={c}
          targetId="dockerfile-in"
          reportName="dockerfile-report.txt"
          okText={t.clean}
          extra={
            res ? (
              <Stats className="sm:grid-cols-2 lg:grid-cols-2">
                <Stat label={t.instructions} value={res.stats.instructions} />
                <Stat label={t.stages} value={res.stats.stages} />
              </Stats>
            ) : null
          }
        />
      </div>
      <Panel>
        <MoreOptions c={c}>
          <p className="mb-3 text-sm text-text-secondary">{t.rulesHint}</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {DOCKER_RULES.map((r) => (
              <li key={r.id}>
                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <Checkbox wrapper="span" checked={!ignored.has(r.id)} onChange={(v) => toggle(r.id, v)} />
                  <span className="min-w-0">
                    <code dir="ltr" className="me-1.5 font-mono text-xs text-text-secondary">
                      {r.id}
                    </code>
                    <span className="text-text-primary">{t[`s_${r.id}`]}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </MoreOptions>
      </Panel>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
