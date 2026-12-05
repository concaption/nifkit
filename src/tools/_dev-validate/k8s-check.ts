// Kubernetes manifest checks: apiVersion/kind pairs (incl. removed APIs), required fields per kind,
// selector/label agreement, container basics and common mistakes. Messages are `t` keys (k_ prefix).
import type { Issue } from "./ui";
import { isObj, loadYaml, pathStr, type Seg } from "./yaml";

const API: Record<string, string> = {
  Pod: "v1", Service: "v1", ConfigMap: "v1", Secret: "v1", Namespace: "v1", PersistentVolumeClaim: "v1", PersistentVolume: "v1", ServiceAccount: "v1", LimitRange: "v1", ResourceQuota: "v1", Endpoints: "v1", ReplicationController: "v1", Node: "v1", Event: "v1", List: "v1",
  Deployment: "apps/v1", StatefulSet: "apps/v1", DaemonSet: "apps/v1", ReplicaSet: "apps/v1", ControllerRevision: "apps/v1",
  Job: "batch/v1", CronJob: "batch/v1",
  Ingress: "networking.k8s.io/v1", IngressClass: "networking.k8s.io/v1", NetworkPolicy: "networking.k8s.io/v1",
  HorizontalPodAutoscaler: "autoscaling/v2",
  Role: "rbac.authorization.k8s.io/v1", ClusterRole: "rbac.authorization.k8s.io/v1", RoleBinding: "rbac.authorization.k8s.io/v1", ClusterRoleBinding: "rbac.authorization.k8s.io/v1",
  PodDisruptionBudget: "policy/v1", StorageClass: "storage.k8s.io/v1", CSIDriver: "storage.k8s.io/v1", VolumeAttachment: "storage.k8s.io/v1",
  CustomResourceDefinition: "apiextensions.k8s.io/v1", PriorityClass: "scheduling.k8s.io/v1", RuntimeClass: "node.k8s.io/v1", Lease: "coordination.k8s.io/v1",
  MutatingWebhookConfiguration: "admissionregistration.k8s.io/v1", ValidatingWebhookConfiguration: "admissionregistration.k8s.io/v1", EndpointSlice: "discovery.k8s.io/v1", CertificateSigningRequest: "certificates.k8s.io/v1",
};
const REMOVED: Record<string, string> = {
  "extensions/v1beta1": "1.16/1.22", "apps/v1beta1": "1.16", "apps/v1beta2": "1.16", "batch/v1beta1": "1.25", "networking.k8s.io/v1beta1": "1.22", "autoscaling/v2beta1": "1.25", "autoscaling/v2beta2": "1.26", "policy/v1beta1": "1.25", "rbac.authorization.k8s.io/v1beta1": "1.22", "apiextensions.k8s.io/v1beta1": "1.22", "storage.k8s.io/v1beta1": "1.22", "scheduling.k8s.io/v1beta1": "1.22", "admissionregistration.k8s.io/v1beta1": "1.22", "discovery.k8s.io/v1beta1": "1.25", "flowcontrol.apiserver.k8s.io/v1beta1": "1.26",
};
const TOP = ["apiVersion", "kind", "metadata", "spec", "status", "data", "stringData", "binaryData", "type", "immutable", "rules", "subjects", "roleRef", "aggregationRule", "items", "webhooks", "provisioner", "parameters", "reclaimPolicy", "volumeBindingMode", "allowVolumeExpansion", "mountOptions", "allowedTopologies", "secrets", "imagePullSecrets", "automountServiceAccountToken", "value", "globalDefault", "description", "preemptionPolicy", "handler", "overhead", "scheduling", "endpoints", "addressType", "ports", "subsets"];
const WORKLOAD = ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Job", "CronJob", "ReplicationController"];
const DNS1123_SUB = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/;
const DNS1123_LABEL = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;
const LABEL_VALUE = /^(([A-Za-z0-9][-A-Za-z0-9_.]*)?[A-Za-z0-9])?$/;
const QTY = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+|[KMGTPE]i?|[mkMGTPE]|n|u)?$/i;

export type K8sStats = { docs: number; kinds: string };

