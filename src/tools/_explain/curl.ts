// Build a cURL command from request parts (used by the HAR and Postman viewers).
export function shQuote(s: string) {
  return /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}
export function toCurl(r: { method: string; url: string; headers: [string, string][]; body?: string | null; form?: [string, string, "text" | "file"][] }) {
  const parts = ["curl"];
  if (r.method && r.method !== "GET" && !(r.method === "POST" && (r.body || r.form?.length))) parts.push("-X " + r.method);
  parts.push(shQuote(r.url));
  for (const [k, v] of r.headers) {
    if (/^(content-length|host|connection|:.*)$/i.test(k)) continue;
    parts.push("-H " + shQuote(`${k}: ${v}`));
  }
  if (r.form?.length) for (const [k, v, type] of r.form) parts.push("-F " + shQuote(`${k}=${type === "file" ? "@" + v : v}`));
  else if (r.body) parts.push("--data-raw " + shQuote(r.body));
  const urlAt = parts.findIndex((x, i) => i > 0 && !x.startsWith("-"));
  return [parts.slice(0, urlAt + 1).join(" "), ...parts.slice(urlAt + 1)].join(" \\\n  ");
}
