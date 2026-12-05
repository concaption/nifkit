// RFC 3492 Punycode, plus IDNA helpers for whole domains, e-mail addresses and URLs.

const BASE = 36, TMIN = 1, TMAX = 26, SKEW = 38, DAMP = 700, INITIAL_BIAS = 72, INITIAL_N = 128;

function adapt(delta: number, numPoints: number, first: boolean) {
  delta = first ? Math.floor(delta / DAMP) : delta >> 1;
  delta += Math.floor(delta / numPoints);
  let k = 0;
  while (delta > ((BASE - TMIN) * TMAX) >> 1) {
    delta = Math.floor(delta / (BASE - TMIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - TMIN + 1) * delta) / (delta + SKEW));
}
const digit = (d: number) => String.fromCharCode(d + 22 + 75 * (d < 26 ? 1 : 0));
function basic(cp: number) {
  if (cp - 48 < 10) return cp - 22;
  if (cp - 65 < 26) return cp - 65;
  if (cp - 97 < 26) return cp - 97;
  return BASE;
}

export function encodeLabel(input: string): string {
  const cps = Array.from(input, (ch) => ch.codePointAt(0)!);
  let out = cps.filter((c) => c < 0x80).map((c) => String.fromCharCode(c)).join("");
  const b = out.length;
  let h = b;
  if (b) out += "-";
  let n = INITIAL_N, delta = 0, bias = INITIAL_BIAS;
  while (h < cps.length) {
    let m = Infinity;
    for (const c of cps) if (c >= n && c < m) m = c;
    if ((m - n) * (h + 1) > 0x7fffffff - delta) throw new Error("overflow");
    delta += (m - n) * (h + 1);
    n = m;
    for (const c of cps) {
      if (c < n) delta++;
      if (c === n) {
        let q = delta;
        for (let k = BASE; ; k += BASE) {
          const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
          if (q < t) break;
          out += digit(t + ((q - t) % (BASE - t)));
          q = Math.floor((q - t) / (BASE - t));
        }
        out += digit(q);
        bias = adapt(delta, h + 1, h === b);
        delta = 0;
        h++;
      }
    }
    delta++;
    n++;
  }
  return out;
}

export function decodeLabel(input: string): string {
  const out: number[] = [];
  let basicEnd = input.lastIndexOf("-");
  if (basicEnd < 0) basicEnd = 0;
  for (let j = 0; j < basicEnd; j++) {
    if (input.charCodeAt(j) >= 0x80) throw new Error("bad-puny");
    out.push(input.charCodeAt(j));
  }
  let n = INITIAL_N, bias = INITIAL_BIAS, i = 0;
  for (let idx = basicEnd > 0 ? basicEnd + 1 : 0; idx < input.length; ) {
    const oldi = i;
    for (let w = 1, k = BASE; ; k += BASE) {
      if (idx >= input.length) throw new Error("bad-puny");
      const d = basic(input.charCodeAt(idx++));
      if (d >= BASE) throw new Error("bad-puny");
      i += d * w;
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
      if (d < t) break;
      w *= BASE - t;
      if (w > 0x7fffffff) throw new Error("overflow");
    }
    const len = out.length + 1;
    bias = adapt(i - oldi, len, oldi === 0);
    n += Math.floor(i / len);
    i %= len;
    if (n > 0x10ffff) throw new Error("bad-puny");
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

const DOTS = /[.。．｡]/;

export type LabelInfo = { unicode: string; ascii: string; changed: boolean };

/** Domain to ASCII: NFC + lowercase each label, Punycode the non-ASCII ones. */
export function domainToAscii(domain: string): { ascii: string; labels: LabelInfo[] } {
  const labels = domain.split(DOTS).map((l) => {
    const norm = l.normalize("NFC").toLowerCase();
    const ascii = /[^\x00-\x7f]/.test(norm) ? "xn--" + encodeLabel(norm) : norm;
    if (ascii.length > 63) throw new Error("label-too-long");
    return { unicode: norm, ascii, changed: ascii !== norm };
  });
  return { ascii: labels.map((l) => l.ascii).join("."), labels };
}

/** Domain to Unicode: decode every xn-- label. */
export function domainToUnicode(domain: string): { unicode: string; labels: LabelInfo[] } {
  const labels = domain.split(DOTS).map((l) => {
    const lower = l.toLowerCase();
    const unicode = lower.startsWith("xn--") ? decodeLabel(lower.slice(4)) : l;
    return { unicode, ascii: lower, changed: unicode !== l };
  });
  return { unicode: labels.map((l) => l.unicode).join("."), labels };
}

/** Apply a domain conversion to the host part of a URL, e-mail address or bare domain on one line. */
export function convertLine(line: string, conv: (d: string) => string): string {
  const s = line.trim();
  if (!s) return "";
  const url = /^([a-z][\w+.-]*:\/\/)([^/?#@]*@)?([^/?#:]+)(.*)$/i.exec(s);
  if (url) return url[1] + (url[2] ?? "") + conv(url[3]) + url[4];
  const mail = /^([^@\s]+)@([^@\s]+)$/.exec(s);
  if (mail) return `${mail[1]}@${conv(mail[2])}`;
  const host = /^([^/?#:\s]+)(.*)$/.exec(s);
  return host ? conv(host[1]) + host[2] : s;
}
