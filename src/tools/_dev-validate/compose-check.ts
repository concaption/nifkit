// docker-compose structure checks (Compose Specification). Messages are `t` keys (d_ prefix).
import type { Issue } from "./ui";
import { isObj, loadYaml, pathStr, suggest, type Seg, type YDoc } from "./yaml";

const TOP = ["version", "name", "services", "networks", "volumes", "configs", "secrets", "include", "models"];
const SERVICE = [
  "annotations", "attach", "build", "blkio_config", "cap_add", "cap_drop", "cgroup", "cgroup_parent", "command", "configs", "container_name", "cpu_count", "cpu_percent", "cpu_shares", "cpu_period", "cpu_quota", "cpu_rt_runtime", "cpu_rt_period", "cpus", "cpuset", "credential_spec", "depends_on", "deploy", "develop", "device_cgroup_rules", "devices", "dns", "dns_opt", "dns_search", "domainname", "driver_opts", "entrypoint", "env_file", "environment", "expose", "extends", "external_links", "extra_hosts", "gpus", "group_add", "healthcheck", "hostname", "image", "init", "ipc", "isolation", "labels", "label_file", "links", "logging", "mac_address", "mem_limit", "mem_reservation", "mem_swappiness", "memswap_limit", "models", "network_mode", "networks", "oom_kill_disable", "oom_score_adj", "pid", "pids_limit", "platform", "ports", "post_start", "pre_stop", "privileged", "profiles", "provider", "pull_policy", "read_only", "restart", "runtime", "scale", "secrets", "security_opt", "shm_size", "stdin_open", "stop_grace_period", "stop_signal", "storage_opt", "sysctls", "tmpfs", "tty", "ulimits", "use_api_socket", "user", "userns_mode", "uts", "volumes", "volumes_from", "working_dir",
];
const BUILD = ["context", "dockerfile", "dockerfile_inline", "args", "ssh", "cache_from", "cache_to", "additional_contexts", "entitlements", "extra_hosts", "isolation", "privileged", "labels", "no_cache", "pull", "network", "shm_size", "target", "secrets", "tags", "ulimits", "platforms"];
const HEALTH = ["test", "interval", "timeout", "retries", "start_period", "start_interval", "disable"];
const IMAGE_RE = /^(?:(?:[a-zA-Z0-9-]+\.)*[a-zA-Z0-9-]+(?::\d+)?\/)?[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*(?:\/[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*)*(?::[\w][\w.-]{0,127})?(?:@sha256:[a-f0-9]{64})?$/;
const DURATION = /^(\d+(\.\d+)?(us|ms|s|m|h))+$/;

function portOk(n: string) {
  return /^\d+$/.test(n) && +n >= 0 && +n <= 65535;
}
function rangeOk(s: string) {
  const [a, b] = s.split("-");
  return portOk(a) && (b === undefined || (portOk(b) && +b >= +a));
}

export async function checkCompose(text: string) {
  const { docs, issues } = await loadYaml(text);
  const out: Issue[] = [...issues];
  const doc: YDoc | undefined = docs[0];
  const stats = { services: 0, networks: 0, volumes: 0 };
  if (!doc || issues.some((i) => i.severity === "error")) return { issues: out, stats };
  const add = (severity: Issue["severity"], code: string, path: Seg[], vars: Record<string, string | number> = {}) => out.push({ severity, code, vars, path: pathStr(path), ...doc.at(path) });
  const root = doc.value;
  if (!isObj(root)) {
    add("error", "d_notMap", []);
    return { issues: out, stats };
  }
  for (const k of Object.keys(root)) {
    if (k.startsWith("x-")) continue;
    if (!TOP.includes(k)) {
      const s = suggest(k, TOP);
      add("error", s ? "d_unknownTopHint" : "d_unknownTop", [k], { k, s });
    }
  }
  if ("version" in root) add("warning", "d_version", ["version"]);
  if (!("services" in root) && !("include" in root)) add("error", "d_noServices", []);
  const services = root.services;
  if ("services" in root && !isObj(services)) {
    add("error", "d_servicesMap", ["services"]);
    return { issues: out, stats };
  }
  const nets = isObj(root.networks) ? Object.keys(root.networks) : [];
  const vols = isObj(root.volumes) ? Object.keys(root.volumes) : [];
  const secrets = isObj(root.secrets) ? Object.keys(root.secrets) : [];
  const configs = isObj(root.configs) ? Object.keys(root.configs) : [];
  stats.networks = nets.length;
  stats.volumes = vols.length;
  const names = isObj(services) ? Object.keys(services) : [];
  stats.services = names.length;
  const hostPorts = new Map<string, string>();
  const containerNames = new Map<string, string>();
  for (const name of names) {
    const sp: Seg[] = ["services", name];
    const s = (services as Record<string, unknown>)[name];
    if (!/^[a-zA-Z0-9._-]+$/.test(name)) add("error", "d_serviceName", sp, { name });
    if (!isObj(s)) {
      add("error", "d_serviceMap", sp, { name });
      continue;
    }
    for (const k of Object.keys(s)) {
      if (k.startsWith("x-")) continue;
      if (!SERVICE.includes(k)) {
        const hint = suggest(k, SERVICE);
        add("error", hint ? "d_unknownKeyHint" : "d_unknownKey", [...sp, k], { k, name, s: hint });
      }
    }
    if (!("image" in s) && !("build" in s) && !("extends" in s) && !("provider" in s)) add("error", "d_noImage", sp, { name });
    if (typeof s.image === "string") {
      const img = s.image;
      if (!/\$\{?/.test(img) && !IMAGE_RE.test(img)) add("error", "d_badImage", [...sp, "image"], { img });
      else if (/:latest$/.test(img) || (!/[:@]/.test(img.split("/").pop() ?? "") && !/\$/.test(img))) add("info", "d_latest", [...sp, "image"], { img });
    } else if ("image" in s) add("error", "d_imageString", [...sp, "image"]);
    if (isObj(s.build)) {
      for (const k of Object.keys(s.build)) if (!BUILD.includes(k) && !k.startsWith("x-")) add("error", "d_unknownBuild", [...sp, "build", k], { k });
    } else if ("build" in s && typeof s.build !== "string") add("error", "d_buildType", [...sp, "build"]);
    // ports
    if ("ports" in s) {
      if (!Array.isArray(s.ports)) add("error", "d_portsList", [...sp, "ports"]);
      else
        s.ports.forEach((p, i) => {
          const pp: Seg[] = [...sp, "ports", i];
          if (typeof p === "number") {
            if (!portOk(String(p))) add("error", "d_badPort", pp, { p });
            return;
          }
          if (isObj(p)) {
            if (!("target" in p)) add("error", "d_portTarget", pp);
            for (const k of Object.keys(p)) if (!["name", "target", "published", "host_ip", "protocol", "app_protocol", "mode"].includes(k)) add("error", "d_portKey", [...pp, k], { k });
            if (p.protocol && !["tcp", "udp", "sctp"].includes(String(p.protocol))) add("error", "d_protocol", [...pp, "protocol"], { v: String(p.protocol) });
            if (p.published != null) {
              const k = String(p.published);
              if (hostPorts.has(k)) add("warning", "d_dupHostPort", pp, { p: k, other: hostPorts.get(k)! });
              hostPorts.set(k, name);
            }
            return;
          }
          if (typeof p !== "string") return add("error", "d_badPort", pp, { p: String(p) });
          const m = /^(?:(\[[0-9a-fA-F:]+\]|[\d.]+|\$\{[^}]+\}):)?(?:([\d-]*|\$\{[^}]+\}):)?([\d-]+|\$\{[^}]+\})(?:\/(tcp|udp|sctp))?$/.exec(p);
          if (!m || p.includes("${")) {
            if (!m && !p.includes("${")) add("error", "d_badPort", pp, { p });
            return;
          }
          let [, ip, host, cont] = m;
          if (ip && host === undefined && !ip.includes(".") && !ip.startsWith("[")) {
            host = ip;
            ip = "";
          }
          if (ip && !host && ip.includes(".") && !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) add("error", "d_badPort", pp, { p });
          if (host && !rangeOk(host)) add("error", "d_badPort", pp, { p });
          if (!rangeOk(cont)) add("error", "d_badPort", pp, { p });
          if (host) {
            const key = `${ip ?? ""}${host}/${m[4] ?? "tcp"}`;
            if (hostPorts.has(key)) add("warning", "d_dupHostPort", pp, { p: host, other: hostPorts.get(key)! });
            hostPorts.set(key, name);
          }
        });
    }
    if ("expose" in s && Array.isArray(s.expose)) s.expose.forEach((e, i) => !rangeOk(String(e).replace(/\/(tcp|udp|sctp)$/, "")) && add("error", "d_badPort", [...sp, "expose", i], { p: String(e) }));
    // depends_on
    if ("depends_on" in s) {
      const dep = s.depends_on;
      const list = Array.isArray(dep) ? dep.map(String) : isObj(dep) ? Object.keys(dep) : null;
      if (!list) add("error", "d_dependsType", [...sp, "depends_on"]);
      else
        list.forEach((d, i) => {
          const at: Seg[] = [...sp, "depends_on", Array.isArray(dep) ? i : d];
          if (!names.includes(d)) add("error", "d_unknownDep", at, { d });
          if (d === name) add("error", "d_selfDep", at);
          if (isObj(dep) && isObj(dep[d])) {
            const cond = (dep[d] as Record<string, unknown>).condition;
            if (cond && !["service_started", "service_healthy", "service_completed_successfully"].includes(String(cond))) add("error", "d_condition", [...at, "condition"], { v: String(cond) });
            if (cond === "service_healthy" && isObj(services) && isObj((services as Record<string, unknown>)[d]) && !("healthcheck" in ((services as Record<string, Record<string, unknown>>)[d]))) add("warning", "d_noHealth", at, { d });
          }
        });
    }
    // networks
    if ("networks" in s) {
      const n = s.networks;
      const list = Array.isArray(n) ? n.map(String) : isObj(n) ? Object.keys(n) : [];
      list.forEach((x) => x !== "default" && !nets.includes(x) && add("error", "d_unknownNet", [...sp, "networks"], { n: x }));
      if (s.network_mode) add("error", "d_netMode", [...sp, "network_mode"]);
    }
    // volumes
    if (Array.isArray(s.volumes))
      s.volumes.forEach((v, i) => {
        const at: Seg[] = [...sp, "volumes", i];
        if (typeof v === "string") {
          const parts = v.split(":");
          if (parts.length > 3 && !/^[a-zA-Z]:\\/.test(v)) add("error", "d_badVolume", at, { v });
          const src = parts.length > 1 ? parts[0] : "";
          if (src && !/^[./~$]/.test(src) && !/^[a-zA-Z]:[\\/]/.test(src) && !src.startsWith("/") && !vols.includes(src)) add("error", "d_unknownVolume", at, { v: src });
          if (parts[2] && !/^(ro|rw|z|Z|cached|delegated|consistent|nocopy)(,(ro|rw|z|Z|cached|delegated|consistent|nocopy))*$/.test(parts[2])) add("error", "d_volumeMode", at, { m: parts[2] });
          if (parts.length > 1 && !parts[1].startsWith("/") && !/^[a-zA-Z]:/.test(parts[1]) && !parts[1].startsWith("$")) add("error", "d_volumeTarget", at, { v });
        } else if (isObj(v)) {
          if (!v.target) add("error", "d_volumeTargetMissing", at);
          if (v.type && !["volume", "bind", "tmpfs", "npipe", "cluster", "image"].includes(String(v.type))) add("error", "d_volumeType", at, { v: String(v.type) });
          if (v.type === "volume" && v.source && !vols.includes(String(v.source))) add("error", "d_unknownVolume", at, { v: String(v.source) });
        }
      });
    for (const [key, list] of [
      ["secrets", secrets],
      ["configs", configs],
    ] as const) {
      const val = s[key];
      if (Array.isArray(val))
        val.forEach((x, i) => {
          const ref = typeof x === "string" ? x : isObj(x) ? String(x.source ?? "") : "";
          if (ref && !list.includes(ref)) add("error", key === "secrets" ? "d_unknownSecret" : "d_unknownConfig", [...sp, key, i], { v: ref });
        });
    }
    // environment
    if ("environment" in s) {
      const env = s.environment;
      if (Array.isArray(env)) {
        const seen = new Set<string>();
        env.forEach((e, i) => {
          if (typeof e !== "string") return add("error", "d_envItem", [...sp, "environment", i]);
          const k = e.split("=")[0];
          if (seen.has(k)) add("warning", "d_envDup", [...sp, "environment", i], { k });
          seen.add(k);
          if (/\s/.test(k)) add("error", "d_envKey", [...sp, "environment", i], { k });
        });
      } else if (isObj(env)) {
        for (const [k, v] of Object.entries(env)) if (v !== null && typeof v === "object") add("error", "d_envValue", [...sp, "environment", k], { k });
      } else add("error", "d_envType", [...sp, "environment"]);
      const secretish = (Array.isArray(env) ? env.map((e) => String(e)) : isObj(env) ? Object.entries(env).map(([k, v]) => `${k}=${v ?? ""}`) : []).filter((e) => /^(\w*(PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY)\w*)=(?!\$)(.+)$/i.test(e));
      if (secretish.length) add("warning", "d_secretInEnv", [...sp, "environment"], { k: secretish.map((e) => e.split("=")[0]).join(", ") });
    }
    if (s.restart !== undefined && !/^(no|always|unless-stopped|on-failure(:\d+)?)$/.test(String(s.restart))) add("error", "d_restart", [...sp, "restart"], { v: String(s.restart) });
    if (s.restart === false) add("error", "d_restartQuote", [...sp, "restart"]);
    if (s.pull_policy !== undefined && !["always", "never", "missing", "if_not_present", "build", "daily", "weekly"].includes(String(s.pull_policy)) && !/^every_/.test(String(s.pull_policy))) add("error", "d_pull", [...sp, "pull_policy"], { v: String(s.pull_policy) });
    if (typeof s.container_name === "string") {
      if (containerNames.has(s.container_name)) add("error", "d_dupContainer", [...sp, "container_name"], { v: s.container_name, other: containerNames.get(s.container_name)! });
      containerNames.set(s.container_name, name);
      const replicas = isObj(s.deploy) ? Number((s.deploy as Record<string, unknown>).replicas ?? 1) : Number(s.scale ?? 1);
      if (replicas > 1) add("error", "d_containerScale", [...sp, "container_name"]);
    }
    if (isObj(s.healthcheck)) {
      const h = s.healthcheck;
      for (const k of Object.keys(h)) if (!HEALTH.includes(k)) add("error", "d_healthKey", [...sp, "healthcheck", k], { k });
      if (Array.isArray(h.test) && !["NONE", "CMD", "CMD-SHELL"].includes(String(h.test[0]))) add("error", "d_healthTest", [...sp, "healthcheck", "test"]);
      for (const k of ["interval", "timeout", "start_period", "start_interval"]) if (h[k] != null && !DURATION.test(String(h[k]))) add("error", "d_duration", [...sp, "healthcheck", k], { k, v: String(h[k]) });
    }
    if (s.stop_grace_period != null && !DURATION.test(String(s.stop_grace_period))) add("error", "d_duration", [...sp, "stop_grace_period"], { k: "stop_grace_period", v: String(s.stop_grace_period) });
    if ("links" in s) add("info", "d_links", [...sp, "links"]);
    if (s.privileged === true) add("warning", "d_privileged", [...sp, "privileged"]);
    if (Array.isArray(s.volumes) && s.volumes.some((v) => String(isObj(v) ? v.source : v).includes("/var/run/docker.sock"))) add("warning", "d_dockerSock", [...sp, "volumes"]);
    if ("extends" in s && isObj(s.extends) && !s.extends.file && !names.includes(String(s.extends.service))) add("error", "d_unknownDep", [...sp, "extends"], { d: String(s.extends.service) });
  }
  // depends_on cycles
  const deps = (n: string): string[] => {
    const s = isObj(services) ? (services as Record<string, unknown>)[n] : null;
    if (!isObj(s)) return [];
    const d = s.depends_on;
    return Array.isArray(d) ? d.map(String) : isObj(d) ? Object.keys(d) : [];
  };
  const state = new Map<string, number>();
  const visit = (n: string, chain: string[]): boolean => {
    if (state.get(n) === 1) {
      add("error", "d_cycle", ["services", n, "depends_on"], { c: [...chain.slice(chain.indexOf(n)), n].join(" -> ") });
      return true;
    }
    if (state.get(n) === 2) return false;
    state.set(n, 1);
    for (const d of deps(n)) if (names.includes(d) && visit(d, [...chain, n])) return true;
    state.set(n, 2);
    return false;
  };
  for (const n of names) if (visit(n, [])) break;
  // unused top-level
  const usedNets = new Set<string>();
  const usedVols = new Set<string>();
  for (const n of names) {
    const s = (services as Record<string, Record<string, unknown>>)[n];
    if (!isObj(s)) continue;
    const ns = s.networks;
    (Array.isArray(ns) ? ns.map(String) : isObj(ns) ? Object.keys(ns) : []).forEach((x) => usedNets.add(x));
    if (Array.isArray(s.volumes)) s.volumes.forEach((v) => usedVols.add(typeof v === "string" ? v.split(":")[0] : isObj(v) ? String(v.source ?? "") : ""));
  }
  for (const n of nets) if (!usedNets.has(n) && n !== "default") add("info", "d_unusedNet", ["networks", n], { n });
  for (const v of vols) if (!usedVols.has(v)) add("info", "d_unusedVol", ["volumes", v], { v });
  out.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  return { issues: out, stats };
}
