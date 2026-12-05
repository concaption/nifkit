// OpenAPI 3.x and Swagger 2.0 structural checks plus local $ref resolution. Messages are `t` keys (o_ prefix).
import type { Issue } from "./ui";
import { isObj, loadYaml, pathStr, type Seg } from "./yaml";

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
const PATH_ITEM = [...METHODS, "$ref", "summary", "description", "servers", "parameters"];
const ROOT3 = ["openapi", "info", "jsonSchemaDialect", "servers", "paths", "webhooks", "components", "security", "tags", "externalDocs"];
const ROOT2 = ["swagger", "info", "host", "basePath", "schemes", "consumes", "produces", "paths", "definitions", "parameters", "responses", "securityDefinitions", "security", "tags", "externalDocs"];
const OP3 = ["tags", "summary", "description", "externalDocs", "operationId", "parameters", "requestBody", "responses", "callbacks", "deprecated", "security", "servers"];
const OP2 = ["tags", "summary", "description", "externalDocs", "operationId", "consumes", "produces", "parameters", "responses", "schemes", "deprecated", "security"];

export async function checkOpenApi(text: string) {
  const { docs, issues } = await loadYaml(text);
  const out: Issue[] = [...issues];
  const doc = docs[0];
  const stats = { version: "", paths: 0, operations: 0, refs: 0 };
  if (!doc || issues.some((i) => i.severity === "error")) return { issues: out, stats };
  const add = (severity: Issue["severity"], code: string, path: Seg[], vars: Record<string, string | number> = {}) => out.push({ severity, code, vars, path: pathStr(path), ...doc.at(path) });
  const root = doc.value;
  if (!isObj(root)) {
    add("error", "o_notMap", []);
    return { issues: out, stats };
  }
  const v3 = typeof root.openapi === "string" ? root.openapi : null;
  const v2 = root.swagger !== undefined ? String(root.swagger) : null;
  if (!v3 && !v2) {
    add("error", "o_noVersion", []);
    return { issues: out, stats };
  }
  if (v3 && !/^3\.[01]\.\d+$/.test(v3)) add(/^3\./.test(v3) ? "warning" : "error", "o_badVersion", ["openapi"], { v: v3 });
  if (v2 && v2 !== "2.0") add("error", "o_swaggerVersion", ["swagger"], { v: v2 });
  if (typeof root.openapi === "number") add("error", "o_versionString", ["openapi"]);
  stats.version = v3 ? `OpenAPI ${v3}` : `Swagger ${v2}`;
  const is31 = !!v3 && v3.startsWith("3.1");
  for (const k of Object.keys(root)) if (!k.startsWith("x-") && !(v3 ? ROOT3 : ROOT2).includes(k)) add("error", "o_unknownRoot", [k], { k });
  // info
  if (!isObj(root.info)) add("error", "o_required", [], { f: "info" });
  else {
    if (!root.info.title) add("error", "o_required", ["info"], { f: "info.title" });
    if (root.info.version === undefined) add("error", "o_required", ["info"], { f: "info.version" });
    else if (typeof root.info.version !== "string") add("warning", "o_versionNum", ["info", "version"]);
  }
  if (!("paths" in root) && !(is31 && (root.components || root.webhooks))) add("error", "o_required", [], { f: "paths" });
  if (v3 && !root.servers) add("info", "o_noServers", []);
  if (v2 && root.host && /^https?:|\//.test(String(root.host))) add("error", "o_host", ["host"]);
  if (v2 && root.basePath && !String(root.basePath).startsWith("/")) add("error", "o_basePath", ["basePath"]);
  // $refs
  const resolvePtr = (ptr: string): boolean => {
    let cur: unknown = root;
    for (const raw of ptr.split("/").slice(1)) {
      const seg = decodeURIComponent(raw).replace(/~1/g, "/").replace(/~0/g, "~");
      if (isObj(cur) && seg in cur) cur = cur[seg];
      else if (Array.isArray(cur) && /^\d+$/.test(seg) && +seg < cur.length) cur = cur[+seg];
      else return false;
    }
    return true;
  };
  const walk = (node: unknown, path: Seg[]) => {
    if (Array.isArray(node)) return node.forEach((x, i) => walk(x, [...path, i]));
    if (!isObj(node)) return;
    for (const [k, v] of Object.entries(node)) {
      if (k === "$ref" && typeof v === "string") {
        stats.refs++;
        if (v.startsWith("#")) {
          if (!resolvePtr(v.slice(1))) add("error", "o_brokenRef", [...path, k], { r: v });
        } else add("info", "o_externalRef", [...path, k], { r: v });
        if (!is31 && Object.keys(node).some((x) => x !== "$ref" && !["summary", "description"].includes(x)) && !path.includes("properties")) add("warning", "o_refSiblings", [...path, k]);
      } else if (k === "$ref") add("error", "o_refString", [...path, k]);
      else walk(v, [...path, k]);
    }
  };
  walk(root, []);
  const deref = (x: unknown): unknown => {
    let guard = 0;
    while (isObj(x) && typeof x.$ref === "string" && x.$ref.startsWith("#/") && guard++ < 20) {
      let cur: unknown = root;
      for (const raw of x.$ref.slice(2).split("/")) cur = isObj(cur) ? cur[raw.replace(/~1/g, "/").replace(/~0/g, "~")] : undefined;
      x = cur;
    }
    return x;
  };
  // tags, security schemes
  const tagNames = Array.isArray(root.tags) ? root.tags.map((x) => (isObj(x) ? String(x.name) : "")) : [];
  const schemes = v3 ? (isObj(root.components) && isObj(root.components.securitySchemes) ? Object.keys(root.components.securitySchemes) : []) : isObj(root.securityDefinitions) ? Object.keys(root.securityDefinitions) : [];
  const checkSecurity = (sec: unknown, path: Seg[]) => {
    if (!Array.isArray(sec)) return;
    sec.forEach((req, i) => isObj(req) && Object.keys(req).forEach((n) => !schemes.includes(n) && add("error", "o_unknownScheme", [...path, i, n], { n })));
  };
  checkSecurity(root.security, ["security"]);
  // paths
  const opIds = new Map<string, string>();
  const usedTags = new Set<string>();
  if (isObj(root.paths)) {
    const templates = new Map<string, string>();
    for (const [p, item] of Object.entries(root.paths)) {
      if (p.startsWith("x-")) continue;
      stats.paths++;
      const pp: Seg[] = ["paths", p];
      if (!p.startsWith("/")) add("error", "o_pathSlash", pp, { p });
      const norm = p.replace(/\{[^}]+\}/g, "{}");
      if (templates.has(norm)) add("error", "o_samePath", pp, { p, other: templates.get(norm)! });
      templates.set(norm, p);
      if (/[?#]/.test(p)) add("error", "o_pathQuery", pp, { p });
      const tplParams = [...p.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
      if (!isObj(item)) {
        add("error", "o_pathItem", pp);
        continue;
      }
      for (const k of Object.keys(item)) if (!k.startsWith("x-") && !PATH_ITEM.includes(k)) add("error", "o_unknownMethod", [...pp, k], { k });
      const shared = Array.isArray(item.parameters) ? item.parameters.map(deref) : [];
      for (const m of METHODS) {
        const op = item[m];
        if (op === undefined) continue;
        const op_p: Seg[] = [...pp, m];
        stats.operations++;
        if (!isObj(op)) {
          add("error", "o_opMap", op_p);
          continue;
        }
        for (const k of Object.keys(op)) if (!k.startsWith("x-") && !(v3 ? OP3 : OP2).includes(k)) add("error", "o_unknownOpKey", [...op_p, k], { k });
        if (typeof op.operationId === "string") {
          if (opIds.has(op.operationId)) add("error", "o_dupOpId", [...op_p, "operationId"], { id: op.operationId, other: opIds.get(op.operationId)! });
          opIds.set(op.operationId, `${m.toUpperCase()} ${p}`);
        }
        if (Array.isArray(op.tags)) op.tags.forEach((x) => usedTags.add(String(x)));
        checkSecurity(op.security, [...op_p, "security"]);
        // responses
        const resp = op.responses;
        if (!isObj(resp) || !Object.keys(resp).length) {
          if (!(is31 && resp === undefined)) add("error", "o_noResponses", op_p);
        } else
          for (const [code, r] of Object.entries(resp)) {
            if (code.startsWith("x-")) continue;
            if (!/^([1-5]\d\d|[1-5]XX|default)$/.test(code)) add("error", "o_respCode", [...op_p, "responses", code], { c: code });
            const rr = deref(r);
            if (isObj(rr) && !rr.description && !(isObj(r) && r.$ref)) add("error", "o_respDesc", [...op_p, "responses", code], { c: code });
          }
        // parameters
        const params = [...shared, ...(Array.isArray(op.parameters) ? op.parameters.map(deref) : [])];
        const seen = new Set<string>();
        let bodies = 0;
        params.forEach((prm, i) => {
          if (!isObj(prm)) return;
          const at: Seg[] = i < shared.length ? [...pp, "parameters", i] : [...op_p, "parameters", i - shared.length];
          const name = String(prm.name ?? "");
          const inn = String(prm.in ?? "");
          if (!prm.name || !prm.in) add("error", "o_paramRequired", at);
          const validIn = v3 ? ["query", "header", "path", "cookie"] : ["query", "header", "path", "formData", "body"];
          if (prm.in && !validIn.includes(inn)) add("error", "o_paramIn", at, { v: inn });
          const key = `${inn}:${name}`;
          if (seen.has(key) && i >= shared.length) add("error", "o_dupParam", at, { n: name, i: inn });
          seen.add(key);
          if (inn === "path") {
            if (prm.required !== true) add("error", "o_pathRequired", at, { n: name });
            if (!tplParams.includes(name)) add("error", "o_pathUnused", at, { n: name, p });
          }
          if (inn === "body") bodies++;
          if (v3 && !prm.schema && !prm.content) add("error", "o_paramSchema", at, { n: name });
          if (v2 && inn !== "body" && !prm.type && prm.in) add("error", "o_paramType", at, { n: name });
          if (v2 && inn === "body" && !prm.schema) add("error", "o_bodySchema", at);
        });
        if (bodies > 1) add("error", "o_multiBody", op_p);
        for (const tp of tplParams) if (!params.some((x) => isObj(x) && x.in === "path" && x.name === tp)) add("error", "o_pathMissing", op_p, { n: tp });
        if (v3 && isObj(op.requestBody)) {
          const rb = deref(op.requestBody);
          if (isObj(rb) && !isObj(rb.content)) add("error", "o_bodyContent", [...op_p, "requestBody"]);
          if (["get", "head", "delete"].includes(m)) add("warning", "o_bodyOnGet", [...op_p, "requestBody"], { m: m.toUpperCase() });
        }
        if (!op.operationId) add("info", "o_noOpId", op_p, { m: m.toUpperCase(), p });
      }
    }
  } else if (root.paths !== undefined) add("error", "o_pathsMap", ["paths"]);
  for (const tg of usedTags) if (tagNames.length && !tagNames.includes(tg)) add("info", "o_undeclaredTag", ["tags"], { tg });
  // components keys
  if (v3 && isObj(root.components))
    for (const [sec, m] of Object.entries(root.components)) {
      if (!isObj(m)) continue;
      for (const k of Object.keys(m)) if (!/^[a-zA-Z0-9.\-_]+$/.test(k)) add("error", "o_componentKey", ["components", sec, k], { k });
    }
  out.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  return { issues: out, stats };
}
