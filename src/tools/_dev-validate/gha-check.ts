// GitHub Actions workflow checks: top-level keys, triggers, jobs, steps, needs graph, action refs and
// expressions. Messages are `t` keys (g_ prefix).
import type { Issue } from "./ui";
import { isObj, loadYaml, pathStr, suggest, type Seg } from "./yaml";

const TOP = ["name", "run-name", "on", "permissions", "env", "defaults", "concurrency", "jobs"];
const EVENTS = "branch_protection_rule check_run check_suite create delete deployment deployment_status discussion discussion_comment fork gollum issue_comment issues label merge_group milestone page_build project project_card project_column public pull_request pull_request_review pull_request_review_comment pull_request_target push registry_package release repository_dispatch schedule status watch workflow_call workflow_dispatch workflow_run image_version".split(" ");
const FILTERS = ["branches", "branches-ignore", "tags", "tags-ignore", "paths", "paths-ignore", "types", "inputs", "outputs", "secrets", "workflows"];
const JOB = ["name", "permissions", "needs", "if", "runs-on", "environment", "concurrency", "outputs", "env", "defaults", "steps", "timeout-minutes", "strategy", "continue-on-error", "container", "services", "uses", "with", "secrets", "snapshot"];
const STEP = ["id", "if", "name", "uses", "run", "working-directory", "shell", "with", "env", "continue-on-error", "timeout-minutes"];
const CONTEXTS = ["github", "env", "vars", "job", "jobs", "steps", "runner", "secrets", "strategy", "matrix", "needs", "inputs"];
const FUNCS = ["contains", "startsWith", "endsWith", "format", "join", "toJSON", "fromJSON", "hashFiles", "success", "always", "cancelled", "failure", "case"];
const SHELLS = ["bash", "pwsh", "python", "sh", "cmd", "powershell"];
const PERMS = ["actions", "attestations", "checks", "contents", "deployments", "discussions", "id-token", "issues", "models", "packages", "pages", "pull-requests", "repository-projects", "security-events", "statuses"];
const OLD_ACTIONS: Record<string, number> = { "actions/checkout": 4, "actions/setup-node": 4, "actions/setup-python": 5, "actions/setup-go": 5, "actions/setup-java": 4, "actions/cache": 4, "actions/upload-artifact": 4, "actions/download-artifact": 4, "actions/github-script": 7, "actions/setup-dotnet": 4, "docker/build-push-action": 5, "docker/login-action": 3, "docker/setup-buildx-action": 3 };

function cronOk(c: string) {
  const f = c.trim().split(/\s+/);
  if (f.length !== 5) return false;
  const ranges = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 6],
  ];
  return f.every((x, i) =>
    x.split(",").every((part) => {
      const [r, step] = part.split("/");
      if (step !== undefined && !/^\d+$/.test(step)) return false;
      if (r === "*") return true;
      const names = i === 3 ? /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/i : i === 4 ? /^(sun|mon|tue|wed|thu|fri|sat)$/i : null;
      return r.split("-").every((n) => (names && names.test(n)) || (/^\d+$/.test(n) && +n >= ranges[i][0] && +n <= ranges[i][1]));
    }),
  );
}

