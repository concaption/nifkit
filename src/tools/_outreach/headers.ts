// Email header parsing (RFC 5322 unfolding, RFC 2047 decoding, Received chain, auth results).
import { orgDomain } from "./doh";

export type Header = { name: string; value: string; index: number };

export function parseHeaders(raw: string): Header[] {
  const text = raw.replace(/\r\n/g, "\n");
  // Headers end at the first blank line (when a whole .eml is pasted).
  const lines = text.replace(/^\s*\n/, "").split("\n");
  const out: Header[] = [];
  for (const line of lines) {
    if (line.trim() === "") {
      if (out.length) break;
      continue;
    }
    if (/^[ \t]/.test(line) && out.length) out[out.length - 1].value += " " + line.trim();
    else {
      const m = /^([!-9;-~]+):\s?(.*)$/.exec(line);
      if (m) out.push({ name: m[1], value: m[2].trim(), index: out.length });
      else if (out.length) out[out.length - 1].value += " " + line.trim();
    }
  }
  return out;
}

/** Decodes =?utf-8?B?...?= and =?utf-8?Q?...?= words. */
export function decodeWords(s: string): string {
  return s.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=(\s+(?==\?))?/g, (_, cs: string, enc: string, data: string) => {
    try {
      let bytes: Uint8Array;
      if (enc.toUpperCase() === "B") {
        const bin = atob(data);
        bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      } else {
        const q = data.replace(/_/g, " ");
        const arr: number[] = [];
        for (let i = 0; i < q.length; i++) {
          if (q[i] === "=" && /^[0-9a-f]{2}$/i.test(q.slice(i + 1, i + 3))) {
            arr.push(parseInt(q.slice(i + 1, i + 3), 16));
            i += 2;
          } else arr.push(q.charCodeAt(i));
        }
        bytes = Uint8Array.from(arr);
      }
      return new TextDecoder(cs.split("*")[0].toLowerCase()).decode(bytes);
    } catch {
      return data;
    }
  });
}

export const get = (hs: Header[], name: string) => hs.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? null;
export const getAll = (hs: Header[], name: string) => hs.filter((h) => h.name.toLowerCase() === name.toLowerCase()).map((h) => h.value);

export type Hop = { from: string | null; fromIp: string | null; by: string | null; with: string | null; date: Date | null; raw: string; delay: number | null; tls: boolean };

const IP_RE = /\[?((?:\d{1,3}\.){3}\d{1,3}|(?:IPv6:)?[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7})\]?/i;

function parseDate(s: string): Date | null {
  const cleaned = s.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  const ms = Date.parse(cleaned);
  return Number.isNaN(ms) ? null : new Date(ms);
}

/** Received headers, oldest (first server) first, with the delay since the previous hop in seconds. */
export function parseReceived(hs: Header[]): Hop[] {
  const hops = getAll(hs, "Received")
    .map((raw): Hop => {
      const semi = raw.lastIndexOf(";");
      const body = semi >= 0 ? raw.slice(0, semi) : raw;
      const date = semi >= 0 ? parseDate(raw.slice(semi + 1)) : null;
      const from = /\bfrom\s+([^\s(;]+)/i.exec(body)?.[1] ?? null;
      const fromPart = /\bfrom\s+(.*?)(?=\s+by\s|$)/i.exec(body)?.[1] ?? "";
      const ipM = IP_RE.exec(fromPart.replace(/^[^\s(]+/, "")) ?? IP_RE.exec(fromPart);
      const by = /\bby\s+([^\s(;]+)/i.exec(body)?.[1] ?? null;
      const w = /\bwith\s+([^\s(;]+)/i.exec(body)?.[1] ?? null;
      return { from, fromIp: ipM ? ipM[1].replace(/^IPv6:/i, "") : null, by, with: w, date, raw, delay: null, tls: /ESMTPS|ESMTPSA|TLS|LMTPS/i.test(raw) };
    })
    .reverse();
  for (let i = 1; i < hops.length; i++) {
    const a = hops[i - 1].date;
    const b = hops[i].date;
    hops[i].delay = a && b ? Math.round((b.getTime() - a.getTime()) / 1000) : null;
  }
  return hops;
}

export function isPrivateIp(ip: string) {
  return /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip);
}

export type AuthResult = { method: string; result: string; props: Record<string, string>; text: string };

/** "mx.google.com; dkim=pass header.i=@x.com header.s=s1; spf=pass ..." */
export function parseAuthResults(v: string): { authserv: string; results: AuthResult[] } {
  const parts = v.split(";").map((x) => x.trim()).filter(Boolean);
  const authserv = parts[0] && !/=/.test(parts[0].split(/\s/)[0]) ? parts.shift()! : "";
  const results: AuthResult[] = [];
  for (const p of parts) {
    const m = /^([a-z0-9-]+)\s*=\s*([a-z]+)/i.exec(p);
    if (!m) continue;
    const props: Record<string, string> = {};
    for (const pm of p.matchAll(/\b([a-z]+\.[a-z0-9-]+)=("[^"]*"|[^\s;]+)/gi)) props[pm[1].toLowerCase()] = pm[2].replace(/^"|"$/g, "");
    results.push({ method: m[1].toLowerCase(), result: m[2].toLowerCase(), props, text: p });
  }
  return { authserv, results };
}

export function tagList(v: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of v.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).replace(/\s+/g, "").trim();
  }
  return out;
}

export const emailDomain = (s: string | null) => (s ? (/@([a-z0-9.-]+\.[a-z]{2,})/i.exec(s)?.[1].toLowerCase() ?? null) : null);

/** Relaxed alignment: same organizational domain. */
export const aligned = (a: string | null, b: string | null) => !!a && !!b && orgDomain(a.toLowerCase()) === orgDomain(b.toLowerCase());

/** "SCL:1;SFV:NSPM;CIP:1.2.3.4" -> map */
export function semicolonPairs(v: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of v.split(";")) {
    const i = part.indexOf(":");
    if (i > 0) out[part.slice(0, i).trim().toUpperCase()] = part.slice(i + 1).trim();
  }
  return out;
}
