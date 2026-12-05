// Log line parsing shared by the log viewer, parser, redactor and exception counter.
// Formats: JSON lines, logfmt, nginx/Apache access (common + combined), syslog (RFC 3164 and 5424),
// typical application logs (timestamp level [thread] logger - message), and custom grok-like patterns.

export type Level = "TRACE" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";
export const LEVELS: Level[] = ["TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL"];
export type Format = "auto" | "json" | "logfmt" | "access" | "syslog" | "app" | "custom";

export type Entry = {
  n: number; // 1-based line number of the first line
  raw: string; // full entry text including continuation lines
  ts?: number; // epoch ms
  tsRaw?: string;
  level?: Level;
  thread?: string;
  logger?: string;
  msg: string;
  fields: Record<string, string>;
  extra: string[]; // continuation lines (stack traces)
  format: Exclude<Format, "auto" | "custom"> | "custom" | "plain";
};

const LEVEL_MAP: Record<string, Level> = {
  TRACE: "TRACE", TRC: "TRACE", FINEST: "TRACE", FINER: "TRACE", VERBOSE: "TRACE", SILLY: "TRACE",
  DEBUG: "DEBUG", DBG: "DEBUG", FINE: "DEBUG", D: "DEBUG",
  INFO: "INFO", INF: "INFO", INFORMATION: "INFO", NOTICE: "INFO", I: "INFO", CONFIG: "INFO", LOG: "INFO",
  WARN: "WARN", WARNING: "WARN", WRN: "WARN", W: "WARN",
  ERROR: "ERROR", ERR: "ERROR", E: "ERROR", SEVERE: "ERROR", FAIL: "ERROR", FAILURE: "ERROR",
  FATAL: "FATAL", CRITICAL: "FATAL", CRIT: "FATAL", EMERG: "FATAL", EMERGENCY: "FATAL", ALERT: "FATAL", PANIC: "FATAL", F: "FATAL",
};
const SYSLOG_SEV: Level[] = ["FATAL", "FATAL", "FATAL", "ERROR", "WARN", "INFO", "INFO", "DEBUG"];
const PINO: Record<number, Level> = { 10: "TRACE", 20: "DEBUG", 30: "INFO", 40: "WARN", 50: "ERROR", 60: "FATAL" };

export function normLevel(s: string | number | undefined): Level | undefined {
  if (s === undefined || s === null || s === "") return undefined;
  if (typeof s === "number" || /^\d+$/.test(String(s))) return PINO[Number(s)];
  return LEVEL_MAP[String(s).toUpperCase().replace(/[^A-Z]/g, "")];
}

const MON: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** Parse a timestamp string to epoch ms. Times without a zone are read as UTC so results are stable. */
export function parseTs(s: string, year = new Date().getUTCFullYear()): number | undefined {
  s = s.trim().replace(/^\[|\]$/g, "");
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,9}))?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(s))) {
    const ms = m[7] ? Number(m[7].slice(0, 3).padEnd(3, "0")) : 0;
    let t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], ms);
    if (m[8] && m[8] !== "Z") {
      const z = /([+-])(\d{2}):?(\d{2})/.exec(m[8])!;
      t -= (z[1] === "-" ? -1 : 1) * (+z[2] * 60 + +z[3]) * 60000;
    }
    return t;
  }
  if ((m = /^(\d{2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})(?: ([+-])(\d{2})(\d{2}))?$/.exec(s))) {
    let t = Date.UTC(+m[3], MON[m[2].toLowerCase()] ?? 0, +m[1], +m[4], +m[5], +m[6]);
    if (m[7]) t -= (m[7] === "-" ? -1 : 1) * (+m[8] * 60 + +m[9]) * 60000;
    return t;
  }
  if ((m = /^(\w{3})\s+(\d{1,2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(s)) && MON[m[1].toLowerCase()] !== undefined) {
    return Date.UTC(year, MON[m[1].toLowerCase()], +m[2], +m[3], +m[4], +m[5], m[6] ? Number(m[6].slice(0, 3).padEnd(3, "0")) : 0);
  }
  if ((m = /^(\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,6}))?$/.exec(s))) return Date.UTC(1970, 0, 1, +m[1], +m[2], +m[3], m[4] ? Number(m[4].slice(0, 3).padEnd(3, "0")) : 0);
  if (/^\d{10}(\.\d+)?$/.test(s)) return Math.round(Number(s) * 1000);
  if (/^\d{13}$/.test(s)) return Number(s);
  return undefined;
}