export async function checkK8s(text: string, opts: { practice: boolean }) {
  const { docs, issues } = await loadYaml(text);
  const out: Issue[] = [...issues];
  const kinds: string[] = [];
  if (issues.some((i) => i.severity === "error")) return { issues: out, stats: { docs: docs.length, kinds: "" } };
  let n = 0;
  for (const doc of docs) {
    if (doc.value == null) continue;
    n++;
    const add = (severity: Issue["severity"], code: string, path: Seg[], vars: Record<string, string | number> = {}) => out.push({ severity, code, vars: { ...vars, doc: n }, path: `#${n} ${pathStr(path)}`.trim(), ...doc.at(path) });
    const o = doc.value;
    if (!isObj(o)) {
      add("error", "k_notMap", []);
      continue;
    }
    const kind = typeof o.kind === "string" ? o.kind : "";
    const api = typeof o.apiVersion === "string" ? o.apiVersion : "";
    if (!o.apiVersion) add("error", "k_noApi", []);
    if (!o.kind) add("error", "k_noKind", []);
    if (kind) kinds.push(kind);
    for (const k of Object.keys(o)) if (!TOP.includes(k)) add("warning", "k_unknownTop", [k], { k });
    if (api && REMOVED[api]) add("error", "k_removedApi", ["apiVersion"], { api, v: REMOVED[api], want: API[kind] ?? "" });
    else if (kind && API[kind] && api && api !== API[kind] && !(kind === "HorizontalPodAutoscaler" && api === "autoscaling/v1")) add("error", "k_wrongApi", ["apiVersion"], { api, kind, want: API[kind] });
    else if (kind && !API[kind] && api && !api.includes(".")) add("warning", "k_unknownKind", ["kind"], { kind });
    if (kind === "List") {
      if (!Array.isArray(o.items)) add("error", "k_listItems", ["items"]);
      continue;
    }
    // metadata
    const md = o.metadata;
    if (!isObj(md)) add("error", "k_noMetadata", []);
    else {
      const name = md.name;
      if (!name && !md.generateName) add("error", "k_noName", ["metadata"]);
      else if (typeof name === "string") {
        const re = ["Service", "Namespace", "ConfigMap"].includes(kind) && kind !== "ConfigMap" ? DNS1123_LABEL : DNS1123_SUB;
        if (!re.test(name) || name.length > (re === DNS1123_LABEL ? 63 : 253)) add("error", "k_badName", ["metadata", "name"], { name });
      } else if (name !== undefined) add("error", "k_nameString", ["metadata", "name"]);
      if (typeof md.namespace === "string" && !DNS1123_LABEL.test(md.namespace)) add("error", "k_badNs", ["metadata", "namespace"], { ns: md.namespace });
      for (const field of ["labels", "annotations"] as const) {
        const m = md[field];
        if (m === undefined) continue;
        if (!isObj(m)) {
          add("error", "k_mapField", ["metadata", field], { f: field });
          continue;
        }
        for (const [k, v] of Object.entries(m)) {
          if (typeof v !== "string") add("error", "k_stringValue", ["metadata", field, k], { k });
          else if (field === "labels" && (!LABEL_VALUE.test(v) || v.length > 63)) add("error", "k_labelValue", ["metadata", field, k], { k, v });
          const nm = k.split("/").pop() ?? "";
          if (!/^[A-Za-z0-9]([-A-Za-z0-9_.]*[A-Za-z0-9])?$/.test(nm) || nm.length > 63) add("error", "k_labelKey", ["metadata", field, k], { k });
        }
      }
    }
    const spec = o.spec;
    // ConfigMap / Secret
    if (kind === "ConfigMap" || kind === "Secret") {
      for (const f of ["data", "stringData"]) {
        if (!isObj(o[f])) continue;
        for (const [k, v] of Object.entries(o[f] as Record<string, unknown>)) {
          if (typeof v !== "string") add("error", "k_dataString", [f, k], { k });
          if (!/^[-._a-zA-Z0-9]+$/.test(k)) add("error", "k_dataKey", [f, k], { k });
          if (kind === "Secret" && f === "data" && typeof v === "string" && !/^[A-Za-z0-9+/\s]*={0,2}$/.test(v)) add("error", "k_base64", [f, k], { k });
        }
      }
      continue;
    }
    if (["Role", "ClusterRole"].includes(kind) && Array.isArray(o.rules))
      o.rules.forEach((r, i) => {
        if (!isObj(r)) return;
        if (!Array.isArray(r.verbs)) add("error", "k_verbs", ["rules", i]);
        if (opts.practice && Array.isArray(r.verbs) && r.verbs.includes("*") && Array.isArray(r.resources) && r.resources.includes("*")) add("warning", "k_wildcardRbac", ["rules", i]);
      });
    if (["RoleBinding", "ClusterRoleBinding"].includes(kind)) {
      if (!isObj(o.roleRef)) add("error", "k_roleRef", []);
      else for (const f of ["apiGroup", "kind", "name"]) if (!(o.roleRef as Record<string, unknown>)[f]) add("error", "k_required", ["roleRef"], { f: `roleRef.${f}` });
    }
    if (["Namespace", "ServiceAccount", "Role", "ClusterRole", "RoleBinding", "ClusterRoleBinding", "StorageClass", "PriorityClass", "Endpoints", "EndpointSlice", "LimitRange", "ResourceQuota"].includes(kind)) continue;
    if (!isObj(spec)) {
      if (kind && API[kind] && !["Event", "Node"].includes(kind)) add("error", "k_noSpec", [], { kind });
      continue;
    }
    if (kind === "Service") {
      const type = spec.type ?? "ClusterIP";
      if (!["ClusterIP", "NodePort", "LoadBalancer", "ExternalName"].includes(String(type))) add("error", "k_svcType", ["spec", "type"], { v: String(type) });
      if (type === "ExternalName" && !spec.externalName) add("error", "k_required", ["spec"], { f: "spec.externalName" });
      if (type !== "ExternalName") {
        if (!Array.isArray(spec.ports) || !spec.ports.length) add("error", "k_svcPorts", ["spec"]);
        else {
          const multi = spec.ports.length > 1;
          spec.ports.forEach((p, i) => {
            if (!isObj(p)) return;
            if (!Number.isInteger(p.port) || (p.port as number) < 1 || (p.port as number) > 65535) add("error", "k_port", ["spec", "ports", i], { f: "port" });
            if (multi && !p.name) add("error", "k_portName", ["spec", "ports", i]);
            if (p.nodePort != null && (type === "ClusterIP" || Number(p.nodePort) < 30000 || Number(p.nodePort) > 32767)) add("error", "k_nodePort", ["spec", "ports", i, "nodePort"]);
            if (p.protocol && !["TCP", "UDP", "SCTP"].includes(String(p.protocol))) add("error", "k_protocol", ["spec", "ports", i, "protocol"], { v: String(p.protocol) });
          });
        }
        if (!spec.selector && opts.practice) add("info", "k_noSelector", ["spec"]);
      }
      continue;
    }
    if (kind === "Ingress") {
      const rules = spec.rules;
      if (!Array.isArray(rules) && !spec.defaultBackend) add("error", "k_ingressRules", ["spec"]);
      if (Array.isArray(rules))
        rules.forEach((r, i) => {
          if (!isObj(r) || !isObj(r.http)) return;
          const paths = (r.http as Record<string, unknown>).paths;
          if (!Array.isArray(paths)) return add("error", "k_required", ["spec", "rules", i, "http"], { f: "http.paths" });
          paths.forEach((p, j) => {
            const at: Seg[] = ["spec", "rules", i, "http", "paths", j];
            if (!isObj(p)) return;
            if (!p.pathType) add("error", "k_pathType", at);
            else if (!["Exact", "Prefix", "ImplementationSpecific"].includes(String(p.pathType))) add("error", "k_pathTypeValue", [...at, "pathType"], { v: String(p.pathType) });
            const b = p.backend;
            if (!isObj(b)) add("error", "k_required", at, { f: "backend" });
            else if (b.serviceName || b.servicePort) add("error", "k_oldBackend", [...at, "backend"]);
            else if (isObj(b.service) && !isObj((b.service as Record<string, unknown>).port)) add("error", "k_required", [...at, "backend", "service"], { f: "service.port (number or name)" });
          });
        });
      continue;
    }
    if (kind === "HorizontalPodAutoscaler") {
      if (!isObj(spec.scaleTargetRef)) add("error", "k_required", ["spec"], { f: "spec.scaleTargetRef" });
      if (!spec.maxReplicas) add("error", "k_required", ["spec"], { f: "spec.maxReplicas" });
      if (Number(spec.minReplicas ?? 1) > Number(spec.maxReplicas)) add("error", "k_minMax", ["spec"]);
      continue;
    }
    if (kind === "PersistentVolumeClaim") {
      if (!Array.isArray(spec.accessModes)) add("error", "k_required", ["spec"], { f: "spec.accessModes" });
      const storage = isObj(spec.resources) && isObj((spec.resources as Record<string, unknown>).requests) ? ((spec.resources as Record<string, Record<string, unknown>>).requests.storage as unknown) : undefined;
      if (storage === undefined) add("error", "k_required", ["spec"], { f: "spec.resources.requests.storage" });
      else if (!QTY.test(String(storage))) add("error", "k_quantity", ["spec", "resources", "requests", "storage"], { v: String(storage) });
      continue;
    }
    // Workloads and pods
    let podSpec: unknown = null;
    let podPath: Seg[] = [];
    if (kind === "Pod") {
      podSpec = spec;
      podPath = ["spec"];
    } else if (WORKLOAD.includes(kind)) {
      let s: Record<string, unknown> = spec;
      let base: Seg[] = ["spec"];
      if (kind === "CronJob") {
        if (!spec.schedule) add("error", "k_required", ["spec"], { f: "spec.schedule" });
        else if (!/^@(yearly|annually|monthly|weekly|daily|midnight|hourly)$/.test(String(spec.schedule)) && String(spec.schedule).trim().split(/\s+/).length !== 5) add("error", "k_cron", ["spec", "schedule"], { v: String(spec.schedule) });
        if (spec.concurrencyPolicy && !["Allow", "Forbid", "Replace"].includes(String(spec.concurrencyPolicy))) add("error", "k_enum", ["spec", "concurrencyPolicy"], { f: "concurrencyPolicy", v: String(spec.concurrencyPolicy) });
        const jt = spec.jobTemplate;
        if (!isObj(jt) || !isObj(jt.spec)) {
          add("error", "k_required", ["spec"], { f: "spec.jobTemplate.spec" });
          continue;
        }
        s = jt.spec as Record<string, unknown>;
        base = ["spec", "jobTemplate", "spec"];
      }
      const tpl = s.template;
      if (!isObj(tpl)) {
        add("error", "k_required", base, { f: `${pathStr(base)}.template` });
        continue;
      }
      if (["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet"].includes(kind)) {
        const sel = s.selector;
        const tl = isObj(tpl.metadata) && isObj((tpl.metadata as Record<string, unknown>).labels) ? ((tpl.metadata as Record<string, unknown>).labels as Record<string, unknown>) : {};
        if (!isObj(sel)) add("error", "k_selector", base);
        else if (isObj(sel.matchLabels)) {
          for (const [k, v] of Object.entries(sel.matchLabels as Record<string, unknown>)) if (tl[k] !== v) add("error", "k_selectorMismatch", [...base, "selector", "matchLabels", k], { k, v: String(v) });
        }
        if (s.replicas !== undefined && (!Number.isInteger(s.replicas) || (s.replicas as number) < 0)) add("error", "k_replicas", [...base, "replicas"]);
        if (kind === "StatefulSet" && !s.serviceName && opts.practice) add("info", "k_serviceName", base);
      }
      podSpec = tpl.spec;
      podPath = [...base, "template", "spec"];
      if (!isObj(podSpec)) {
        add("error", "k_required", [...base, "template"], { f: "template.spec" });
        continue;
      }
      if ((kind === "Job" || kind === "CronJob") && !["Never", "OnFailure"].includes(String((podSpec as Record<string, unknown>).restartPolicy))) add("error", "k_jobRestart", podPath);
    }
    if (isObj(podSpec)) checkPod(podSpec, podPath, add, opts);
  }
  out.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  const counts = new Map<string, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  return { issues: out, stats: { docs: n, kinds: [...counts].map(([k, c]) => (c > 1 ? `${k} x${c}` : k)).join(", ") } };
}

