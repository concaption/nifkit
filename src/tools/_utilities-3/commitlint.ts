// Conventional Commits checker modelled on @commitlint/config-conventional.

export const DEFAULT_TYPES = ["feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert"];

export interface LintOpts {
  types: string[];
  headerMax: number;
  bodyMax: number;
  requireScope: boolean;
  scopes: string[];
}

export interface Issue {
  rule: string;
  level: "error" | "warning";
  vars?: Record<string, string | number>;
}

export interface Parsed {
  type: string;
  scope: string;
  bang: boolean;
  subject: string;
  body: string;
  footers: { token: string; value: string }[];
  breaking: boolean;
}

export interface LintResult {
  header: string;
  parsed: Parsed | null;
  issues: Issue[];
  ignored: string | null;
  bump: "major" | "minor" | "patch" | "none";
  suggestion: string | null;
}

const SYNONYMS: Record<string, string> = {
  feature: "feat",
  features: "feat",
  feats: "feat",
  add: "feat",
  new: "feat",
  bug: "fix",
  bugfix: "fix",
  hotfix: "fix",
  fixes: "fix",
  fixed: "fix",
  doc: "docs",
  documentation: "docs",
  readme: "docs",
  tests: "test",
  testing: "test",
  refactoring: "refactor",
  cleanup: "refactor",
  performance: "perf",
  chores: "chore",
  deps: "build",
  dependencies: "build",
  formatting: "style",
  format: "style",
  lint: "style",
};

const VERB_TYPES: [RegExp, string][] = [
  [/^(fix|fixe[sd]|resolve[sd]?|correct(s|ed)?|patch(es|ed)?)\b/i, "fix"],
  [/^(add(s|ed)?|implement(s|ed)?|introduce[sd]?|create[sd]?|support(s|ed)?|allow(s|ed)?|enable[sd]?)\b/i, "feat"],
  [/^(document(s|ed)?|update[sd]? (the )?(readme|docs?|documentation))\b/i, "docs"],
  [/^(refactor(s|ed)?|restructure[sd]?|rename[sd]?|move[sd]?|extract(s|ed)?|simplif(y|ies|ied))\b/i, "refactor"],
  [/^(speed up|optimi[sz]e[sd]?|improve[sd]? performance)\b/i, "perf"],
  [/^(test(s|ed)?|add(ed)? tests?)\b/i, "test"],
  [/^(bump(s|ed)?|upgrade[sd]?|downgrade[sd]?)\b/i, "build"],
  [/^(format(s|ted)?|lint(s|ed)?)\b/i, "style"],
  [/^revert(s|ed)?\b/i, "revert"],
];

const IGNORE: [RegExp, string][] = [
  [/^Merge (pull request|branch|remote-tracking branch|tag) /, "merge"],
  [/^Merge .+ into .+/, "merge"],
  [/^Revert ".*"/, "revertDefault"],
  [/^(fixup|squash|amend)! /, "autosquash"],
  [/^(Initial commit|initial commit)$/, "initial"],
];

