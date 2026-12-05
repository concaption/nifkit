"use client";
import { useCallback, useState } from "react";
import yaml from "js-yaml";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { TextIO } from "./_data-2/ui";
import { composeToK8s, type K8sOpts } from "./_data-3/k8s";

const SAMPLE = `services:
  web:
    image: nginx:1.27-alpine
    ports:
      - "8080:80"
    volumes:
      - static:/usr/share/nginx/html:ro
    depends_on: [api]
  api:
    image: ghcr.io/example/api:2.1.0
    command: ["node", "server.js", "--port", "3000"]
    expose: ["3000"]
    environment:
      DATABASE_URL: postgres://app:change-me@db:5432/app
      LOG_LEVEL: info
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3000/health"]
      interval: 30s
      timeout: 5s
      retries: 3
    deploy:
      replicas: 3
      resources:
        limits: { cpus: "0.5", memory: 512M }
        reservations: { memory: 256M }
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: change-me
    volumes:
      - pgdata:/var/lib/postgresql/data
volumes:
  static:
  pgdata:
`;

export default function ComposeToKubernetes({ t, c }: ToolProps) {
  const [ns, setNs] = useState("");
  const [type, setType] = useState<K8sOpts["serviceType"]>("ClusterIP");
  const [storage, setStorage] = useState("1Gi");
  const [configMap, setConfigMap] = useState(false);
  const [probes, setProbes] = useState(true);
  const transform = useCallback(
    (s: string) => {
      let doc: unknown;
      try {
        doc = yaml.load(s);
      } catch (e) {
        throw new Error(`${t.invalidYaml}: ${e instanceof Error ? e.message.split("\n")[0] : ""}`);
      }
      let r;
      try {
        r = composeToK8s(doc, { namespace: ns, serviceType: type, storage, configMap, probes });
      } catch {
        throw new Error(t.noServices);
      }
      const text = r.docs.map((d) => yaml.dump(d, { indent: 2, lineWidth: -1, noRefs: true })).join("---\n");
      return { text, notes: r.notes };
    },
    [t, ns, type, storage, configMap, probes],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".yaml,.yml,text/yaml,text/plain"
      inputLabel="compose.yaml"
      outputLabel="Kubernetes"
      outName={(b) => `${b && b !== "compose" && b !== "docker-compose" ? b : "k8s"}.yaml`}
      transform={transform}
      controls={
        <>
          <Select
            label={t.serviceType}
            size="sm"
            containerClassName="w-44"
            value={type}
            onChange={(v) => setType(v as K8sOpts["serviceType"])}
            options={[
              { value: "ClusterIP", label: "ClusterIP" },
              { value: "NodePort", label: "NodePort" },
              { value: "LoadBalancer", label: "LoadBalancer" },
            ]}
          />
          <div className="w-40">
            <Input label={t.namespace} value={ns} placeholder="default" onChange={(e) => setNs(e.target.value)} dir="ltr" />
          </div>
          <Check label={t.configMap} v={configMap} set={setConfigMap} />
          <MoreOptions c={c} className="w-full">
            <div className="w-36">
              <Input label={t.storage} value={storage} onChange={(e) => setStorage(e.target.value)} dir="ltr" />
            </div>
            <Check label={t.probes} v={probes} set={setProbes} />
          </MoreOptions>
        </>
      }
    />
  );
}
