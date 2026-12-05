// docker run command(s) -> docker compose services.

/** Split a shell command into words: quotes, escapes and backslash-newline continuations. */
export function shellWords(src: string): string[][] {
  const cmds: string[][] = [[]];
  let cur = "";
  let has = false;
  let q: string | null = null;
  const push = () => {
    if (has) cmds[cmds.length - 1].push(cur);
    cur = "";
    has = false;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === q) q = null;
      else if (ch === "\\" && q === '"' && /["\\$`]/.test(src[i + 1] ?? "")) cur += src[++i];
      else cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      q = ch;
      has = true;
    } else if (ch === "\\") {
      const next = src[i + 1];
      if (next === "\n" || (next === "\r" && src[i + 2] === "\n")) i += next === "\r" ? 2 : 1;
      else if (next === "`" || next === undefined) i++;
      else {
        cur += next;
        has = true;
        i++;
      }
    } else if (ch === "`" && /\s|$/.test(src[i + 1] ?? "")) {
      // PowerShell line continuation
      if (src[i + 1] === "\n" || src[i + 1] === "\r") i++;
    } else if (ch === "^" && (src[i + 1] === "\n" || src[i + 1] === "\r")) {
      // cmd.exe line continuation
      i++;
    } else if (ch === "#" && !has) {
      while (i < src.length && src[i] !== "\n") i++;
      i--;
    } else if (ch === "\n" || ch === ";" || (ch === "&" && src[i + 1] === "&")) {
      push();
      if (ch === "&") i++;
      cmds.push([]);
    } else if (/\s/.test(ch)) push();
    else {
      cur += ch;
      has = true;
    }
  }
  push();
  return cmds.filter((c) => c.length);
}

type Svc = Record<string, unknown>;
export type ComposeResult = { services: Record<string, Svc>; volumes: string[]; networks: string[]; notes: string[] };

// Flags that take a value. Value-less flags are listed separately.
const BOOL = new Set(["-d", "--detach", "-i", "--interactive", "-t", "--tty", "--rm", "--privileged", "--init", "--read-only", "-P", "--publish-all", "--no-healthcheck", "--oom-kill-disable", "--sig-proxy"]);

