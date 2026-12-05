// Shell-style word splitting (quotes, backslash escapes, line continuations) for the command explainers.
export function shellSplit(s: string): string[] {
  const src = s.replace(/\\\r?\n/g, " ");
  const out: string[] = [];
  let cur = "";
  let has = false;
  let q: '"' | "'" | null = null;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === q) q = null;
      else if (c === "\\" && q === '"' && /["\\$`]/.test(src[i + 1] ?? "")) cur += src[++i];
      else cur += c;
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      has = true;
    } else if (c === "\\") {
      cur += src[++i] ?? "";
      has = true;
    } else if (/\s/.test(c)) {
      if (has || cur) out.push(cur);
      cur = "";
      has = false;
    } else {
      cur += c;
      has = true;
    }
  }
  if (has || cur) out.push(cur);
  return out;
}

/** Parse "4g", "512m", "1024k", "1048576" into bytes. */
export function parseSize(s: string): number | null {
  const m = /^(\d+(?:\.\d+)?)([kmgt]?)b?$/i.exec(s.trim());
  if (!m) return null;
  const mult = { "": 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 }[m[2].toLowerCase() as "" | "k" | "m" | "g" | "t"];
  return Number(m[1]) * mult;
}
export function human(n: number) {
  const u = ["bytes", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${Number.isInteger(n) ? n : n.toFixed(2)} ${u[i]}`;
}