function checkPod(ps: Record<string, unknown>, base: Seg[], add: (s: Issue["severity"], code: string, path: Seg[], vars?: Record<string, string | number>) => void, opts: { practice: boolean }) {
  if (ps.restartPolicy && !["Always", "OnFailure", "Never"].includes(String(ps.restartPolicy))) add("error", "k_enum", [...base, "restartPolicy"], { f: "restartPolicy", v: String(ps.restartPolicy) });
  const volNames = Array.isArray(ps.volumes) ? ps.volumes.map((v) => (isObj(v) ? String(v.name) : "")) : [];
  for (const field of ["initContainers", "containers"] as const) {
    const list = ps[field];
    if (field === "containers" && (!Array.isArray(list) || !list.length)) {
      add("error", "k_containers", base);
      continue;
    }
    if (!Array.isArray(list)) continue;
    const seen = new Set<string>();
    list.forEach((ct, i) => {
      const at: Seg[] = [...base, field, i];
      if (!isObj(ct)) return;
      const name = String(ct.name ?? "");
      if (!ct.name) add("error", "k_required", at, { f: "name" });
      else if (!DNS1123_LABEL.test(name)) add("error", "k_badName", [...at, "name"], { name });
      if (seen.has(name)) add("error", "k_dupContainer", [...at, "name"], { name });
      seen.add(name);
      if (!ct.image) add("error", "k_required", at, { f: "image" });
      else if (typeof ct.image === "string" && opts.practice && (/:latest$/.test(ct.image) || !/[:@]/.test(ct.image.split("/").pop() ?? ""))) add("warning", "k_latest", [...at, "image"], { img: ct.image });
      if (ct.imagePullPolicy && !["Always", "IfNotPresent", "Never"].includes(String(ct.imagePullPolicy))) add("error", "k_enum", [...at, "imagePullPolicy"], { f: "imagePullPolicy", v: String(ct.imagePullPolicy) });
      if (Array.isArray(ct.ports))
        ct.ports.forEach((p, j) => {
          if (!isObj(p)) return;
          const cp = p.containerPort;
          if (!Number.isInteger(cp) || (cp as number) < 1 || (cp as number) > 65535) add("error", "k_port", [...at, "ports", j], { f: "containerPort" });
          if (p.name && (String(p.name).length > 15 || !/^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/.test(String(p.name)))) add("error", "k_portNameFmt", [...at, "ports", j, "name"], { v: String(p.name) });
        });
      if (Array.isArray(ct.env))
        ct.env.forEach((e, j) => {
          if (!isObj(e)) return;
          if (!e.name) add("error", "k_required", [...at, "env", j], { f: "name" });
          if ("value" in e && typeof e.value !== "string") add("error", "k_envString", [...at, "env", j, "value"], { k: String(e.name ?? "") });
          if (opts.practice && "value" in e && /(PASSWORD|SECRET|TOKEN|API_KEY)/i.test(String(e.name)) && e.value) add("warning", "k_secretEnv", [...at, "env", j], { k: String(e.name) });
        });
      else if (ct.env !== undefined) add("error", "k_envList", [...at, "env"]);
      if (isObj(ct.resources)) {
        for (const g of ["limits", "requests"]) {
          const m = (ct.resources as Record<string, unknown>)[g];
          if (isObj(m)) for (const [k, v] of Object.entries(m)) if (!QTY.test(String(v))) add("error", "k_quantity", [...at, "resources", g, k], { v: String(v) });
        }
      } else if (opts.practice && field === "containers") add("info", "k_noResources", at, { name });
      if (Array.isArray(ct.volumeMounts))
        ct.volumeMounts.forEach((m, j) => {
          if (!isObj(m)) return;
          if (!m.mountPath) add("error", "k_required", [...at, "volumeMounts", j], { f: "mountPath" });
          if (m.name && !volNames.includes(String(m.name))) add("error", "k_unknownVolume", [...at, "volumeMounts", j, "name"], { v: String(m.name) });
        });
      if (opts.practice && field === "containers" && !ct.livenessProbe && !ct.readinessProbe) add("info", "k_noProbes", at, { name });
      if (opts.practice && isObj(ct.securityContext) && (ct.securityContext as Record<string, unknown>).privileged === true) add("warning", "k_privileged", [...at, "securityContext"]);
      if (Array.isArray(ct.command) && ct.command.some((x) => typeof x !== "string")) add("error", "k_stringList", [...at, "command"], { f: "command" });
      if (Array.isArray(ct.args) && ct.args.some((x) => typeof x !== "string")) add("error", "k_stringList", [...at, "args"], { f: "args" });
    });
  }
}
