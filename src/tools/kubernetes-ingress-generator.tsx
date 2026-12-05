"use client";
import { useMemo, useState } from "react";
import { Check, type ToolProps } from "./kit";
import { MetaForm, metaIssues, metaObj, metaStart, prune, toYaml, type Meta } from "./_devops/k8s";
import { CodeOut, GenLayout, Grid, Pick, Rows, Section, Txt, kvObj, list } from "./_devops/ui";

type Path = { path: string; type: string; service: string; port: string };
type Rule = { host: string; paths: Path[] };
type S = {
  meta: Meta;
  className: string;
  rules: Rule[];
  tls: boolean;
  tlsSecret: string;
  certManager: boolean;
  issuer: string;
  sslRedirect: boolean;
  bodySize: string;
  rewrite: boolean;
  timeout: string;
  defaultService: string;
  defaultPort: string;
};

const START: S = {
  meta: metaStart("web"),
  className: "nginx",
  rules: [{ host: "app.example.com", paths: [{ path: "/", type: "Prefix", service: "web", port: "80" }] }],
  tls: true,
  tlsSecret: "web-tls",
  certManager: true,
  issuer: "letsencrypt-prod",
  sslRedirect: true,
  bodySize: "",
  rewrite: false,
  timeout: "",
  defaultService: "",
  defaultPort: "",
};

const portRef = (p: string) => (/^\d+$/.test(p.trim()) ? { number: Number(p) } : { name: p.trim() });

