// Dockerfile best-practice linter, rule ids follow hadolint (DLxxxx) so findings are searchable.
// Messages are `t` keys named after the rule id.
import type { Issue, Severity } from "./ui";

type Instr = { cmd: string; args: string; line: number; raw: string };
const KNOWN = ["FROM", "RUN", "CMD", "LABEL", "MAINTAINER", "EXPOSE", "ENV", "ADD", "COPY", "ENTRYPOINT", "VOLUME", "USER", "WORKDIR", "ARG", "ONBUILD", "STOPSIGNAL", "HEALTHCHECK", "SHELL"];

export const DOCKER_RULES: { id: string; sev: Severity }[] = [
  { id: "DL3000", sev: "error" }, { id: "DL3001", sev: "info" }, { id: "DL3002", sev: "warning" }, { id: "DL3003", sev: "warning" }, { id: "DL3004", sev: "error" }, { id: "DL3005", sev: "error" }, { id: "DL3006", sev: "warning" }, { id: "DL3007", sev: "warning" }, { id: "DL3008", sev: "info" }, { id: "DL3009", sev: "info" }, { id: "DL3011", sev: "error" }, { id: "DL3012", sev: "error" }, { id: "DL3013", sev: "info" }, { id: "DL3014", sev: "warning" }, { id: "DL3015", sev: "info" }, { id: "DL3016", sev: "info" }, { id: "DL3018", sev: "info" }, { id: "DL3019", sev: "info" }, { id: "DL3020", sev: "error" }, { id: "DL3021", sev: "error" }, { id: "DL3022", sev: "warning" }, { id: "DL3023", sev: "error" }, { id: "DL3024", sev: "error" }, { id: "DL3025", sev: "warning" }, { id: "DL3027", sev: "warning" }, { id: "DL3029", sev: "warning" }, { id: "DL3032", sev: "warning" }, { id: "DL3042", sev: "warning" }, { id: "DL3043", sev: "error" }, { id: "DL3044", sev: "error" }, { id: "DL3045", sev: "warning" }, { id: "DL3059", sev: "info" }, { id: "DL4000", sev: "error" }, { id: "DL4001", sev: "warning" }, { id: "DL4003", sev: "warning" }, { id: "DL4004", sev: "error" }, { id: "DL4006", sev: "warning" }, { id: "NK1001", sev: "error" }, { id: "NK1002", sev: "error" }, { id: "NK1003", sev: "warning" }, { id: "NK1004", sev: "warning" }, { id: "NK1005", sev: "info" }, { id: "NK1006", sev: "error" },
];
const SEV = Object.fromEntries(DOCKER_RULES.map((r) => [r.id, r.sev]));