export function fmtTs(t: number | undefined) {
  if (t === undefined) return "";
  const iso = new Date(t).toISOString();
  return t < 86400000 ? iso.slice(11, 23) : iso.replace("T", " ").slice(0, 23);
}

// ---- line matchers ----------------------------------------------------------------------------------
const TS_RE = String.raw`(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})?|\[\d{2}\/\w{3}\/\d{4}:\d{2}:\d{2}:\d{2}(?: [+-]\d{4})?\]|\w{3}\s+\d{1,2} \d{2}:\d{2}:\d{2}|\d{2}:\d{2}:\d{2}(?:[.,]\d{1,6})?)`;
const APP = new RegExp(String.raw`^\[?${TS_RE}\]?\s+(?:\[?(TRACE|DEBUG|INFO|NOTICE|WARN(?:ING)?|ERROR|ERR|SEVERE|FATAL|CRIT(?:ICAL)?|FINE|FINER|FINEST|CONFIG|VERBOSE|[TDIWEF])\]?\s*[:|-]?\s+)?(?:\[([^\]]{1,80})\]\s+)?(?:([\w$.:/-]{2,120}?)\s*(?: - |: )\s*)?(.*)$`, "i");
const LEVEL_FIRST = /^\[?(TRACE|DEBUG|INFO|NOTICE|WARN(?:ING)?|ERROR|SEVERE|FATAL|CRITICAL)\]?\s*[:|-]?\s+(.*)$/i;
const ACCESS = /^(\S+) (\S+) (\S+) \[([^\]]+)\] "([A-Z]+) (\S+)(?: (HTTP\/[\d.]+))?" (\d{3}) (\d+|-)(?: "([^"]*)" "([^"]*)")?(?: (\d+(?:\.\d+)?))?/;
const SYSLOG5424 = /^<(\d{1,3})>1 (\S+) (\S+) (\S+) (\S+) (\S+) (?:-|\[.*?\]) ?(.*)$/;
const SYSLOG3164 = /^(?:<(\d{1,3})>)?(\w{3}\s+\d{1,2} \d{2}:\d{2}:\d{2}) (\S+) ([\w./-]+)(?:\[(\d+)\])?: (.*)$/;
const LOGFMT_PAIR = /([\w.@-]+)=("(?:[^"\\]|\\.)*"|\S*)/g;