export function dockerRunToCompose(src: string): ComposeResult {
  const out: ComposeResult = { services: {}, volumes: [], networks: [], notes: [] };
  const cmds = shellWords(src.trim());
  if (!cmds.length) return out;
  for (const words of cmds) {
    let i = 0;
    while (i < words.length && /^(sudo|podman|docker|container|run|create)$/.test(words[i])) i++;
    if (i === 0 || !words.slice(0, i).includes("run") && !words.slice(0, i).includes("create")) {
      out.notes.push(`Skipped: ${words.slice(0, 4).join(" ")}...`);
      continue;
    }
    const s: Svc = {};
    const list = (k: string, v: unknown) => ((s[k] as unknown[]) ??= []).push(v);
    const map = (k: string, key: string, v: string) => (((s[k] as Record<string, string>) ??= {})[key] = v);
    let image = "";
    let name = "";
    const health: Record<string, unknown> = {};
    while (i < words.length) {
      let w = words[i++];
      if (!w.startsWith("-") || w === "-") {
        image = w;
        break;
      }
      let val: string | undefined;
      const eq = w.indexOf("=");
      if (w.startsWith("--") && eq > 0) {
        val = w.slice(eq + 1);
        w = w.slice(0, eq);
      } else if (/^-[a-zA-Z]{2,}$/.test(w) && [...w.slice(1)].every((f) => BOOL.has("-" + f))) {
        // Combined short flags: -it, -dit
        for (const f of w.slice(1)) applyBool("-" + f, s);
        continue;
      } else if (/^-[a-zA-Z].+/.test(w) && !BOOL.has(w)) {
        // -p8080:80
        val = w.slice(2);
        w = w.slice(0, 2);
      }
      if (BOOL.has(w)) {
        if (val === undefined || val === "true") applyBool(w, s);
        continue;
      }
      if (val === undefined) val = words[i++] ?? "";
      switch (w) {
        case "--name":
          name = val;
          s.container_name = val;
          break;
        case "-p":
        case "--publish":
          list("ports", val);
          break;
        case "--expose":
          list("expose", val);
          break;
        case "-v":
        case "--volume": {
          list("volumes", val);
          const src0 = val.split(":")[0];
          if (src0 && !/^[./~$]/.test(src0) && !/^[A-Za-z]:\\/.test(src0) && val.includes(":") && !out.volumes.includes(src0)) out.volumes.push(src0);
          break;
        }
        case "--mount": {
          const o = Object.fromEntries(val.split(",").map((kv) => {
            const [k, ...r] = kv.split("=");
            return [k, r.join("=") || "true"];
          }));
          const type = o.type ?? "volume";
          const vs: Record<string, unknown> = { type, target: o.target ?? o.destination ?? o.dst ?? "" };
          if (o.source ?? o.src) vs.source = o.source ?? o.src;
          if (o.readonly === "true" || o.ro === "true" || "readonly" in o) vs.read_only = true;
          list("volumes", vs);
          if (type === "volume" && typeof vs.source === "string" && !out.volumes.includes(vs.source)) out.volumes.push(vs.source);
          break;
        }
        case "--tmpfs":
          list("tmpfs", val);
          break;
        case "-e":
        case "--env": {
          const k = val.split("=")[0];
          list("environment", val.includes("=") ? val : k);
          break;
        }
        case "--env-file":
          list("env_file", val);
          break;
        case "--restart":
          s.restart = val;
          break;
        case "--network":
        case "--net":
          if (["host", "none", "bridge"].includes(val) || val.startsWith("container:")) s.network_mode = val === "bridge" ? undefined : val;
          else {
            list("networks", val);
            if (!out.networks.includes(val)) out.networks.push(val);
          }
          break;
        case "--network-alias":
          out.notes.push(`--network-alias ${val}: add it under networks.<name>.aliases.`);
          break;
        case "-w":
        case "--workdir":
          s.working_dir = val;
          break;
        case "-u":
        case "--user":
          s.user = val;
          break;
        case "--entrypoint":
          s.entrypoint = val.includes(" ") ? shellWords(val)[0] : val;
          break;
        case "-h":
        case "--hostname":
          s.hostname = val;
          break;
        case "--domainname":
          s.domainname = val;
          break;
        case "-l":
        case "--label": {
          const [k, ...r] = val.split("=");
          map("labels", k, r.join("="));
          break;
        }
        case "--link":
          list("links", val);
          break;
        case "--add-host":
          list("extra_hosts", val);
          break;
        case "--dns":
          list("dns", val);
          break;
        case "--dns-search":
          list("dns_search", val);
          break;
        case "--cap-add":
          list("cap_add", val);
          break;
        case "--cap-drop":
          list("cap_drop", val);
          break;
        case "--device":
          list("devices", val);
          break;
        case "--security-opt":
          list("security_opt", val);
          break;
        case "--sysctl": {
          const [k, ...r] = val.split("=");
          map("sysctls", k, r.join("="));
          break;
        }
        case "--ulimit": {
          const [k, v] = val.split("=");
          const [soft, hard] = (v ?? "").split(":");
          ((s.ulimits as Record<string, unknown>) ??= {})[k] = hard ? { soft: num(soft), hard: num(hard) } : num(soft);
          break;
        }
        case "-m":
        case "--memory":
          s.mem_limit = val;
          break;
        case "--memory-reservation":
          s.mem_reservation = val;
          break;
        case "--memory-swap":
          s.memswap_limit = val;
          break;
        case "--cpus":
          s.cpus = num(val);
          break;
        case "--cpu-shares":
        case "-c":
          s.cpu_shares = num(val);
          break;
        case "--cpuset-cpus":
          s.cpuset = val;
          break;
        case "--shm-size":
          s.shm_size = val;
          break;
        case "--pids-limit":
          s.pids_limit = num(val);
          break;
        case "--gpus": {
          const count = val === "all" ? "all" : num(val.replace(/^count=/, ""));
          s.deploy = { resources: { reservations: { devices: [{ driver: "nvidia", count, capabilities: ["gpu"] }] } } };
          break;
        }
        case "--log-driver":
          ((s.logging as Record<string, unknown>) ??= {}).driver = val;
          break;
        case "--log-opt": {
          const lg = ((s.logging as Record<string, unknown>) ??= {});
          const [k, ...r] = val.split("=");
          ((lg.options as Record<string, string>) ??= {})[k] = r.join("=");
          break;
        }
        case "--health-cmd":
          health.test = ["CMD-SHELL", val];
          break;
        case "--health-interval":
          health.interval = val;
          break;
        case "--health-timeout":
          health.timeout = val;
          break;
        case "--health-retries":
          health.retries = num(val);
          break;
        case "--health-start-period":
          health.start_period = val;
          break;
        case "--platform":
          s.platform = val;
          break;
        case "--pull":
          s.pull_policy = val;
          break;
        case "--ipc":
          s.ipc = val;
          break;
        case "--pid":
          s.pid = val;
          break;
        case "--userns":
          s.userns_mode = val;
          break;
        case "--stop-signal":
          s.stop_signal = val;
          break;
        case "--stop-timeout":
          s.stop_grace_period = /^\d+$/.test(val) ? `${val}s` : val;
          break;
        case "--group-add":
          list("group_add", val);
          break;
        case "--mac-address":
          s.mac_address = val;
          break;
        case "--runtime":
          s.runtime = val;
          break;
        case "--cgroup-parent":
          s.cgroup_parent = val;
          break;
        case "--isolation":
          s.isolation = val;
          break;
        case "--storage-opt": {
          const [k, ...r] = val.split("=");
          map("storage_opt", k, r.join("="));
          break;
        }
        case "--ip":
          out.notes.push(`--ip ${val}: set it under networks.<name>.ipv4_address.`);
          break;
        default:
          out.notes.push(`Not converted: ${w} ${val}`);
      }
    }
    if (!image) {
      out.notes.push("No image found in: " + words.join(" ").slice(0, 80));
      continue;
    }
    s.image = image;
    const rest = words.slice(i);
    if (rest.length) s.command = rest.length === 1 ? rest[0] : rest;
    if (Object.keys(health).length) s.healthcheck = health;
    if (s.network_mode === undefined) delete s.network_mode;
    const base = name || image.split("/").pop()!.split(/[:@]/)[0] || "app";
    let key = base.replace(/[^a-zA-Z0-9_.-]/g, "-").toLowerCase();
    let n = 2;
    while (out.services[key]) key = `${base}-${n++}`;
    // Put image first for readability.
    out.services[key] = { image: s.image, ...Object.fromEntries(Object.entries(s).filter(([k]) => k !== "image")) };
  }
  return out;
}

function applyBool(f: string, s: Svc) {
  if (f === "-i" || f === "--interactive") s.stdin_open = true;
  else if (f === "-t" || f === "--tty") s.tty = true;
  else if (f === "--privileged") s.privileged = true;
  else if (f === "--init") s.init = true;
  else if (f === "--read-only") s.read_only = true;
  else if (f === "--oom-kill-disable") s.oom_kill_disable = true;
  else if (f === "--no-healthcheck") s.healthcheck = { disable: true };
}

const num = (v: string): number | string => (/^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v);