export async function checkGha(text: string) {
  const { docs, issues } = await loadYaml(text);
  const out: Issue[] = [...issues];
  const doc = docs[0];
  const stats = { jobs: 0, steps: 0, triggers: "" };
  if (!doc || issues.some((i) => i.severity === "error")) return { issues: out, stats };
  const add = (severity: Issue["severity"], code: string, path: Seg[], vars: Record<string, string | number> = {}) => out.push({ severity, code, vars, path: pathStr(path), ...doc.at(path) });
  const w = doc.value;
  if (!isObj(w)) {
    add("error", "g_notMap", []);
    return { issues: out, stats };
  }
  for (const k of Object.keys(w)) {
    if (!TOP.includes(k)) {
      const s = k === "true" ? "on" : suggest(k, TOP);
      add("error", s ? "g_unknownTopHint" : "g_unknownTop", [k], { k, s });
    }
  }
  // Expressions anywhere in the raw text
  text.split("\n").forEach((ln, i) => {
    const opens = (ln.match(/\$\{\{/g) ?? []).length;
    const closes = (ln.match(/\}\}/g) ?? []).length;
    if (opens > closes) out.push({ severity: "error", code: "g_exprOpen", line: i + 1, col: ln.indexOf("${{") + 1 });
    for (const m of ln.matchAll(/\$\{\{([^}]*)\}\}/g)) {
      const body = m[1].replace(/'[^']*'/g, "''");
      for (const id of body.matchAll(/(?<![\w.'-])([A-Za-z_][\w-]*)(?=\s*[.([]|\s|$|\)|,|=|!|&|\|)/g)) {
        const name = id[1];
        if (CONTEXTS.includes(name) || FUNCS.includes(name) || ["true", "false", "null"].includes(name)) continue;
        if (body.slice((id.index ?? 0) + name.length).trimStart().startsWith("(")) {
          out.push({ severity: "error", code: "g_unknownFunc", vars: { f: name }, line: i + 1, col: (m.index ?? 0) + 1 });
        } else out.push({ severity: "error", code: "g_unknownContext", vars: { c: name }, line: i + 1, col: (m.index ?? 0) + 1 });
      }
    }
    if (/::set-output\s|::save-state\s/.test(ln)) out.push({ severity: "warning", code: "g_setOutput", line: i + 1, col: 1 });
  });
  // on
  if (!("on" in w)) add("error", "g_noOn", []);
  else {
    const on = w.on;
    const evs = typeof on === "string" ? [on] : Array.isArray(on) ? on.map(String) : isObj(on) ? Object.keys(on) : [];
    stats.triggers = evs.join(", ");
    if (!evs.length) add("error", "g_noOn", ["on"]);
    for (const e of evs) if (!EVENTS.includes(e)) add("error", "g_unknownEvent", ["on", ...(isObj(on) ? [e] : [])], { e, s: suggest(e, EVENTS) || "-" });
    if (isObj(on))
      for (const [e, cfg] of Object.entries(on)) {
        if (e === "schedule") {
          if (!Array.isArray(cfg)) add("error", "g_scheduleList", ["on", e]);
          else
            cfg.forEach((s, i) => {
              if (!isObj(s) || typeof s.cron !== "string") add("error", "g_cronMissing", ["on", e, i]);
              else if (!cronOk(s.cron)) add("error", "g_cron", ["on", e, i, "cron"], { v: s.cron });
            });
          continue;
        }
        if (cfg == null) continue;
        if (!isObj(cfg)) {
          add("error", "g_eventCfg", ["on", e], { e });
          continue;
        }
        for (const k of Object.keys(cfg)) if (!FILTERS.includes(k)) add("error", "g_unknownFilter", ["on", e, k], { k, e });
        if (cfg.branches && cfg["branches-ignore"]) add("error", "g_bothFilters", ["on", e], { a: "branches", b: "branches-ignore" });
        if (cfg.paths && cfg["paths-ignore"]) add("error", "g_bothFilters", ["on", e], { a: "paths", b: "paths-ignore" });
        if (cfg.tags && cfg["tags-ignore"]) add("error", "g_bothFilters", ["on", e], { a: "tags", b: "tags-ignore" });
        if (e === "workflow_dispatch" && isObj(cfg.inputs))
          for (const [n, inp] of Object.entries(cfg.inputs as Record<string, unknown>)) {
            if (isObj(inp) && inp.type && !["string", "boolean", "choice", "number", "environment"].includes(String(inp.type))) add("error", "g_inputType", ["on", e, "inputs", n, "type"], { v: String(inp.type) });
            if (isObj(inp) && inp.type === "choice" && !Array.isArray(inp.options)) add("error", "g_choiceOptions", ["on", e, "inputs", n]);
          }
      }
  }
  if (isObj(w.permissions)) {
    for (const k of Object.keys(w.permissions)) if (!PERMS.includes(k)) add("error", "g_perm", ["permissions", k], { k });
  } else if (w.permissions !== undefined && !["read-all", "write-all"].includes(String(w.permissions))) add("error", "g_permValue", ["permissions"]);
  // jobs
  const jobs = w.jobs;
  if (!isObj(jobs) || !Object.keys(jobs).length) {
    add("error", "g_noJobs", "jobs" in w ? ["jobs"] : []);
    return { issues: sortI(out), stats };
  }
  const ids = Object.keys(jobs);
  stats.jobs = ids.length;
  for (const id of ids) {
    const jp: Seg[] = ["jobs", id];
    const j = jobs[id];
    if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) add("error", "g_jobId", jp, { id });
    if (!isObj(j)) {
      add("error", "g_jobMap", jp, { id });
      continue;
    }
    for (const k of Object.keys(j)) if (!JOB.includes(k)) add("error", "g_unknownJobKey", [...jp, k], { k, s: suggest(k, JOB) || "-" });
    const reusable = "uses" in j;
    if (reusable) {
      if (typeof j.uses !== "string" || !/^(\.\/\.github\/workflows\/[^@]+\.ya?ml|[\w.-]+\/[\w.-]+\/\.github\/workflows\/[^@]+\.ya?ml@[\w./-]+)$/.test(j.uses)) add("error", "g_reusableRef", [...jp, "uses"]);
      for (const k of ["steps", "runs-on", "container", "services"]) if (k in j) add("error", "g_reusableKey", [...jp, k], { k });
    } else {
      if (!("runs-on" in j)) add("error", "g_noRunsOn", jp, { id });
      if (!Array.isArray(j.steps) || !j.steps.length) add("error", "g_noSteps", jp, { id });
      if ("with" in j || "secrets" in j) add("error", "g_withNoUses", jp);
    }
    if (j["runs-on"] !== undefined && typeof j["runs-on"] === "string" && /^(ubuntu|windows|macos)-/.test(j["runs-on"]) && /^(ubuntu-(18\.04|20\.04)|windows-2019|macos-(10\.15|11|12))$/.test(j["runs-on"])) add("warning", "g_oldRunner", [...jp, "runs-on"], { v: j["runs-on"] });
    if (j["timeout-minutes"] !== undefined && typeof j["timeout-minutes"] !== "number" && !String(j["timeout-minutes"]).includes("${{")) add("error", "g_number", [...jp, "timeout-minutes"], { k: "timeout-minutes" });
    const needs = typeof j.needs === "string" ? [j.needs] : Array.isArray(j.needs) ? j.needs.map(String) : [];
    needs.forEach((n, i) => {
      const at: Seg[] = typeof j.needs === "string" ? [...jp, "needs"] : [...jp, "needs", i];
      if (!ids.includes(n)) add("error", "g_unknownNeed", at, { n });
      if (n === id) add("error", "g_selfNeed", at);
    });
    if (isObj(j.strategy)) {
      const m = (j.strategy as Record<string, unknown>).matrix;
      if (m !== undefined && !isObj(m) && !String(m).includes("${{")) add("error", "g_matrix", [...jp, "strategy", "matrix"]);
      if (isObj(m)) for (const [k, v] of Object.entries(m)) if (!["include", "exclude"].includes(k) && !Array.isArray(v) && !String(v).includes("${{")) add("error", "g_matrixList", [...jp, "strategy", "matrix", k], { k });
    }
    if (Array.isArray(j.steps)) {
      const stepIds = new Set<string>();
      j.steps.forEach((s, i) => {
        stats.steps++;
        const sp: Seg[] = [...jp, "steps", i];
        if (!isObj(s)) return add("error", "g_stepMap", sp);
        for (const k of Object.keys(s)) if (!STEP.includes(k)) add("error", "g_unknownStepKey", [...sp, k], { k, s: suggest(k, STEP) || "-" });
        const hasUses = "uses" in s;
        const hasRun = "run" in s;
        if (hasUses && hasRun) add("error", "g_usesAndRun", sp);
        if (!hasUses && !hasRun) add("error", "g_noUsesRun", sp);
        if (hasRun && "with" in s) add("error", "g_withOnRun", [...sp, "with"]);
        if (hasUses && ("shell" in s || "working-directory" in s)) add("error", "g_shellOnUses", sp);
        if (typeof s.id === "string") {
          if (stepIds.has(s.id)) add("error", "g_dupStepId", [...sp, "id"], { id: s.id });
          if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(s.id)) add("error", "g_stepId", [...sp, "id"], { id: s.id });
          stepIds.add(s.id);
        }
        if (s.shell && !SHELLS.includes(String(s.shell)) && !String(s.shell).includes("{0}")) add("error", "g_shell", [...sp, "shell"], { v: String(s.shell) });
        if (hasUses) {
          const u = String(s.uses);
          if (u.startsWith("docker://") || u.startsWith("./")) return;
          const m = /^([\w.-]+\/[\w.-]+)(\/[^@]*)?@(.+)$/.exec(u);
          if (!m) return add("error", "g_usesRef", [...sp, "uses"], { u });
          const latest = OLD_ACTIONS[m[1].toLowerCase()];
          const ver = /^v(\d+)/.exec(m[3]);
          if (latest && ver && +ver[1] < latest) add("warning", "g_oldAction", [...sp, "uses"], { a: m[1], v: m[3], n: latest });
          if (/^(main|master)$/.test(m[3])) add("info", "g_branchRef", [...sp, "uses"], { u });
        }
        if (typeof s.if === "string" && /^\s*\$\{\{.*\}\}\s*\S/.test(s.if)) add("warning", "g_ifText", [...sp, "if"]);
      });
    }
  }
  // cycles in needs
  const state = new Map<string, number>();
  const needsOf = (id: string) => {
    const j = (jobs as Record<string, unknown>)[id];
    return isObj(j) ? (typeof j.needs === "string" ? [j.needs] : Array.isArray(j.needs) ? j.needs.map(String) : []) : [];
  };
  const visit = (id: string, chain: string[]): boolean => {
    if (state.get(id) === 1) {
      add("error", "g_cycle", ["jobs", id, "needs"], { c: [...chain.slice(chain.indexOf(id)), id].join(" -> ") });
      return true;
    }
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    for (const n of needsOf(id)) if (ids.includes(n) && n !== id && visit(n, [...chain, id])) return true;
    state.set(id, 2);
    return false;
  };
  for (const id of ids) if (visit(id, [])) break;
  if (!w.permissions && !Object.values(jobs).some((j) => isObj(j) && j.permissions)) add("info", "g_noPermissions", []);
  return { issues: sortI(out), stats };
}

function sortI(a: Issue[]) {
  return a.sort((x, y) => (x.line ?? 0) - (y.line ?? 0));
}
