// .env parsing and writing for the devops pack (dotenv-compatible).

export type EnvEntry = { key: string; value: string; line: number; comment?: string };
export type EnvParse = { entries: EnvEntry[]; errors: { line: number; text: string }[]; duplicates: string[] };

/**
 * Parse dotenv text: KEY=value, optional `export `, # comments, single quotes (literal), double quotes
 * (\n \t \" \\ escapes, may span lines), backticks, and inline comments after unquoted values.
 */
export function parseEnv(text: string): EnvParse {
  const src = text.replace(/\r\n?/g, "\n").split("\n");
  const entries: EnvEntry[] = [];
  const errors: EnvParse["errors"] = [];
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  let pending: string | undefined;
  for (let i = 0; i < src.length; i++) {
    const raw = src[i];
    const line = raw.trim();
    if (!line) {
      pending = undefined;
      continue;
    }
    if (line.startsWith("#")) {
      pending = line.replace(/^#+\s?/, "");
      continue;
    }
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*[=:]\s?(.*)$/.exec(line);
    if (!m) {
      errors.push({ line: i + 1, text: raw });
      pending = undefined;
      continue;
    }
    const key = m[1];
    let rest = m[2];
    let value: string;
    const q = rest[0];
    if (q === '"' || q === "'" || q === "`") {
      let body = rest.slice(1);
      let end = findClose(body, q);
      const start = i;
      while (end < 0 && i + 1 < src.length) {
        i++;
        body += "\n" + src[i];
        end = findClose(body, q);
      }
      if (end < 0) {
        errors.push({ line: start + 1, text: raw });
        value = body;
      } else value = body.slice(0, end);
      if (q === '"') value = value.replace(/\\(n|r|t|"|\\)/g, (_, c) => ({ n: "\n", r: "\r", t: "\t", '"': '"', "\\": "\\" })[c as "n"]);
    } else {
      const hash = rest.search(/\s#/);
      if (hash >= 0) rest = rest.slice(0, hash);
      value = rest.trim();
    }
    if (seen.has(key)) duplicates.add(key);
    seen.add(key);
    entries.push({ key, value, line: i + 1, comment: pending });
    pending = undefined;
  }
  return { entries, errors, duplicates: [...duplicates] };
}

function findClose(s: string, q: string) {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && q === '"') {
      i++;
      continue;
    }
    if (s[i] === q) return i;
  }
  return -1;
}

/** Last value wins, like dotenv with override. */
export function envMap(text: string) {
  const m = new Map<string, string>();
  for (const e of parseEnv(text).entries) m.set(e.key, e.value);
  return m;
}

/** Quote a value for a .env file only when needed. */
export function envValue(v: string) {
  if (v === "") return "";
  if (/^[A-Za-z0-9_./:@%+,~-]+$/.test(v)) return v;
  if (!v.includes("'") && !v.includes("\n")) return `'${v}'`;
  return '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"';
}

export function envLine(k: string, v: string) {
  return `${k}=${envValue(v)}`;
}