function gen(s: S) {
  const warn = metaIssues(s.meta);
  const nginx = s.className === "nginx";
  const ann: Record<string, string> = { ...kvObj(s.meta.annotations) };
  if (s.tls && s.certManager) ann["cert-manager.io/cluster-issuer"] = s.issuer.trim() || "letsencrypt-prod";
  if (nginx) {
    if (s.tls && s.sslRedirect) ann["nginx.ingress.kubernetes.io/ssl-redirect"] = "true";
    if (s.bodySize.trim()) ann["nginx.ingress.kubernetes.io/proxy-body-size"] = s.bodySize.trim();
    if (s.timeout.trim()) {
      ann["nginx.ingress.kubernetes.io/proxy-read-timeout"] = s.timeout.trim();
      ann["nginx.ingress.kubernetes.io/proxy-send-timeout"] = s.timeout.trim();
    }
    if (s.rewrite) ann["nginx.ingress.kubernetes.io/rewrite-target"] = "/$2";
  } else if (s.rewrite || s.bodySize || s.timeout) warn.push("nginxOnly");
  const meta = { ...metaObj(s.meta), annotations: Object.keys(ann).length ? ann : undefined };
  const hosts = s.rules.map((r) => r.host.trim()).filter(Boolean);
  for (const h of hosts) if (!/^(\*\.)?[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/.test(h)) warn.push("badHost");
  const rules = s.rules.map((r) =>
    prune({
      host: r.host.trim(),
      http: {
        paths: r.paths.map((p) => {
          if (!p.service.trim()) warn.push("noService");
          if (!p.path.startsWith("/")) warn.push("badPath");
          const base = p.path.replace(/\/+$/, "");
          const path = s.rewrite && nginx ? (base ? `${base}(/|$)(.*)` : "/()(.*)") : p.path || "/";
          return { path, pathType: s.rewrite && nginx ? "ImplementationSpecific" : p.type, backend: { service: { name: p.service.trim(), port: portRef(p.port || "80") } } };
        }),
      },
    }),
  );
  if (s.tls && !hosts.length) warn.push("tlsNoHost");
  const spec = prune({
    ingressClassName: s.className.trim(),
    defaultBackend: s.defaultService.trim() ? { service: { name: s.defaultService.trim(), port: portRef(s.defaultPort || "80") } } : undefined,
    tls: s.tls && hosts.length ? [{ hosts, secretName: s.tlsSecret.trim() || `${s.meta.name || "web"}-tls` }] : undefined,
    rules,
  });
  return { yaml: toYaml({ apiVersion: "networking.k8s.io/v1", kind: "Ingress", metadata: prune(meta), spec }), warn: [...new Set(warn)] };
}

export default function KubernetesIngressGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => gen(s), [s]);
  const nginx = s.className === "nginx";
  return (
    <GenLayout
      form={
        <>
          <MetaForm m={s.meta} set={(meta) => up({ meta })} t={t} c={c} />
          <Section title={t.controller}>
            <Grid>
              <Txt label={t.className} value={s.className} set={(v) => up({ className: v })} hint={t.classHint} />
            </Grid>
          </Section>
          <Section title={t.rules}>
            <Rows
              items={s.rules}
              set={(rules) => up({ rules })}
              make={() => ({ host: "", paths: [{ path: "/", type: "Prefix", service: "", port: "80" }] })}
              addLabel={t.addHost}
              c={c}
              min={1}
              render={(r, u) => (
                <div className="space-y-3">
                  <Txt label={t.host} value={r.host} set={(host) => u({ host: host.toLowerCase() })} placeholder="app.example.com" hint={t.hostHint} />
                  <Rows
                    items={r.paths}
                    set={(paths) => u({ paths })}
                    make={() => ({ path: "/", type: "Prefix", service: "", port: "80" })}
                    addLabel={t.addPath}
                    c={c}
                    min={1}
                    render={(p, pu) => (
                      <Grid>
                        <Txt label={t.path} value={p.path} set={(path) => pu({ path })} />
                        <Pick label={t.pathType} value={p.type} set={(type) => pu({ type })} options={["Prefix", "Exact", "ImplementationSpecific"].map((v) => ({ value: v, label: v }))} />
                        <Txt label={t.service} value={p.service} set={(service) => pu({ service })} placeholder="web" />
                        <Txt label={t.port} value={p.port} set={(port) => pu({ port })} hint={t.portHint} />
                      </Grid>
                    )}
                  />
                </div>
              )}
            />
          </Section>
          <Section title="TLS">
            <Check label={t.tls} v={s.tls} set={(b) => up({ tls: b })} />
            {s.tls && (
              <>
                <Grid>
                  <Txt label={t.tlsSecret} value={s.tlsSecret} set={(v) => up({ tlsSecret: v })} />
                  {s.certManager && <Txt label={t.issuer} value={s.issuer} set={(v) => up({ issuer: v })} />}
                </Grid>
                <div className="flex flex-wrap gap-x-5">
                  <Check label={t.certManager} v={s.certManager} set={(b) => up({ certManager: b })} />
                  {nginx && <Check label={t.sslRedirect} v={s.sslRedirect} set={(b) => up({ sslRedirect: b })} />}
                </div>
              </>
            )}
          </Section>
          <Section title={t.extras}>
            {nginx && (
              <>
                <Grid>
                  <Txt label={t.bodySize} value={s.bodySize} set={(v) => up({ bodySize: v })} placeholder="10m" />
                  <Txt label={t.timeout} value={s.timeout} set={(v) => up({ timeout: v.replace(/\D/g, "") })} placeholder="60" />
                </Grid>
                <Check label={t.rewrite} v={s.rewrite} set={(b) => up({ rewrite: b })} />
              </>
            )}
            <Grid>
              <Txt label={t.defaultService} value={s.defaultService} set={(v) => up({ defaultService: v })} />
              <Txt label={t.defaultPort} value={s.defaultPort} set={(v) => up({ defaultPort: v })} />
            </Grid>
          </Section>
        </>
      }
      code={<CodeOut value={out.yaml} c={c} label="ingress.yaml" filename={`${s.meta.name || "ingress"}-ingress.yaml`} rows={26} warnings={out.warn.map((w) => t[`w_${w}`])} note={list(s.className).length ? t.note : undefined} />}
    />
  );
}
