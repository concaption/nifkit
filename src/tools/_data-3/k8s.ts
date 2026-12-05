// docker compose file -> Kubernetes manifests (Deployment, Service, PersistentVolumeClaim, ConfigMap).
import { isObj } from "../_data-2/convert";
import { shellWords } from "./docker";

type Doc = Record<string, unknown>;
export type K8sOpts = { namespace: string; serviceType: "ClusterIP" | "NodePort" | "LoadBalancer"; storage: string; configMap: boolean; probes: boolean };

export const dns = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63) || "app";

const words = (v: unknown): string[] | undefined => (v === undefined || v === null ? undefined : Array.isArray(v) ? v.map(String) : (shellWords(String(v))[0] ?? []));

/** "1m30s" / "10s" / "500ms" -> whole seconds. */
function seconds(v: unknown): number | undefined {
  if (typeof v === "number") return Math.round(v / 1e9) || undefined;
  if (typeof v !== "string") return undefined;
  let total = 0;
  for (const m of v.matchAll(/(\d+(?:\.\d+)?)(h|ms|m|s|us|ns)/g)) total += Number(m[1]) * ({ h: 3600, m: 60, s: 1, ms: 0.001, us: 1e-6, ns: 1e-9 }[m[2] as "h"] ?? 0);
  return total ? Math.max(1, Math.round(total)) : undefined;
}

/** Compose memory ("512m", "1g", "1073741824") -> Kubernetes quantity ("512Mi"). */
function memory(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  const m = /^(\d+(?:\.\d+)?)\s*([bkmgt]?)i?b?$/i.exec(String(v).trim());
  if (!m) return String(v);
  const unit = m[2].toLowerCase();
  if (!unit || unit === "b") {
    const n = Number(m[1]);
    return n % 1048576 === 0 ? `${n / 1048576}Mi` : String(n);
  }
  return `${m[1]}${{ k: "Ki", m: "Mi", g: "Gi", t: "Ti" }[unit]}`;
}

type Port = { container: number; published?: number; protocol: string };

function parsePort(p: unknown, notes: string[], svc: string): Port | null {
  if (isObj(p)) return { container: Number(p.target), published: p.published ? Number(p.published) : undefined, protocol: String(p.protocol ?? "tcp").toUpperCase() };
  const s = String(p);
  const [spec, proto = "tcp"] = s.split("/");
  const parts = spec.split(":");
  const target = parts[parts.length - 1];
  const pub = parts.length > 1 ? parts[parts.length - 2] : undefined;
  if (target.includes("-")) {
    notes.push(`${svc}: port range ${s} skipped (list each port).`);
    return null;
  }
  return { container: Number(target), published: pub && !pub.includes("-") ? Number(pub) : undefined, protocol: proto.toUpperCase() };
}

