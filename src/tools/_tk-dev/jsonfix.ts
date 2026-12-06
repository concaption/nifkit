// JSON repair with a list of what was fixed, for the json-repair tool. A single pass scanner that rewrites
// hand-written, truncated or JavaScript/Python-flavoured JSON into strict JSON. Falls back to the kit's
// repairJson when its own result still does not parse. Pure (no DOM): unit-checked in node.
import { repairJson } from "../kit-json";

export type FixCode =
  | "fence"
  | "wrapper"
  | "comments"
  | "singleQuotes"
  | "smartQuotes"
  | "controlChars"
  | "unquotedKeys"
  | "bareWords"
  | "literals"
  | "numbers"
  | "trailingComma"
  | "extraComma"
  | "missingComma"
  | "missingValue"
  | "unclosedString"
  | "unclosed"
  | "extraClose"
  | "mismatch"
  | "stray"
  | "multipleValues";

export type RepairResult = { ok: true; value: unknown; fixes: [FixCode, number][]; wasValid: boolean } | { ok: false; error: string; fixes: [FixCode, number][] };

const OPEN_QUOTE: Record<string, string> = { '"': '"', "'": "'", "`": "`", "\u201C": "\u201D", "\u2018": "\u2019", "\u201D": "\u201D", "\u2019": "\u2019" };
const LITERALS: Record<string, string> = { true: "true", false: "false", null: "null", True: "true", False: "false", None: "null", TRUE: "true", FALSE: "false", NULL: "null", undefined: "null", NaN: "null", Infinity: "null" };

