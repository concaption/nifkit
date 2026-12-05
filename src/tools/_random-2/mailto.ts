// mailto: URLs per RFC 6068. Addresses keep "@" readable; everything else is percent-encoded, and line
// breaks in the body become CRLF (%0D%0A) as the RFC asks.

export const splitAddrs = (s: string) =>
  s
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);

export const isEmail = (s: string) => /^[^\s@<>(),;:"[\]]+@[^\s@<>(),;:"[\]]+\.[^\s@<>(),;:"[\]]+$/.test(s);

const encAddr = (a: string) => encodeURIComponent(a).replace(/%40/g, "@");
const encText = (s: string) => encodeURIComponent(s.replace(/\r\n|\r|\n/g, "\r\n"));

export function buildMailto(o: { to: string; cc: string; bcc: string; subject: string; body: string }) {
  const to = splitAddrs(o.to).map(encAddr).join(",");
  const q: string[] = [];
  const cc = splitAddrs(o.cc);
  const bcc = splitAddrs(o.bcc);
  if (cc.length) q.push("cc=" + cc.map(encAddr).join(","));
  if (bcc.length) q.push("bcc=" + bcc.map(encAddr).join(","));
  if (o.subject) q.push("subject=" + encText(o.subject));
  if (o.body) q.push("body=" + encText(o.body));
  return `mailto:${to}${q.length ? "?" + q.join("&") : ""}`;
}

/** Read a mailto: URL back into its fields (for pasting an existing link). */
export function parseMailto(url: string) {
  const m = /^mailto:([^?]*)(?:\?(.*))?$/i.exec(url.trim());
  if (!m) return null;
  const dec = (s: string) => {
    try {
      return decodeURIComponent(s.replace(/\+/g, "%2B"));
    } catch {
      return s;
    }
  };
  const out = { to: dec(m[1]).split(",").join(", "), cc: "", bcc: "", subject: "", body: "" };
  for (const part of (m[2] ?? "").split("&")) {
    const [k, v = ""] = part.split("=");
    const key = k.toLowerCase();
    if (key === "cc" || key === "bcc") out[key] = dec(v).split(",").join(", ");
    else if (key === "subject") out.subject = dec(v);
    else if (key === "body") out.body = dec(v).replace(/\r\n/g, "\n");
    else if (key === "to") out.to = [out.to, dec(v)].filter(Boolean).join(", ");
  }
  return out;
}
