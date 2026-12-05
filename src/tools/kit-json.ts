// Shared JSON repair for every tool that parses JSON a person typed or pasted. The kit's JsonFixButton
// offers it as a "Fix it for me" button under a parse error.

/**
 * Best-effort repair of common hand-written JSON mistakes: comments, trailing commas,
 * single-quoted strings, unquoted keys, Python/JS literals (None, True, False, undefined, NaN).
 * Returns the repaired text only when it then parses; otherwise null.
 */
export function repairJson(s: string): string | null {
  let out = "";
  let i = 0;
  const n = s.length;
  while (i < n) {
    const ch = s[i];
    if (ch === '"' || ch === "'") {
      const q = ch;
      let j = i + 1;
      let body = "";
      while (j < n && s[j] !== q) {
        if (s[j] === "\\" && j + 1 < n) {
          body += s[j] + s[j + 1];
          j += 2;
          continue;
        }
        if (q === "'" && s[j] === '"') body += '\\"';
        else if (s[j] === "\n") body += "\\n";
        else body += s[j];
        j++;
      }
      out += '"' + (q === "'" ? body.replace(/\\'/g, "'") : body) + '"';
      i = j + 1;
      continue;
    }
    if (ch === "/" && s[i + 1] === "/") {
      while (i < n && s[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && s[i + 1] === "*") {
      const end = s.indexOf("*/", i + 2);
      i = end < 0 ? n : end + 2;
      continue;
    }
    if (ch === "#") {
      while (i < n && s[i] !== "\n") i++;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < n && /[\w$]/.test(s[j])) j++;
      const word = s.slice(i, j);
      let k = j;
      while (k < n && /\s/.test(s[k])) k++;
      if (s[k] === ":") out += JSON.stringify(word);
      else out += ({ None: "null", undefined: "null", NaN: "null", Infinity: "null", True: "true", False: "false" } as Record<string, string>)[word] ?? word;
      i = j;
      continue;
    }
    if (ch === ",") {
      let k = i + 1;
      while (k < n && /\s/.test(s[k])) k++;
      if (s[k] === "}" || s[k] === "]") {
        i++;
        continue;
      }
    }
    out += ch;
    i++;
  }
  try {
    JSON.parse(out);
    return out;
  } catch {
    return null;
  }
}