export function composeToK8s(compose: unknown, o: K8sOpts): { docs: Doc[]; notes: string[] } {
  if (!isObj(compose) || !isObj(compose.services)) throw new Error("services");
  const notes: string[] = [];
  const docs: Doc[] = [];
  const pvcs = new Map<string, Doc>();
  const ns = o.namespace.trim() ? dns(o.namespace) : "";
  const meta = (name: string, labels?: Doc): Doc => ({ name, ...(ns ? { namespace: ns } : {}), ...(labels ? { labels } : {}) });
  if (ns) docs.push({ apiVersion: "v1", kind: "Namespace", metadata: { name: ns } });
  const topVolumes = isObj(compose.volumes) ? compose.volumes : {};
  let networksNoted = false;

  for (const [rawName, svcRaw] of Object.entries(compose.services)) {
    if (!isObj(svcRaw)) continue;
    const svc = svcRaw;
    const name = dns(rawName);
    const labels = { app: name };
    const container: Doc = { name };
    if (svc.image) container.image = String(svc.image);
    else {
      container.image = `REPLACE-ME/${name}:latest`;
      notes.push(`${rawName}: has "build" but no image. Build and push an image, then set it here.`);
    }
    const cmd = words(svc.entrypoint);
    const args = words(svc.command);
    if (cmd) container.command = cmd;
    if (args) container.args = args;
    if (svc.working_dir) container.workingDir = String(svc.working_dir);

    // Environment
    const env: [string, string][] = [];
    if (Array.isArray(svc.environment))
      for (const e of svc.environment) {
        const s = String(e);
        const i = s.indexOf("=");
        if (i < 0) notes.push(`${rawName}: ${s} has no value (it is read from the host in compose).`);
        else env.push([s.slice(0, i), s.slice(i + 1)]);
      }
    else if (isObj(svc.environment))
      for (const [k, v] of Object.entries(svc.environment)) {
        if (v === null || v === undefined) notes.push(`${rawName}: ${k} has no value (it is read from the host in compose).`);
        else env.push([k, String(v)]);
      }
    if (env.length) {
      if (o.configMap) {
        const cm = `${name}-env`;
        docs.push({ apiVersion: "v1", kind: "ConfigMap", metadata: meta(cm, labels), data: Object.fromEntries(env) });
        container.envFrom = [{ configMapRef: { name: cm } }];
      } else container.env = env.map(([n, value]) => ({ name: n, value }));
    }
    if (svc.env_file) notes.push(`${rawName}: env_file ${JSON.stringify(svc.env_file)} -> run "kubectl create configmap ${name}-env-file --from-env-file=<file>" and add it with envFrom.`);
    if (env.some(([k]) => /pass|secret|token|key/i.test(k))) notes.push(`${rawName}: some variables look secret; move them to a Secret.`);

    // Ports
    const ports: Port[] = [];
    for (const p of Array.isArray(svc.ports) ? svc.ports : []) {
      const r = parsePort(p, notes, rawName);
      if (r && r.container) ports.push(r);
    }
    for (const e of Array.isArray(svc.expose) ? svc.expose : []) {
      const r = parsePort(String(e), notes, rawName);
      if (r && r.container && !ports.some((x) => x.container === r.container)) ports.push(r);
    }
    const uniq = ports.filter((p, i) => ports.findIndex((x) => x.container === p.container && x.protocol === p.protocol) === i);
    if (uniq.length) container.ports = uniq.map((p) => ({ containerPort: p.container, ...(p.protocol !== "TCP" ? { protocol: p.protocol } : {}) }));

    // Volumes
    const mounts: Doc[] = [];
    const podVols: Doc[] = [];
    const addVol = (v: Doc, mount: Doc) => {
      if (!podVols.some((x) => x.name === v.name)) podVols.push(v);
      mounts.push(mount);
    };
    const vols = Array.isArray(svc.volumes) ? svc.volumes : [];
    vols.forEach((v, idx) => {
      let type: string, source: string | undefined, target: string, ro = false;
      if (isObj(v)) {
        type = String(v.type ?? "volume");
        source = v.source ? String(v.source) : undefined;
        target = String(v.target ?? "");
        ro = !!v.read_only;
      } else {
        const parts = String(v).split(":");
        if (parts.length === 1) [type, target] = ["volume", parts[0]];
        else {
          source = parts[0];
          target = parts[1];
          ro = (parts[2] ?? "").split(",").includes("ro");
          type = /^[./~$]/.test(source) || /^[A-Za-z]$/.test(source) ? "bind" : "volume";
        }
      }
      if (!target) return;
      if (type === "volume" && source) {
        const claim = dns(source);
        if (!pvcs.has(claim)) {
          const tv = topVolumes[source];
          if (isObj(tv) && tv.external) notes.push(`Volume ${source} is external in compose; the claim expects it to exist or be provisioned.`);
          pvcs.set(claim, { apiVersion: "v1", kind: "PersistentVolumeClaim", metadata: meta(claim), spec: { accessModes: ["ReadWriteOnce"], resources: { requests: { storage: o.storage || "1Gi" } } } });
        }
        addVol({ name: claim, persistentVolumeClaim: { claimName: claim } }, { name: claim, mountPath: target, ...(ro ? { readOnly: true } : {}) });
      } else if (type === "bind" && source) {
        const vn = `${name}-host-${idx + 1}`;
        notes.push(`${rawName}: bind mount ${source} -> ${target} became a hostPath. Use a ConfigMap, PVC or image layer in a real cluster.`);
        addVol({ name: vn, hostPath: { path: source.replace(/^\.\//, "/REPLACE-ME/") } }, { name: vn, mountPath: target, ...(ro ? { readOnly: true } : {}) });
      } else {
        const vn = `${name}-tmp-${idx + 1}`;
        addVol({ name: vn, emptyDir: type === "tmpfs" ? { medium: "Memory" } : {} }, { name: vn, mountPath: target });
      }
    });
    const tmpfs = Array.isArray(svc.tmpfs) ? svc.tmpfs : svc.tmpfs ? [svc.tmpfs] : [];
    tmpfs.forEach((p, i) => {
      const vn = `${name}-tmpfs-${i + 1}`;
      addVol({ name: vn, emptyDir: { medium: "Memory" } }, { name: vn, mountPath: String(p).split(":")[0] });
    });
    if (mounts.length) container.volumeMounts = mounts;

    // Resources
    const dep = isObj(svc.deploy) ? svc.deploy : {};
    const res = isObj(dep.resources) ? dep.resources : {};
    const lim = isObj(res.limits) ? res.limits : {};
    const req = isObj(res.reservations) ? res.reservations : {};
    const limits: Doc = {};
    const requests: Doc = {};
    if (lim.cpus ?? svc.cpus) limits.cpu = String(lim.cpus ?? svc.cpus);
    if (lim.memory ?? svc.mem_limit) limits.memory = memory(lim.memory ?? svc.mem_limit);
    if (req.cpus) requests.cpu = String(req.cpus);
    if (req.memory ?? svc.mem_reservation) requests.memory = memory(req.memory ?? svc.mem_reservation);
    if (Object.keys(limits).length || Object.keys(requests).length) container.resources = { ...(Object.keys(requests).length ? { requests } : {}), ...(Object.keys(limits).length ? { limits } : {}) };

    // Health check
    const hc = isObj(svc.healthcheck) ? svc.healthcheck : null;
    if (hc && !hc.disable && o.probes) {
      const test = hc.test;
      let exec: string[] | null = null;
      if (Array.isArray(test)) {
        const [kind, ...rest] = test.map(String);
        if (kind === "CMD") exec = rest;
        else if (kind === "CMD-SHELL") exec = ["sh", "-c", rest.join(" ")];
        else if (kind !== "NONE") exec = test.map(String);
      } else if (typeof test === "string") exec = ["sh", "-c", test];
      if (exec) {
        const probe: Doc = { exec: { command: exec } };
        if (seconds(hc.interval)) probe.periodSeconds = seconds(hc.interval);
        if (seconds(hc.timeout)) probe.timeoutSeconds = seconds(hc.timeout);
        if (hc.retries) probe.failureThreshold = Number(hc.retries);
        if (seconds(hc.start_period)) probe.initialDelaySeconds = seconds(hc.start_period);
        container.livenessProbe = probe;
        container.readinessProbe = { ...probe };
      }
    }

    // Security
    const sec: Doc = {};
    if (svc.user) {
      const [u, g] = String(svc.user).split(":");
      if (/^\d+$/.test(u)) sec.runAsUser = Number(u);
      else notes.push(`${rawName}: user "${u}" is a name; Kubernetes needs a numeric runAsUser.`);
      if (g && /^\d+$/.test(g)) sec.runAsGroup = Number(g);
    }
    if (svc.privileged) sec.privileged = true;
    if (svc.read_only) sec.readOnlyRootFilesystem = true;
    if (Array.isArray(svc.cap_add) || Array.isArray(svc.cap_drop)) sec.capabilities = { ...(Array.isArray(svc.cap_add) ? { add: svc.cap_add } : {}), ...(Array.isArray(svc.cap_drop) ? { drop: svc.cap_drop } : {}) };
    if (Object.keys(sec).length) container.securityContext = sec;
    if (svc.stdin_open) container.stdin = true;
    if (svc.tty) container.tty = true;

    const pod: Doc = { containers: [container] };
    if (svc.hostname) pod.hostname = dns(String(svc.hostname));
    if (podVols.length) pod.volumes = podVols;
    if (svc.restart === "no" || svc.restart === "on-failure") notes.push(`${rawName}: restart "${svc.restart}" has no Deployment equivalent (Pods always restart). Use a Job for run-once work.`);
    if (svc.depends_on) notes.push(`${rawName}: depends_on is not carried over; use readiness probes or init containers.`);
    if (svc.networks && !networksNoted) {
      networksNoted = true;
      notes.push("Compose networks are dropped: Services reach each other by name in the same namespace.");
    }
    const replicas = Number(dep.replicas ?? svc.scale ?? 1) || 1;
    const annotations = isObj(svc.labels) ? Object.fromEntries(Object.entries(svc.labels).map(([k, v]) => [k, String(v)])) : Array.isArray(svc.labels) ? Object.fromEntries(svc.labels.map((l) => String(l).split("=")).map(([k, ...r]) => [k, r.join("=")])) : null;
    docs.push({
      apiVersion: "apps/v1",
      kind: "Deployment",
      metadata: { ...meta(name, labels), ...(annotations && Object.keys(annotations).length ? { annotations } : {}) },
      spec: { replicas, selector: { matchLabels: labels }, template: { metadata: { labels }, spec: pod } },
    });
    if (uniq.length)
      docs.push({
        apiVersion: "v1",
        kind: "Service",
        metadata: meta(name, labels),
        spec: {
          ...(o.serviceType !== "ClusterIP" ? { type: o.serviceType } : {}),
          selector: labels,
          ports: uniq.map((p) => ({
            name: `${p.protocol.toLowerCase()}-${p.published ?? p.container}`,
            port: p.published ?? p.container,
            targetPort: p.container,
            ...(p.protocol !== "TCP" ? { protocol: p.protocol } : {}),
            ...(o.serviceType === "NodePort" && p.published && p.published >= 30000 && p.published <= 32767 ? { nodePort: p.published } : {}),
          })),
        },
      });
  }
  return { docs: [...(ns ? docs.slice(0, 1) : []), ...pvcs.values(), ...(ns ? docs.slice(1) : docs)], notes };
}