const HEADER = /^(\w[\w-]*)(?:\(([^()]*)\))?(!)?: (.*)$/;
const FOOTER = /^(BREAKING[ -]CHANGE|[\w-]+)(: | #)(.*)$/;

function caseOf(s: string): "lower" | "upper" | "sentence" | "start" | "pascal" | "other" {
  const letters = s.replace(/[^A-Za-z ]/g, "");
  if (!letters.trim()) return "other";
  if (letters === letters.toUpperCase() && /[A-Z]{2}/.test(letters)) return "upper";
  const words = s.split(/\s+/).filter(Boolean);
  if (/^[A-Z][a-z0-9]*([A-Z][a-z0-9]*)+$/.test(s)) return "pascal";
  if (words.length > 1 && words.every((w) => /^[A-Z]/.test(w))) return "start";
  if (/^[A-Z][a-z]/.test(s)) return "sentence";
  return "lower";
}

function parseBody(lines: string[]): { body: string; footers: { token: string; value: string }[] } {
  // Footers are the trailing paragraph whose every line looks like "Token: value" or "Token #value".
  const paras: string[][] = [[]];
  for (const l of lines) {
    if (!l.trim()) {
      if (paras[paras.length - 1].length) paras.push([]);
    } else paras[paras.length - 1].push(l);
  }
  if (!paras[paras.length - 1].length) paras.pop();
  const last = paras[paras.length - 1];
  const footers: { token: string; value: string }[] = [];
  if (last && FOOTER.test(last[0])) {
    for (const l of last) {
      const m = FOOTER.exec(l);
      if (m) footers.push({ token: m[1], value: m[3] });
      else if (footers.length) footers[footers.length - 1].value += "\n" + l;
    }
    paras.pop();
  }
  return { body: paras.map((p) => p.join("\n")).join("\n\n"), footers };
}

export function lint(message: string, o: LintOpts): LintResult {
  const text = message.replace(/\r\n/g, "\n").replace(/^\s*\n/, "");
  const lines = text.split("\n").filter((l) => !l.startsWith("#"));
  const header = lines[0] ?? "";
  const issues: Issue[] = [];
  const err = (rule: string, vars?: Issue["vars"]) => issues.push({ rule, level: "error", vars });
  const warn = (rule: string, vars?: Issue["vars"]) => issues.push({ rule, level: "warning", vars });

  for (const [re, why] of IGNORE) if (re.test(header)) return { header, parsed: null, issues: [], ignored: why, bump: "none", suggestion: null };

  if (!header.trim()) {
    err("headerEmpty");
    return { header, parsed: null, issues, ignored: null, bump: "none", suggestion: null };
  }
  if (header !== header.trim()) err("headerTrim");
  if (header.length > o.headerMax) err("headerMax", { len: header.length, max: o.headerMax });

  const rest = lines.slice(1);
  if (rest.length && rest[0].trim()) warn("bodyLeadingBlank");
  const { body, footers } = parseBody(rest);
  body.split("\n").forEach((l, i) => {
    if (l.length > o.bodyMax && !/^\S+:\/\/\S+$/.test(l.trim())) warn("bodyMax", { line: i + 1, len: l.length, max: o.bodyMax });
  });
  for (const f of footers) for (const l of f.value.split("\n")) if (l.length > o.bodyMax) warn("footerMax", { token: f.token, max: o.bodyMax });
  // A footer paragraph glued to the body (no blank line before it).
  if (!footers.length && body) {
    const bl = body.split("\n");
    const idx = bl.findIndex((l, i) => i > 0 && /^BREAKING[ -]CHANGE: /.test(l) && bl[i - 1].trim());
    if (idx > 0) warn("footerLeadingBlank");
  }

  const m = HEADER.exec(header.trim());
  let parsed: Parsed | null = null;
  if (!m) {
    const t = header.trim();
    if (!/:/.test(t)) err("noColon");
    else if (/^[\w-]+(\([^)]*\))?!?:\S/.test(t)) err("spaceAfterColon");
    else if (/^[\w-]+(\([^)]*\))?!?\s+:/.test(t)) err("spaceBeforeColon");
    else if (/^[\w-]+\s*\(/.test(t) && !/^[\w-]+\([^()]*\)/.test(t)) err("scopeParens");
    else if (/^\S+\s+\S+.*:/.test(t.split(":")[0])) err("typeSpaces");
    else if (/^[^\w]/.test(t)) err("typeStart");
    else err("format");
  } else {
    const [, type, scope = "", bang, subject] = m;
    const breakingFooter = footers.some((f) => /^BREAKING[ -]CHANGE$/.test(f.token));
    parsed = { type, scope, bang: !!bang, subject, body, footers, breaking: !!bang || breakingFooter };
    if (type !== type.toLowerCase()) err("typeCase", { type });
    if (!o.types.includes(type.toLowerCase())) err("typeEnum", { type, list: o.types.join(", ") });
    if (m[2] !== undefined && !scope.trim()) err("scopeEmpty");
    if (o.requireScope && !scope.trim()) err("scopeRequired");
    if (scope && scope !== scope.toLowerCase()) err("scopeCase", { scope });
    if (scope && o.scopes.length) for (const sc of scope.split(/[,/]\s*/)) if (!o.scopes.includes(sc.trim())) err("scopeEnum", { scope: sc.trim(), list: o.scopes.join(", ") });
    if (!subject.trim()) err("subjectEmpty");
    else {
      if (subject !== subject.trimStart()) err("subjectLeadingSpace");
      if (/\.$/.test(subject.trim()) && !/\.\.\.$/.test(subject.trim())) err("subjectFullStop");
      const cs = caseOf(subject.trim());
      if (cs === "sentence" || cs === "start" || cs === "pascal" || cs === "upper") err("subjectCase", { kind: cs });
      if (/^(added|fixed|updated|removed|changed|created|implemented)\b/i.test(subject.trim())) warn("subjectImperative", { word: subject.trim().split(/\s/)[0] });
      if (subject.trim().length < 5) warn("subjectShort");
    }
    if (bang && !breakingFooter) warn("bangNoFooter");
    if (/^BREAKING[ -]CHANGE/i.test(body) && !breakingFooter) warn("breakingInBody");
    for (const f of footers) if (/^breaking[ -]change$/i.test(f.token) && !/^BREAKING[ -]CHANGE$/.test(f.token)) err("breakingCase");
    if (type.toLowerCase() === "revert" && !/This reverts commit [0-9a-f]{7,}/.test(text)) warn("revertHash");
  }

  const bump: LintResult["bump"] = parsed?.breaking ? "major" : parsed?.type.toLowerCase() === "feat" ? "minor" : parsed && ["fix", "perf"].includes(parsed.type.toLowerCase()) ? "patch" : "none";
  const suggestion = issues.some((i) => i.level === "error") ? suggest(header, o) : null;
  return { header, parsed, issues, ignored: null, bump, suggestion };
}