export function repairJsonDetailed(input: string): RepairResult {
  const fixes = new Map<FixCode, number>();
  const add = (k: FixCode, n = 1) => fixes.set(k, (fixes.get(k) ?? 0) + n);
  const list = () => [...fixes.entries()];

  let s = input.replace(/^\uFEFF/, "");
  try {
    return { ok: true, value: JSON.parse(s), fixes: [], wasValid: true };
  } catch {
    /* repair below */
  }

  const fence = s.match(/^\s*```[\w-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```\s*$/);
  if (fence) {
    s = fence[1];
    add("fence");
  }
  const jsonp = s.match(/^\s*[A-Za-z_$][\w$.]*\s*\(\s*([[{][\s\S]*[\]}])\s*\)\s*;?\s*$/);
  const assign = s.match(/^\s*(?:(?:var|let|const|export\s+default|module\.exports\s*=)\s*(?:[A-Za-z_$][\w$]*\s*=\s*)?|[A-Za-z_$][\w$.]*\s*=\s*)([[{][\s\S]*?)\s*;?\s*$/);
  if (jsonp) {
    s = jsonp[1];
    add("wrapper");
  } else if (assign) {
    s = assign[1];
    add("wrapper");
  }

  const n = s.length;
  let out = "";
  const stack: string[] = [];
  let last: "value" | "open" | "comma" | "colon" | null = null;
  let pendingComma = false;
  let topValues = 0;

  const nextNonWs = (from: number) => {
    let k = from;
    for (;;) {
      while (k < n && /\s/.test(s[k])) k++;
      if (s[k] === "/" && s[k + 1] === "/") {
        while (k < n && s[k] !== "\n") k++;
        continue;
      }
      if (s[k] === "/" && s[k + 1] === "*") {
        const e = s.indexOf("*/", k + 2);
        k = e < 0 ? n : e + 2;
        continue;
      }
      return k;
    }
  };
  const beforeValue = () => {
    if (pendingComma) {
      out += ",";
      pendingComma = false;
    } else if (last === "value") {
      if (stack.length) {
        out += ",";
        add("missingComma");
      } else {
        out += ",";
        topValues++;
      }
    }
    if (!stack.length && last === null) topValues = Math.max(topValues, 1);
  };

  let i = 0;
  while (i < n) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      out += ch;
      i++;
      continue;
    }
    if (ch === "/" && (s[i + 1] === "/" || s[i + 1] === "*")) {
      if (s[i + 1] === "/") while (i < n && s[i] !== "\n") i++;
      else {
        const e = s.indexOf("*/", i + 2);
        i = e < 0 ? n : e + 2;
      }
      add("comments");
      continue;
    }
    if (ch === "#") {
      while (i < n && s[i] !== "\n") i++;
      add("comments");
      continue;
    }
    if (OPEN_QUOTE[ch]) {
      const close = OPEN_QUOTE[ch];
      const smart = ch !== '"' && ch !== "'" && ch !== "`";
      if (smart) add("smartQuotes");
      else if (ch !== '"') add("singleQuotes");
      let j = i + 1;
      let body = "";
      let closed = false;
      while (j < n) {
        const d = s[j];
        if (d === "\\" && j + 1 < n) {
          const e = s[j + 1];
          if (e === "'" || e === "`") body += e;
          else if (/["\\/bfnrtu]/.test(e)) body += d + e;
          else body += e; // invalid escape like \x or \a: keep the character
          j += 2;
          continue;
        }
        if (d === close || (smart && (d === ch || d === '"'))) {
          closed = true;
          break;
        }
        if (d === '"') body += '\\"';
        else if (d === "\n") {
          body += "\\n";
          add("controlChars");
        } else if (d === "\r") {
          body += "\\r";
          add("controlChars");
        } else if (d === "\t") {
          body += "\\t";
          add("controlChars");
        } else if (d.charCodeAt(0) < 0x20) {
          body += "\\u" + d.charCodeAt(0).toString(16).padStart(4, "0");
          add("controlChars");
        } else body += d;
        j++;
      }
      if (!closed) add("unclosedString");
      const isKey = stack[stack.length - 1] === "{" && s[nextNonWs(j + 1)] === ":";
      if (!(isKey && last === "colon")) beforeValue();
      out += '"' + body + '"';
      i = closed ? j + 1 : n;
      last = "value";
      continue;
    }
    if (ch === "{" || ch === "[") {
      beforeValue();
      stack.push(ch);
      out += ch;
      last = "open";
      i++;
      continue;
    }
    if (ch === "}" || ch === "]") {
      if (pendingComma) {
        pendingComma = false;
        add("trailingComma");
      }
      if (last === "colon") {
        out += "null";
        add("missingValue");
      }
      if (!stack.length) {
        add("extraClose");
        i++;
        continue;
      }
      const top = stack.pop()!;
      const want = top === "{" ? "}" : "]";
      if (want !== ch) add("mismatch");
      out += want;
      last = "value";
      i++;
      continue;
    }
    if (ch === ",") {
      if (last === "open" || last === "comma" || last === null || pendingComma) add("extraComma");
      else if (last === "colon") {
        out += "null";
        add("missingValue");
        pendingComma = true;
      } else pendingComma = true;
      last = last === "open" || last === null ? last : "comma";
      i++;
      continue;
    }
    if (ch === ":") {
      out += ":";
      last = "colon";
      i++;
      continue;
    }
    const num = s.slice(i).match(/^[-+]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|Infinity)/);
    if (num && /[-+.\d]/.test(ch)) {
      const raw = num[0];
      let v = raw;
      if (/Infinity/.test(raw)) {
        v = "null";
        add("literals");
      } else if (/0x/i.test(raw)) {
        v = String((raw.startsWith("-") ? -1 : 1) * parseInt(raw.replace(/^[-+]/, ""), 16));
        add("numbers");
      } else {
        const sign = raw.startsWith("-") ? "-" : "";
        let body = raw.replace(/^[-+]/, "");
        if (body.startsWith(".")) body = "0" + body;
        body = body.replace(/\.(?=[eE]|$)/, "");
        body = body.replace(/^0+(?=\d)/, "");
        v = sign + body;
        if (v !== raw) add("numbers");
      }
      beforeValue();
      out += v;
      last = "value";
      i += raw.length;
      continue;
    }
    if (/[A-Za-z_$\u00C0-\uFFFF]/.test(ch)) {
      let j = i;
      while (j < n && /[\w$\-.\u00C0-\uFFFF]/.test(s[j])) j++;
      const word = s.slice(i, j);
      const isKey = stack[stack.length - 1] === "{" && last !== "colon" && s[nextNonWs(j)] === ":";
      if (isKey) {
        if (pendingComma) {
          out += ",";
          pendingComma = false;
        } else if (last === "value") {
          out += ",";
          add("missingComma");
        }
        out += JSON.stringify(word);
        add("unquotedKeys");
        last = "value";
      } else if (word in LITERALS) {
        beforeValue();
        out += LITERALS[word];
        if (LITERALS[word] !== word) add("literals");
        last = "value";
      } else {
        // A bare word value ({status: active}): read up to the next delimiter and quote it.
        let k = j;
        while (k < n && !/[,}\]\n:]/.test(s[k])) k++;
        const text = s.slice(i, k).trim();
        beforeValue();
        out += JSON.stringify(text);
        add("bareWords");
        last = "value";
        j = i + s.slice(i, k).trimEnd().length;
      }
      i = j;
      continue;
    }
    if (ch === ";" && !stack.length) {
      i++;
      continue;
    }
    add("stray");
    i++;
  }
  if (pendingComma) add("trailingComma");
  if (last === "colon") {
    out += "null";
    add("missingValue");
  }
  if (stack.length) {
    add("unclosed", stack.length);
    while (stack.length) out += stack.pop() === "{" ? "}" : "]";
  }
  if (topValues > 1) {
    out = "[" + out + "]";
    add("multipleValues");
  }
  try {
    return { ok: true, value: JSON.parse(out), fixes: list(), wasValid: false };
  } catch (e) {
    const fallback = repairJson(input);
    if (fallback != null) return { ok: true, value: JSON.parse(fallback), fixes: list(), wasValid: false };
    return { ok: false, error: e instanceof Error ? e.message : String(e), fixes: list() };
  }
}
