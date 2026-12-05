"use client";
import { useMemo, useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { MetaForm, metaIssues, metaObj, metaStart, prune, toYaml, type Meta } from "./_devops/k8s";
import { CodeOut, GenLayout, Grid, KVRows, Pick, Rows, Section, Txt, kvObj, list, type KV } from "./_devops/ui";

type Kind = "ClusterIP" | "NodePort" | "LoadBalancer" | "Headless" | "ExternalName";
type Port = { name: string; port: string; target: string; protocol: string; nodePort: string };
type S = {
  meta: Meta;
  kind: Kind;
  selector: KV[];
  ports: Port[];
  affinity: boolean;
  localTraffic: boolean;
  sourceRanges: string;
  externalName: string;
  lbClass: string;
  ipFamily: string;
  publishNotReady: boolean;
};

const START: S = {
  meta: metaStart("web"),
  kind: "ClusterIP",
  selector: [{ k: "app.kubernetes.io/name", v: "web" }],
  ports: [{ name: "http", port: "80", target: "8080", protocol: "TCP", nodePort: "" }],
  affinity: false,
  localTraffic: false,
  sourceRanges: "",
  externalName: "",
  lbClass: "",
  ipFamily: "",
  publishNotReady: false,
};

const n = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : s.trim());

function gen(s: S) {
  const warn = metaIssues(s.meta);
  const ext = s.kind === "ExternalName";
  const selector = kvObj(s.selector);
  if (!ext && !Object.keys(selector).length) warn.push("noSelector");
  const ports = s.ports
    .filter((p) => p.port.trim())
    .map((p) =>
      prune({
        name: s.ports.length > 1 || p.name.trim() ? p.name.trim() || undefined : undefined,
        protocol: p.protocol,
        port: Number(p.port),
        targetPort: p.target.trim() ? n(p.target) : undefined,
        nodePort: (s.kind === "NodePort" || s.kind === "LoadBalancer") && p.nodePort.trim() ? Number(p.nodePort) : undefined,
      }),
    );
  if (s.ports.length > 1 && s.ports.some((p) => !p.name.trim())) warn.push("names");
  for (const p of s.ports) {
    const np = Number(p.nodePort);
    if (p.nodePort.trim() && (np < 30000 || np > 32767)) warn.push("nodeRange");
  }
  if (!ext && !ports.length) warn.push("noPorts");
  if (ext && !s.externalName.trim()) warn.push("noExternal");
  const ranges = list(s.sourceRanges);
  const spec = prune({
    type: s.kind === "Headless" ? undefined : s.kind === "ClusterIP" ? undefined : s.kind,
    clusterIP: s.kind === "Headless" ? "None" : undefined,
    externalName: ext ? s.externalName.trim() : undefined,
    selector: ext ? undefined : selector,
    ports,
    sessionAffinity: s.affinity && !ext ? "ClientIP" : undefined,
    externalTrafficPolicy: s.localTraffic && (s.kind === "NodePort" || s.kind === "LoadBalancer") ? "Local" : undefined,
    loadBalancerSourceRanges: s.kind === "LoadBalancer" ? ranges : undefined,
    loadBalancerClass: s.kind === "LoadBalancer" ? s.lbClass.trim() : undefined,
    ipFamilyPolicy: s.ipFamily || undefined,
    publishNotReadyAddresses: s.publishNotReady && s.kind === "Headless" ? true : undefined,
  });
  return { yaml: toYaml({ apiVersion: "v1", kind: "Service", metadata: metaObj(s.meta), spec }), warn: [...new Set(warn)] };
}

export default function KubernetesServiceGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => gen(s), [s]);
  const ext = s.kind === "ExternalName";
  return (
    <GenLayout
      form={
        <>
          <Section title={t.type}>
            <Segmented
              label={t.type}
              value={s.kind}
              onChange={(kind) => up({ kind })}
              options={(["ClusterIP", "NodePort", "LoadBalancer", "Headless", "ExternalName"] as Kind[]).map((k) => ({ value: k, label: k }))}
            />
            <p className="text-xs text-text-secondary">{t[`h_${s.kind}`]}</p>
          </Section>
          <MetaForm m={s.meta} set={(meta) => up({ meta })} t={t} c={c} />
          {ext ? (
            <Section title={t.external}>
              <Txt label={t.externalName} value={s.externalName} set={(v) => up({ externalName: v })} placeholder="db.example.com" />
            </Section>
          ) : (
            <Section title={t.selector}>
              <p className="text-xs text-text-tertiary">{t.selectorHint}</p>
              <KVRows items={s.selector} set={(selector) => up({ selector })} c={c} addLabel={t.addLabel} keyLabel={t.key} valueLabel={t.value} />
            </Section>
          )}
          <Section title={t.ports}>
            <Rows
              items={s.ports}
              set={(ports) => up({ ports })}
              make={() => ({ name: "", port: "", target: "", protocol: "TCP", nodePort: "" })}
              addLabel={t.addPort}
              c={c}
              render={(p, u) => (
                <Grid cols={s.kind === "NodePort" || s.kind === "LoadBalancer" ? 3 : 2}>
                  <Txt label={t.portName} value={p.name} set={(name) => u({ name })} placeholder="http" />
                  <Txt label={t.port} value={p.port} set={(port) => u({ port: port.replace(/\D/g, "") })} />
                  <Txt label={t.targetPort} value={p.target} set={(target) => u({ target })} hint={t.targetHint} />
                  <Pick label={t.protocol} value={p.protocol} set={(protocol) => u({ protocol })} options={["TCP", "UDP", "SCTP"].map((v) => ({ value: v, label: v }))} />
                  {(s.kind === "NodePort" || s.kind === "LoadBalancer") && <Txt label={t.nodePort} value={p.nodePort} set={(nodePort) => u({ nodePort: nodePort.replace(/\D/g, "") })} placeholder="30080" hint={t.nodeHint} />}
                </Grid>
              )}
            />
          </Section>
          {!ext && (
            <Section title={t.advanced}>
              <div className="flex flex-wrap gap-x-5">
                <Check label={t.affinity} v={s.affinity} set={(b) => up({ affinity: b })} />
                {(s.kind === "NodePort" || s.kind === "LoadBalancer") && <Check label={t.local} v={s.localTraffic} set={(b) => up({ localTraffic: b })} />}
                {s.kind === "Headless" && <Check label={t.notReady} v={s.publishNotReady} set={(b) => up({ publishNotReady: b })} />}
              </div>
              <Grid>
                {s.kind === "LoadBalancer" && <Txt label={t.ranges} value={s.sourceRanges} set={(v) => up({ sourceRanges: v })} placeholder="203.0.113.0/24" hint={t.rangesHint} />}
                {s.kind === "LoadBalancer" && <Txt label={t.lbClass} value={s.lbClass} set={(v) => up({ lbClass: v })} />}
                <Pick label={t.ipFamily} value={s.ipFamily} set={(ipFamily) => up({ ipFamily })} options={[{ value: "", label: t.default }, ...["SingleStack", "PreferDualStack", "RequireDualStack"].map((v) => ({ value: v, label: v }))]} />
              </Grid>
            </Section>
          )}
        </>
      }
      code={<CodeOut value={out.yaml} c={c} label="service.yaml" filename={`${s.meta.name || "service"}-svc.yaml`} rows={24} warnings={out.warn.map((w) => t[`w_${w}`])} note={t.note} />}
    />
  );
}