function lowerFirst(s: string): string {
  // Keep acronyms and identifiers (API, iOS, README) as written.
  const w = s.split(/\s/)[0] ?? "";
  if (/^[A-Z][a-z]/.test(w) && !/[A-Z]/.test(w.slice(1))) return s[0].toLowerCase() + s.slice(1);
  return s;
}

export function suggest(header: string, o: LintOpts): string | null {
  let h = header.trim().replace(/\s+/g, " ");
  if (!h) return null;
  let type = "";
  let scope = "";
  let bang = "";
  let subject = h;
  const loose =
    /^\[?([A-Za-z][\w-]*)\]?\s*(?:\(\s*([^()]*?)\s*\)|\[([^\]]*)\])?\s*(!)?\s*[:\-]\s*(.+)$/.exec(h) ??
    /^\[([A-Za-z][\w-]*)\]\s*(?:\(\s*([^()]*?)\s*\)|\[([^\]]*)\])?\s*(!)?\s*(.+)$/.exec(h);
  if (loose) {
    const cand = loose[1].toLowerCase();
    const mapped = o.types.includes(cand) ? cand : SYNONYMS[cand];
    if (mapped && o.types.includes(mapped)) {
      type = mapped;
      scope = (loose[2] ?? loose[3] ?? "").toLowerCase().replace(/\s+/g, "-");
      bang = loose[4] ?? "";
      subject = loose[5];
    }
  }
  if (!type) {
    const hit = VERB_TYPES.find(([re]) => re.test(h));
    type = hit && o.types.includes(hit[1]) ? hit[1] : o.types.includes("chore") ? "chore" : o.types[0];
    // "Fix bug in parser" becomes "fix: bug in parser", not "fix: fix bug...".
    if (hit?.[1] === "fix" || hit?.[1] === "revert") subject = subject.replace(/^\S+\s+/, "") || subject;
  }
  subject = lowerFirst(subject.trim().replace(/\.$/, ""));
  subject = subject.replace(/^(added|fixed|updated|removed|changed|created|implemented)\b/i, (w) => ({ added: "add", fixed: "fix", updated: "update", removed: "remove", changed: "change", created: "create", implemented: "implement" })[w.toLowerCase()] ?? w);
  h = `${type}${scope ? `(${scope})` : ""}${bang}: ${subject}`;
  if (h.length > o.headerMax) h = h.slice(0, o.headerMax - 3).trimEnd() + "...";
  return h;
}

/** Split batch input: one header per line, also accepting `git log --oneline` output. */
export function splitBatch(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\*?\s*[0-9a-f]{7,40}\s+(\([^)]*\)\s+)?/, "").trimEnd())
    .filter((l) => l.trim());
}
