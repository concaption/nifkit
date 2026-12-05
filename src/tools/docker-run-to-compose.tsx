"use client";
import { useCallback, useState } from "react";
import yaml from "js-yaml";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import { TextIO } from "./_data-2/ui";
import { dockerRunToCompose } from "./_data-3/docker";

const SAMPLE = `docker run -d --name db \\
  -e POSTGRES_USER=app -e POSTGRES_PASSWORD=change-me \\
  -v pgdata:/var/lib/postgresql/data \\
  --restart unless-stopped --network backend \\
  postgres:16

docker run -d --name web -p 8080:80 \\
  -v ./site:/usr/share/nginx/html:ro \\
  --health-cmd "curl -f http://localhost/ || exit 1" --health-interval 30s \\
  --network backend --restart unless-stopped \\
  nginx:1.27-alpine`;

export default function DockerRunToCompose({ t, c }: ToolProps) {
  const [env, setEnv] = useState<"map" | "list">("map");
  const [external, setExternal] = useState(false);
  const [version, setVersion] = useState(false);
  const [keepName, setKeepName] = useState(true);
  const transform = useCallback(
    (s: string) => {
      const r = dockerRunToCompose(s);
      if (!Object.keys(r.services).length) throw new Error(t.noRun);
      for (const svc of Object.values(r.services)) {
        if (env === "map" && Array.isArray(svc.environment))
          svc.environment = Object.fromEntries((svc.environment as string[]).map((e) => {
            const i = e.indexOf("=");
            return i < 0 ? [e, null] : [e.slice(0, i), e.slice(i + 1)];
          }));
        if (!keepName) delete svc.container_name;
      }
      const doc: Record<string, unknown> = {};
      if (version) doc.version = "3.8";
      doc.services = r.services;
      if (r.volumes.length) doc.volumes = Object.fromEntries(r.volumes.map((v) => [v, external ? { external: true } : null]));
      if (r.networks.length) doc.networks = Object.fromEntries(r.networks.map((n) => [n, external ? { external: true } : null]));
      const text = yaml.dump(doc, { indent: 2, lineWidth: -1, noRefs: true }).replace(/: null$/gm, ":");
      return { text, notes: r.notes };
    },
    [t, env, external, version, keepName],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".sh,.txt,.bash,.ps1,text/plain"
      inputLabel="docker run"
      outputLabel="compose.yaml"
      outName={() => "compose.yaml"}
      transform={transform}
      controls={
        <>
          <Segmented
            label={t.env}
            showLabel
            value={env}
            onChange={setEnv}
            options={[
              { value: "map", label: "KEY: value" },
              { value: "list", label: "- KEY=value" },
            ]}
          />
          <Check label={t.keepName} v={keepName} set={setKeepName} />
          <MoreOptions c={c} className="w-full">
            <Check label={t.external} v={external} set={setExternal} />
            <Check label={t.version} v={version} set={setVersion} />
          </MoreOptions>
        </>
      }
    />
  );
}
