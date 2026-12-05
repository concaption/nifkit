"use client";
import { useMemo, useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { MetaForm, metaIssues, metaObj, metaStart, prune, toYaml, type Meta } from "./_devops/k8s";
import { CodeOut, GenLayout, Grid, KVRows, Pick, Presets, Rows, Section, Txt, list, type KV } from "./_devops/ui";

type Port = { name: string; port: string; protocol: string };
type Probe = { kind: "none" | "http" | "tcp" | "exec"; path: string; port: string; cmd: string; delay: string; period: string };
type S = {
  meta: Meta;
  replicas: string;
  container: string;
  image: string;
  pull: string;
  ports: Port[];
  env: KV[];
  envFrom: string;
  cpuReq: string;
  memReq: string;
  cpuLim: string;
  memLim: string;
  liveness: Probe;
  readiness: Probe;
  strategy: "RollingUpdate" | "Recreate";
  maxSurge: string;
  maxUnavailable: string;
  secure: boolean;
  readOnlyFs: boolean;
  sa: string;
  pullSecret: string;
  args: string;
  command: string;
  withService: boolean;
};

const noProbe: Probe = { kind: "none", path: "/healthz", port: "http", cmd: "", delay: "5", period: "10" };
const httpProbe = (path: string): Probe => ({ ...noProbe, kind: "http", path });

const BASE: S = {
  meta: metaStart("web"),
  replicas: "2",
  container: "web",
  image: "nginx:1.28-alpine",
  pull: "IfNotPresent",
  ports: [{ name: "http", port: "80", protocol: "TCP" }],
  env: [],
  envFrom: "",
  cpuReq: "100m",
  memReq: "128Mi",
  cpuLim: "",
  memLim: "256Mi",
  liveness: httpProbe("/"),
  readiness: httpProbe("/"),
  strategy: "RollingUpdate",
  maxSurge: "25%",
  maxUnavailable: "0",
  secure: false,
  readOnlyFs: false,
  sa: "",
  pullSecret: "",
  args: "",
  command: "",
  withService: false,
};

const PRESETS: Record<string, Partial<S>> = {
  web: BASE,
  api: { meta: metaStart("api"), container: "api", image: "ghcr.io/acme/api:1.0.0", ports: [{ name: "http", port: "8080", protocol: "TCP" }], env: [{ k: "LOG_LEVEL", v: "info" }], envFrom: "configmap:api-config, secret:api-secrets", replicas: "3", liveness: httpProbe("/healthz"), readiness: httpProbe("/readyz"), secure: true, readOnlyFs: true, cpuReq: "250m", memReq: "256Mi", memLim: "512Mi", withService: true },
  worker: { meta: metaStart("worker"), container: "worker", image: "ghcr.io/acme/worker:1.0.0", ports: [], replicas: "1", liveness: { ...noProbe, kind: "exec", cmd: "cat /tmp/healthy" }, readiness: noProbe, strategy: "Recreate", secure: true, envFrom: "secret:worker-secrets", withService: false },
};

function num(s: string) {
  return /^\d+$/.test(s.trim()) ? Number(s.trim()) : s.trim();
}

function probeObj(p: Probe) {
  if (p.kind === "none") return undefined;
  const timing = { initialDelaySeconds: Number(p.delay) || 0, periodSeconds: Number(p.period) || 10 };
  if (p.kind === "http") return { httpGet: { path: p.path || "/", port: num(p.port) }, ...timing };
  if (p.kind === "tcp") return { tcpSocket: { port: num(p.port) }, ...timing };
  return { exec: { command: ["sh", "-c", p.cmd || "true"] }, ...timing };
}

function argv(s: string) {
  return (s.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((p) => p.replace(/^["']|["']$/g, ""));
}

function gen(s: S) {
  const warn = metaIssues(s.meta);
  const meta = metaObj(s.meta);
  const labels = (meta as { labels?: Record<string, string> }).labels ?? {};
  const selector = Object.keys(labels).length ? labels : { app: s.meta.name || "app" };
  if (!s.image.trim()) warn.push("noImage");
  else if (!s.image.includes(":") || s.image.endsWith(":latest")) warn.push("latest");
  if (!s.memLim.trim()) warn.push("noMemLimit");
  const envFrom = list(s.envFrom).map((x) => {
    const [kind, name] = x.includes(":") ? x.split(":") : ["configmap", x];
    return kind.trim().toLowerCase().startsWith("secret") ? { secretRef: { name: name.trim() } } : { configMapRef: { name: name.trim() } };
  });
  const container = prune({
    name: s.container.trim() || "app",
    image: s.image.trim(),
    imagePullPolicy: s.pull,
    command: argv(s.command),
    args: argv(s.args),
    ports: s.ports.filter((p) => p.port.trim()).map((p) => prune({ name: p.name.trim(), containerPort: Number(p.port), protocol: p.protocol === "TCP" ? undefined : p.protocol })),
    env: s.env.filter((e) => e.k.trim()).map((e) => ({ name: e.k.trim(), value: e.v })),
    envFrom,
    resources: { requests: { cpu: s.cpuReq.trim(), memory: s.memReq.trim() }, limits: { cpu: s.cpuLim.trim(), memory: s.memLim.trim() } },
    livenessProbe: probeObj(s.liveness),
    readinessProbe: probeObj(s.readiness),
    securityContext: s.secure ? { allowPrivilegeEscalation: false, readOnlyRootFilesystem: s.readOnlyFs || undefined, capabilities: { drop: ["ALL"] } } : undefined,
  });
  const dep = {
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: meta,
    spec: prune({
      replicas: Number(s.replicas) || 1,
      revisionHistoryLimit: 10,
      selector: { matchLabels: selector },
      strategy: s.strategy === "Recreate" ? { type: "Recreate" } : { type: "RollingUpdate", rollingUpdate: { maxSurge: num(s.maxSurge || "25%"), maxUnavailable: num(s.maxUnavailable || "0") } },
      template: {
        metadata: { labels: selector },
        spec: {
          serviceAccountName: s.sa.trim(),
          imagePullSecrets: s.pullSecret.trim() ? [{ name: s.pullSecret.trim() }] : [],
          securityContext: s.secure ? { runAsNonRoot: true, seccompProfile: { type: "RuntimeDefault" } } : undefined,
          containers: [container],
        },
      },
    }),
  };
  const firstPort = s.ports.find((p) => p.port.trim());
  const svc =
    s.withService && firstPort
      ? {
          apiVersion: "v1",
          kind: "Service",
          metadata: prune({ name: s.meta.name.trim(), namespace: s.meta.namespace.trim() }),
          spec: { selector, ports: s.ports.filter((p) => p.port.trim()).map((p) => prune({ name: p.name.trim(), port: Number(p.port), targetPort: p.name.trim() || Number(p.port), protocol: p.protocol })) },
        }
      : null;
  if (s.withService && !firstPort) warn.push("svcNoPort");
  return { yaml: toYaml(dep, svc), warn };
}

function ProbeForm({ label, p, set, t }: { label: string; p: Probe; set: (p: Probe) => void; t: Record<string, string> }) {
  return (
    <div className="space-y-3">
      <Segmented label={label} showLabel value={p.kind} onChange={(kind) => set({ ...p, kind })} options={[{ value: "none", label: t.none }, { value: "http", label: "HTTP" }, { value: "tcp", label: "TCP" }, { value: "exec", label: t.exec }]} />
      {p.kind !== "none" && (
        <Grid cols={4}>
          {p.kind === "http" && <Txt label={t.path} value={p.path} set={(path) => set({ ...p, path })} />}
          {p.kind !== "exec" && <Txt label={t.port} value={p.port} set={(port) => set({ ...p, port })} />}
          {p.kind === "exec" && <Txt label={t.command} value={p.cmd} set={(cmd) => set({ ...p, cmd })} className="col-span-2" />}
          <Txt label={t.delay} value={p.delay} set={(delay) => set({ ...p, delay: delay.replace(/\D/g, "") })} />
          <Txt label={t.period} value={p.period} set={(period) => set({ ...p, period: period.replace(/\D/g, "") })} />
        </Grid>
      )}
    </div>
  );
}

export default function KubernetesDeploymentGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(BASE);
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => gen(s), [s]);
  return (
    <GenLayout
      form={
        <>
          <Presets label={t.presets} items={[{ id: "web", label: t.p_web }, { id: "api", label: t.p_api }, { id: "worker", label: t.p_worker }]} onPick={(id) => setS({ ...BASE, ...PRESETS[id] })} />
          <MetaForm m={s.meta} set={(meta) => up({ meta })} t={t} c={c} />
          <Section title={t.container}>
            <Grid>
              <Txt label={t.containerName} value={s.container} set={(v) => up({ container: v })} />
              <Txt label={t.image} value={s.image} set={(v) => up({ image: v })} placeholder="registry/app:1.0.0" />
              <Pick label={t.pull} value={s.pull} set={(v) => up({ pull: v })} options={["IfNotPresent", "Always", "Never"].map((v) => ({ value: v, label: v }))} />
              <Txt label={t.replicas} value={s.replicas} set={(v) => up({ replicas: v.replace(/\D/g, "") })} />
              <Txt label={t.cmd} value={s.command} set={(v) => up({ command: v })} hint={t.cmdHint} />
              <Txt label={t.args} value={s.args} set={(v) => up({ args: v })} />
            </Grid>
            <div>
              <span className="label">{t.ports}</span>
              <Rows
                items={s.ports}
                set={(ports) => up({ ports })}
                make={() => ({ name: "", port: "", protocol: "TCP" })}
                addLabel={t.addPort}
                c={c}
                render={(p, u) => (
                  <Grid cols={3}>
                    <Txt label={t.portName} value={p.name} set={(name) => u({ name })} placeholder="http" />
                    <Txt label={t.containerPort} value={p.port} set={(port) => u({ port: port.replace(/\D/g, "") })} />
                    <Pick label={t.protocol} value={p.protocol} set={(protocol) => u({ protocol })} options={["TCP", "UDP", "SCTP"].map((v) => ({ value: v, label: v }))} />
                  </Grid>
                )}
              />
            </div>
          </Section>
          <Section title={t.env}>
            <KVRows items={s.env} set={(env) => up({ env })} c={c} addLabel={t.addEnv} keyLabel={t.key} valueLabel={t.value} />
            <Txt label={t.envFrom} value={s.envFrom} set={(v) => up({ envFrom: v })} placeholder="configmap:app-config, secret:app-secrets" hint={t.envFromHint} />
          </Section>
          <Section title={t.resources}>
            <Grid cols={4}>
              <Txt label={t.cpuReq} value={s.cpuReq} set={(v) => up({ cpuReq: v })} placeholder="100m" />
              <Txt label={t.memReq} value={s.memReq} set={(v) => up({ memReq: v })} placeholder="128Mi" />
              <Txt label={t.cpuLim} value={s.cpuLim} set={(v) => up({ cpuLim: v })} placeholder="500m" />
              <Txt label={t.memLim} value={s.memLim} set={(v) => up({ memLim: v })} placeholder="256Mi" />
            </Grid>
            <p className="text-xs text-text-tertiary">{t.resHint}</p>
          </Section>
          <Section title={t.probes}>
            <ProbeForm label={t.liveness} p={s.liveness} set={(liveness) => up({ liveness })} t={t} />
            <ProbeForm label={t.readiness} p={s.readiness} set={(readiness) => up({ readiness })} t={t} />
          </Section>
          <Section title={t.rollout}>
            <Segmented label={t.strategy} showLabel value={s.strategy} onChange={(strategy) => up({ strategy })} options={[{ value: "RollingUpdate", label: "RollingUpdate" }, { value: "Recreate", label: "Recreate" }]} />
            {s.strategy === "RollingUpdate" && (
              <Grid>
                <Txt label="maxSurge" value={s.maxSurge} set={(v) => up({ maxSurge: v })} />
                <Txt label="maxUnavailable" value={s.maxUnavailable} set={(v) => up({ maxUnavailable: v })} />
              </Grid>
            )}
            <Grid>
              <Txt label={t.sa} value={s.sa} set={(v) => up({ sa: v })} />
              <Txt label={t.pullSecret} value={s.pullSecret} set={(v) => up({ pullSecret: v })} />
            </Grid>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.secure} v={s.secure} set={(b) => up({ secure: b })} />
              {s.secure && <Check label={t.readOnlyFs} v={s.readOnlyFs} set={(b) => up({ readOnlyFs: b })} />}
              <Check label={t.withService} v={s.withService} set={(b) => up({ withService: b })} />
            </div>
          </Section>
        </>
      }
      code={<CodeOut value={out.yaml} c={c} label="deployment.yaml" filename={`${s.meta.name || "deployment"}.yaml`} rows={28} warnings={out.warn.map((w) => t[`w_${w}`])} note={t.note} />}
    />
  );
}