function parse(text: string): { instrs: Instr[]; issues: Issue[]; escape: string } {
  const lines = text.split(/\r?\n/);
  let escape = "\\";
  const issues: Issue[] = [];
  // Parser directives at the very top
  for (const l of lines) {
    const m = /^#\s*(\w+)\s*=\s*(\S+)/.exec(l);
    if (!m) break;
    if (m[1].toLowerCase() === "escape") escape = m[2];
  }
  const instrs: Instr[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || /^\s*#/.test(line)) {
      i++;
      continue;
    }
    const start = i;
    let buf = line;
    // heredoc support: RUN <<EOF ... EOF
    const hd = /<<-?["']?(\w+)["']?/.exec(line);
    while (buf.trimEnd().endsWith(escape) && i + 1 < lines.length) {
      i++;
      const next = lines[i];
      if (/^\s*#/.test(next)) continue;
      buf = buf.trimEnd().slice(0, -escape.length) + " " + next.trim();
    }
    if (hd && /^\s*(RUN|COPY|ADD)\b/i.test(line)) {
      const body: string[] = [];
      while (i + 1 < lines.length && lines[i + 1].trim() !== hd[1]) body.push(lines[++i]);
      i++;
      buf += "\n" + body.join("\n");
    }
    i++;
    const m = /^\s*([A-Za-z]+)(\s+([\s\S]*))?$/.exec(buf);
    if (!m) {
      issues.push({ severity: "error", code: "NK1001", rule: "NK1001", vars: { c: buf.trim().split(/\s/)[0] }, line: start + 1, col: 1 });
      continue;
    }
    instrs.push({ cmd: m[1].toUpperCase(), args: (m[3] ?? "").trim(), line: start + 1, raw: m[1] });
  }
  return { instrs, issues, escape };
}

function flags(args: string) {
  const out: Record<string, string> = {};
  let rest = args;
  for (;;) {
    const m = /^--([\w-]+)(?:=(\S+))?\s*/.exec(rest);
    if (!m) break;
    out[m[1]] = m[2] ?? "";
    rest = rest.slice(m[0].length);
  }
  return { flags: out, rest };
}

const isJsonForm = (s: string) => s.trim().startsWith("[");

export function lintDockerfile(text: string, ignored: Set<string>) {
  const { instrs, issues } = parse(text);
  const add = (id: string, line: number, vars: Record<string, string | number> = {}) => {
    if (ignored.has(id)) return;
    issues.push({ severity: SEV[id] ?? "warning", code: id, rule: id, vars, line, col: 1 });
  };
  const stages: string[] = [];
  let stageIdx = -1;
  let currentStage = "";
  let user: { name: string; line: number } | null = null;
  let workdirSet = false;
  let shellSet = false;
  let lastRun = -10;
  let cmdCount = 0,
    epCount = 0,
    hcCount = 0;
  let sawFrom = false;
  let usesCurl = false,
    usesWget = false;
  const args = new Set<string>();
  instrs.forEach((ins, idx) => {
    const { cmd, line } = ins;
    if (!KNOWN.includes(cmd)) {
      add("NK1001", line, { c: ins.raw });
      return;
    }
    if (ins.raw !== cmd && ins.raw !== cmd.toLowerCase()) add("NK1005", line, { c: ins.raw });
    if (!sawFrom && cmd !== "FROM" && cmd !== "ARG") add("NK1002", line, { c: cmd });
    if (cmd === "FROM") {
      sawFrom = true;
      stageIdx++;
      cmdCount = epCount = hcCount = 0;
      user = null;
      workdirSet = false;
      const { flags: f, rest } = flags(ins.args);
      if (f.platform !== undefined && !/\$/.test(f.platform)) add("DL3029", line);
      const [image, as, alias] = rest.split(/\s+/);
      if (as && as.toLowerCase() === "as" && alias) {
        if (stages.includes(alias.toLowerCase())) add("DL3024", line, { a: alias });
        stages.push(alias.toLowerCase());
        currentStage = alias.toLowerCase();
      } else {
        stages.push(String(stageIdx));
        currentStage = String(stageIdx);
      }
      if (image && image !== "scratch" && !/\$/.test(image) && !stages.slice(0, -1).includes(image.toLowerCase())) {
        const last = image.split("/").pop() ?? "";
        if (image.includes("@")) {
          /* pinned by digest */
        } else if (!last.includes(":")) add("DL3006", line, { i: image });
        else if (/:latest$/.test(image)) add("DL3007", line, { i: image });
      }
      return;
    }
    if (cmd === "MAINTAINER") add("DL4000", line);
    if (cmd === "ARG") {
      const name = ins.args.split("=")[0].trim();
      args.add(name);
      if (/(PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY)/i.test(name)) add("NK1003", line, { k: name });
    }
    if (cmd === "ENV") {
      const pairs = ins.args.includes("=") ? [...ins.args.matchAll(/([\w.-]+)=("(?:[^"\\]|\\.)*"|'[^']*'|\S*)/g)].map((m) => [m[1], m[2]]) : [[ins.args.split(/\s+/)[0], ins.args.split(/\s+/).slice(1).join(" ")]];
      const defined = new Set<string>();
      for (const [k, v] of pairs) {
        for (const ref of v.matchAll(/\$\{?(\w+)/g)) if (defined.has(ref[1])) add("DL3044", line, { k: ref[1] });
        defined.add(k);
        if (/(PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY)/i.test(k) && v && !/^\$/.test(v)) add("NK1003", line, { k });
      }
    }
    if (cmd === "WORKDIR") {
      workdirSet = true;
      if (!/^(\/|\$|[A-Za-z]:[\\/]|")/.test(ins.args)) add("DL3000", line);
    }
    if (cmd === "USER") user = { name: ins.args.split(":")[0].trim(), line };
    if (cmd === "SHELL") {
      shellSet = true;
      if (!isJsonForm(ins.args)) add("NK1006", line, { c: "SHELL" });
    }
    if (cmd === "EXPOSE")
      for (const p of ins.args.split(/\s+/)) {
        if (/\$/.test(p)) continue;
        const [num] = p.split("/");
        if (!num.split("-").every((n) => /^\d+$/.test(n) && +n <= 65535)) add("DL3011", line, { p });
      }
    if (cmd === "CMD" || cmd === "ENTRYPOINT") {
      if (cmd === "CMD" && ++cmdCount === 2) add("DL4003", line);
      if (cmd === "ENTRYPOINT" && ++epCount === 2) add("DL4004", line);
      if (isJsonForm(ins.args)) {
        try {
          const v = JSON.parse(ins.args);
          if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) add("NK1006", line, { c: cmd });
        } catch {
          add("NK1006", line, { c: cmd });
        }
      } else if (ins.args) add("DL3025", line, { c: cmd });
    }
    if (cmd === "HEALTHCHECK" && ++hcCount === 2) add("DL3012", line);
    if (cmd === "ONBUILD" && /^\s*(ONBUILD|FROM|MAINTAINER)\b/i.test(ins.args)) add("DL3043", line);
    if (cmd === "ADD") {
      const { rest } = flags(ins.args);
      const parts = isJsonForm(rest) ? (safeJson(rest) ?? []) : rest.split(/\s+/);
      const srcs = parts.slice(0, -1);
      if (srcs.length && srcs.every((s) => !/^(https?|git):\/\//.test(s) && !/\.(tar|tar\.gz|tgz|tar\.bz2|tbz2|tar\.xz|txz|zip|gz|bz2|xz)$/i.test(s) && !s.endsWith(".git"))) add("DL3020", line);
    }
    if (cmd === "COPY" || cmd === "ADD") {
      const { flags: f, rest } = flags(ins.args);
      const parts = isJsonForm(rest) ? (safeJson(rest) ?? []) : rest.split(/\s+/).filter(Boolean);
      if (parts.length > 2 && !String(parts[parts.length - 1]).endsWith("/")) add("DL3021", line);
      if (cmd === "COPY" && f.from !== undefined) {
        const from = f.from.toLowerCase();
        if (from === currentStage) add("DL3023", line);
        else if (!stages.includes(from) && !/[/:.$]/.test(from)) add("DL3022", line, { s: f.from });
      }
      const dest = String(parts[parts.length - 1] ?? "");
      if (dest && !workdirSet && !/^(\/|\$|[A-Za-z]:)/.test(dest) && !dest.startsWith("~")) add("DL3045", line);
    }
    if (cmd === "RUN") {
      const { rest } = flags(ins.args);
      const sh = rest;
      if (idx === lastRun + 1 && instrs[idx - 1]?.cmd === "RUN") add("DL3059", line);
      lastRun = idx;
      const segs = sh.split(/&&|\|\||;|\n/).map((s) => s.trim());
      if (/(^|\s|;|&&)cd\s+\S/.test(sh) && !/&&\s*cd\s+-/.test(sh)) add("DL3003", line);
      if (/(^|[\s;&|])sudo\s/.test(sh)) add("DL3004", line);
      if (/\b(ssh|vim|shutdown|service|ps|free|top|kill|mount|ifconfig)\s/.test(segs.map((s) => s.split(/\s+/)[0] + " ").join(""))) add("DL3001", line);
      for (const s of segs) {
        if (/^apt-get\s+(.*\s)?(upgrade|dist-upgrade)\b/.test(s)) add("DL3005", line);
        if (/^apt\s+(install|update|upgrade)/.test(s)) add("DL3027", line);
        if (/^apt-get\s+(.*\s)?install\b/.test(s)) {
          if (!/\s(-y|--yes|-qq|--assume-yes|-[a-z]*y[a-z]*)(\s|$)/.test(s)) add("DL3014", line);
          if (!/--no-install-recommends/.test(s)) add("DL3015", line);
          const pk = s.replace(/^apt-get\s+.*?install\s+/, "").split(/\s+/).filter((x) => x && !x.startsWith("-"));
          if (pk.some((p) => !p.includes("="))) add("DL3008", line);
        }
        if (/^(pip3?|python3?\s+-m\s+pip)\s+install\b/.test(s)) {
          if (!/--no-cache-dir/.test(s) && !/PIP_NO_CACHE_DIR/.test(text)) add("DL3042", line);
          const pk = s.replace(/^.*?install\s+/, "").split(/\s+/).filter((x) => x && !x.startsWith("-"));
          if (!/-r\s|--requirement/.test(s) && pk.some((p) => !/[=<>~@]|\.(whl|tar\.gz)$|^\.|\//.test(p))) add("DL3013", line);
        }
        if (/^npm\s+(i|install)\s+\S/.test(s) && !/^npm\s+(i|install)\s*(-\S+\s*)*$/.test(s)) {
          const pk = s.replace(/^npm\s+(i|install)\s+/, "").split(/\s+/).filter((x) => x && !x.startsWith("-"));
          if (pk.some((p) => !/@[\d^~]|\.tgz$|^\.|\//.test(p.replace(/^@/, "")))) add("DL3016", line);
        }
        if (/^apk\s+(.*\s)?add\b/.test(s)) {
          if (!/--no-cache/.test(s)) add("DL3019", line);
          const pk = s.replace(/^apk\s+.*?add\s+/, "").split(/\s+/).filter((x) => x && !x.startsWith("-"));
          if (pk.some((p) => !p.includes("="))) add("DL3018", line);
        }
        if (/^(yum|dnf|microdnf)\s+(.*\s)?install\b/.test(s) && !/(yum|dnf)\s+clean\s+all/.test(sh)) add("DL3032", line);
        if (/^(curl|wget)\b.*\|\s*(ba|z)?sh\b/.test(s)) add("NK1004", line);
        if (/^curl\b/.test(s)) usesCurl = true;
        if (/^wget\b/.test(s)) usesWget = true;
      }
      if (/apt-get\s+(.*\s)?install/.test(sh) && !/rm\s+-[rf]+\s+\/var\/lib\/apt\/lists/.test(sh) && !/--mount=type=cache/.test(ins.args)) add("DL3009", line);
      if (/\|/.test(sh.replace(/\|\|/g, "")) && !shellSet && !/set\s+-[a-z]*o\s+pipefail|set\s+-o\s+pipefail/.test(sh) && !isJsonForm(sh)) add("DL4006", line);
    }
  });
  if (!sawFrom && instrs.length) add("NK1002", 1, { c: instrs[0].cmd });
  if (usesCurl && usesWget) add("DL4001", instrs.find((i) => i.cmd === "RUN" && /\bwget\b/.test(i.args))?.line ?? 1);
  const u = user as { name: string; line: number } | null;
  if (u && (u.name === "root" || u.name === "0")) add("DL3002", u.line);
  issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  return { issues, stats: { instructions: instrs.length, stages: stages.length } };
}

function safeJson(s: string): string[] | null {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.map(String) : null;
  } catch {
    return null;
  }
}