function fromJson(o: Record<string, unknown>, e: Entry) {
  const pick = (...ks: string[]) => {
    for (const k of ks) if (o[k] !== undefined && o[k] !== null && typeof o[k] !== "object") return String(o[k]);
    return undefined;
  };
  const ts = pick("@timestamp", "timestamp", "time", "ts", "date", "datetime", "t", "eventTime");
  e.tsRaw = ts;
  e.ts = ts !== undefined ? (/^\d+(\.\d+)?$/.test(ts) ? (Number(ts) > 1e12 ? Number(ts) : Math.round(Number(ts) * 1000)) : parseTs(ts) ?? (Number.isNaN(Date.parse(ts)) ? undefined : Date.parse(ts))) : undefined;
  e.level = normLevel(pick("level", "severity", "lvl", "loglevel", "log.level", "levelname", "@l", "Level") ?? (typeof o.level === "number" ? String(o.level) : undefined));
  e.msg = pick("message", "msg", "@m", "@mt", "text", "event", "Message") ?? "";
  e.logger = pick("logger", "logger_name", "name", "module", "component", "category", "SourceContext");
  e.thread = pick("thread", "thread_name", "threadName", "tid");
  for (const [k, v] of Object.entries(o)) e.fields[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
  const st = pick("stack_trace", "stack", "exception", "err.stack", "error.stack_trace", "exc_info", "@x");
  const err = o.err as Record<string, unknown> | undefined;
  const stack = st ?? (err && typeof err.stack === "string" ? err.stack : undefined);
  if (stack) e.extra.push(...stack.split("\n"));
}

/** Parse one line in the given format; returns null if it does not match. */
export function parseLine(line: string, f: Exclude<Format, "auto" | "custom">, n = 0): Entry | null {
  const e: Entry = { n, raw: line, msg: line, fields: {}, extra: [], format: f };
  let m: RegExpExecArray | null;
  switch (f) {
    case "json": {
      const s = line.trim();
      if (!s.startsWith("{")) return null;
      try {
        fromJson(JSON.parse(s), e);
        return e;
      } catch {
        return null;
      }
    }
    case "logfmt": {
      const pairs = [...line.matchAll(LOGFMT_PAIR)];
      if (pairs.length < 2) return null;
      for (const p of pairs) e.fields[p[1]] = p[2].startsWith('"') ? p[2].slice(1, -1).replace(/\\"/g, '"') : p[2];
      const o = e.fields;
      e.tsRaw = o.time ?? o.ts ?? o.t ?? o.timestamp;
      e.ts = e.tsRaw ? parseTs(e.tsRaw) ?? (Number.isNaN(Date.parse(e.tsRaw)) ? undefined : Date.parse(e.tsRaw)) : undefined;
      e.level = normLevel(o.level ?? o.lvl ?? o.severity);
      e.msg = o.msg ?? o.message ?? "";
      e.logger = o.logger ?? o.module ?? o.component ?? o.caller;
      return e;
    }
    case "access": {
      if (!(m = ACCESS.exec(line))) return null;
      const [, ip, ident, user, ts, method, path, proto, status, bytes, ref, ua, rt] = m;
      Object.assign(e.fields, { ip, ident, user, method, path, protocol: proto ?? "", status, bytes: bytes === "-" ? "0" : bytes, referer: ref ?? "", user_agent: ua ?? "", request_time: rt ?? "" });
      e.tsRaw = ts;
      e.ts = parseTs(ts);
      const s = Number(status);
      e.level = s >= 500 ? "ERROR" : s >= 400 ? "WARN" : "INFO";
      e.msg = `${method} ${path} ${status}`;
      return e;
    }
    case "syslog": {
      if ((m = SYSLOG5424.exec(line))) {
        const pri = Number(m[1]);
        Object.assign(e.fields, { facility: String(pri >> 3), severity: String(pri & 7), host: m[3], app: m[4], pid: m[5], msgid: m[6] });
        e.tsRaw = m[2];
        e.ts = parseTs(m[2]) ?? (Number.isNaN(Date.parse(m[2])) ? undefined : Date.parse(m[2]));
        e.level = SYSLOG_SEV[pri & 7];
        e.logger = m[4];
        e.msg = m[7];
        return e;
      }
      if ((m = SYSLOG3164.exec(line))) {
        Object.assign(e.fields, { host: m[3], app: m[4], pid: m[5] ?? "" });
        if (m[1]) e.fields.severity = String(Number(m[1]) & 7);
        e.tsRaw = m[2];
        e.ts = parseTs(m[2]);
        e.level = m[1] ? SYSLOG_SEV[Number(m[1]) & 7] : guessLevel(m[6]);
        e.logger = m[4];
        e.msg = m[6];
        return e;
      }
      return null;
    }
    case "app": {
      if ((m = APP.exec(line))) {
        e.tsRaw = m[1];
        e.ts = parseTs(m[1]);
        e.level = normLevel(m[2]) ?? guessLevel(m[5]);
        e.thread = m[3];
        e.logger = m[4];
        e.msg = m[5];
        return e;
      }
      if ((m = LEVEL_FIRST.exec(line))) {
        e.level = normLevel(m[1]);
        e.msg = m[2];
        return e;
      }
      return null;
    }
  }
}

function guessLevel(msg: string): Level | undefined {
  if (/\b(?:fatal|panic|critical)\b/i.test(msg)) return "FATAL";
  if (/\b(?:error|exception|failed|failure)\b/i.test(msg)) return "ERROR";
  if (/\bwarn(?:ing)?\b/i.test(msg)) return "WARN";
  return undefined;
}

/** Detect the most likely format from the first non-empty lines. */
export function detectFormat(text: string): Exclude<Format, "auto" | "custom"> | "plain" {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 40);
  if (!lines.length) return "plain";
  const order: Exclude<Format, "auto" | "custom">[] = ["json", "access", "syslog", "logfmt", "app"];
  let best: Exclude<Format, "auto" | "custom"> | "plain" = "plain";
  let bestN = 0;
  for (const f of order) {
    const hits = lines.filter((l) => parseLine(l, f)).length;
    if (hits > bestN && hits >= Math.max(1, lines.length * 0.3)) {
      best = f;
      bestN = hits;
    }
  }
  return best;
}

/** A line continues the previous entry when it is indented, a stack frame, or a "Caused by". */
export function isContinuation(line: string) {
  return /^\s+\S/.test(line) || /^(?:Caused by|Suppressed|\.\.\. \d+ more|Traceback|During handling|The above exception)/.test(line) || /^[\w$.]+(?:Exception|Error)(?::|$)/.test(line);
}

// ---- custom grok-like patterns ----------------------------------------------------------------------
const GROK: Record<string, string> = {
  TIMESTAMP: String.raw`\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?`,
  ISO8601: String.raw`\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?`,
  HTTPDATE: String.raw`\d{2}\/\w{3}\/\d{4}:\d{2}:\d{2}:\d{2} [+-]\d{4}`,
  SYSLOGTIME: String.raw`\w{3}\s+\d{1,2} \d{2}:\d{2}:\d{2}`,
  TIME: String.raw`\d{2}:\d{2}:\d{2}(?:[.,]\d+)?`,
  DATE: String.raw`\d{4}-\d{2}-\d{2}`,
  LEVEL: String.raw`[A-Za-z]+`,
  LOGLEVEL: String.raw`[A-Za-z]+`,
  IP: String.raw`[0-9a-fA-F.:]+`,
  INT: String.raw`[+-]?\d+`,
  NUMBER: String.raw`[+-]?\d+(?:\.\d+)?`,
  WORD: String.raw`\w+`,
  NOTSPACE: String.raw`\S+`,
  QS: String.raw`"(?:[^"\\]|\\.)*"`,
  QUOTEDSTRING: String.raw`"(?:[^"\\]|\\.)*"`,
  UUID: String.raw`[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}`,
  PATH: String.raw`[^\s?]+`,
  URI: String.raw`\S+`,
  DATA: ".*?",
  GREEDYDATA: ".*",
};
export const GROK_TYPES = Object.keys(GROK);

/** Build a RegExp from "%{TYPE:name}" / "%{name}" tokens, or a raw regex with named groups if it starts with ^ or (. */
export function compilePattern(p: string): { re: RegExp; names: string[] } {
  if (/^\^|^\(\?<|^\/.*\/[a-z]*$/.test(p.trim())) {
    const src = p.trim().replace(/^\/(.*)\/[a-z]*$/, "$1");
    const re = new RegExp(src);
    const names = [...src.matchAll(/\(\?<([A-Za-z_]\w*)>/g)].map((m) => m[1]);
    return { re, names };
  }
  const names: string[] = [];
  let src = "";
  let last = 0;
  const tokRe = /%\{([A-Z0-9_]+)(?::([A-Za-z_][\w]*))?\}|%\{([a-z_][\w]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = tokRe.exec(p))) {
    src += p.slice(last, m.index).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ +/g, "\\s+");
    last = tokRe.lastIndex;
    const type = m[1] ?? "";
    const name = m[2] ?? m[3] ?? type.toLowerCase();
    const body = m[1] ? GROK[type] ?? "\\S+" : "\\S+";
    const uniq = names.includes(name) ? `${name}_${names.length}` : name;
    names.push(uniq);
    src += `(?<${uniq}>${body})`;
  }
  src += p.slice(last).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ +/g, "\\s+");
  // the last field soaks up the rest when it is a default \S+ at the end
  return { re: new RegExp(`^${src}`), names };
}

export function parseCustom(line: string, re: RegExp, n: number): Entry | null {
  const m = re.exec(line);
  if (!m?.groups) return null;
  const g = m.groups;
  const e: Entry = { n, raw: line, msg: line, fields: {}, extra: [], format: "custom" };
  for (const [k, v] of Object.entries(g)) if (v !== undefined) e.fields[k] = v;
  const get = (...ks: string[]) => ks.map((k) => Object.keys(g).find((x) => x.toLowerCase() === k)).find((k) => k && g[k] !== undefined);
  const tk = get("timestamp", "time", "ts", "date", "datetime");
  if (tk) {
    e.tsRaw = g[tk];
    e.ts = parseTs(g[tk]);
  }
  const lk = get("level", "loglevel", "severity", "lvl");
  if (lk) e.level = normLevel(g[lk]);
  const mk = get("message", "msg", "text");
  e.msg = mk ? g[mk] : line.slice(m[0].length).trim() || line;
  const th = get("thread");
  if (th) e.thread = g[th];
  const lg = get("logger", "class", "module", "component", "source");
  if (lg) e.logger = g[lg];
  return e;
}

const FALLBACK: Exclude<Format, "auto" | "custom">[] = ["json", "access", "syslog", "app", "logfmt"];

/** Split text into entries using the format; continuation lines (stack traces) attach to the previous entry. */
export function parseLog(text: string, format: Format, custom?: RegExp): { entries: Entry[]; format: Entry["format"] } {
  const fmtUsed: Entry["format"] = format === "auto" ? detectFormat(text) : format;
  const lines = text.split(/\r?\n/);
  const entries: Entry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    let e: Entry | null = null;
    if (fmtUsed === "custom") e = custom ? parseCustom(line, custom, i + 1) : null;
    else if (fmtUsed !== "plain") e = parseLine(line, fmtUsed, i + 1);
    // mixed logs: a line that is not a continuation may be in another format
    if (!e && fmtUsed !== "custom" && !isContinuation(line)) for (const f of FALLBACK) if (f !== fmtUsed && (e = parseLine(line, f, i + 1))) break;
    const prev = entries[entries.length - 1];
    if (!e && prev && isContinuation(line)) {
      prev.extra.push(line);
      prev.raw += `\n${line}`;
      continue;
    }
    if (!e) e = { n: i + 1, raw: line, msg: line, fields: {}, extra: [], format: "plain", level: fmtUsed === "plain" ? plainLevel(line) : undefined };
    if (e.format === "plain" && !e.ts) {
      const tm = new RegExp(`^\\[?${TS_RE}\\]?`).exec(line);
      if (tm) {
        e.tsRaw = tm[1];
        e.ts = parseTs(tm[1]);
      }
    }
    entries.push(e);
  }
  return { entries, format: fmtUsed };
}

function plainLevel(line: string): Level | undefined {
  const m = /\b(TRACE|DEBUG|INFO|NOTICE|WARN(?:ING)?|ERROR|SEVERE|FATAL|CRITICAL)\b/.exec(line);
  return m ? normLevel(m[1]) : guessLevel(line);
}

export const LEVEL_CLASS: Record<Level, string> = {
  TRACE: "text-text-tertiary",
  DEBUG: "text-text-secondary",
  INFO: "text-semantic-info",
  WARN: "text-semantic-warning",
  ERROR: "text-semantic-error",
  FATAL: "text-semantic-error font-semibold",
};
