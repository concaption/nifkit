// Server-Sent Events stream parser (WHATWG HTML spec, "event stream interpretation").

export type SseEvent = { type: string; data: string; id: string; retry?: number };
export type SseItem = { kind: "event"; ev: SseEvent } | { kind: "comment"; text: string } | { kind: "retry"; ms: number };

export class SseParser {
  private buf = "";
  private data: string[] = [];
  private type = "";
  private lastId = "";
  private sawCR = false;

  get id() {
    return this.lastId;
  }

  /** Feed decoded text; returns everything completed by this chunk. */
  push(chunk: string): SseItem[] {
    const out: SseItem[] = [];
    let s = this.buf + chunk;
    if (this.sawCR && s.startsWith("\n")) s = s.slice(1);
    this.sawCR = false;
    let start = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch !== "\n" && ch !== "\r") continue;
      this.line(s.slice(start, i), out);
      if (ch === "\r") {
        if (i + 1 < s.length) {
          if (s[i + 1] === "\n") i++;
        } else this.sawCR = true;
      }
      start = i + 1;
    }
    this.buf = s.slice(start);
    return out;
  }

  private line(l: string, out: SseItem[]) {
    if (l === "") {
      if (this.data.length) out.push({ kind: "event", ev: { type: this.type || "message", data: this.data.join("\n"), id: this.lastId } });
      this.data = [];
      this.type = "";
      return;
    }
    if (l[0] === ":") {
      out.push({ kind: "comment", text: l.slice(1).replace(/^ /, "") });
      return;
    }
    const ci = l.indexOf(":");
    const field = ci < 0 ? l : l.slice(0, ci);
    const value = ci < 0 ? "" : l.slice(ci + 1).replace(/^ /, "");
    if (field === "data") this.data.push(value);
    else if (field === "event") this.type = value;
    else if (field === "id") {
      if (!value.includes("\0")) this.lastId = value;
    } else if (field === "retry") {
      if (/^\d+$/.test(value)) out.push({ kind: "retry", ms: Number(value) });
    }
  }
}

/** Parse "Name: value" lines into a header record; returns null and the bad line on error. */
export function parseHeaderLines(s: string): { headers: Record<string, string>; bad?: string } {
  const headers: Record<string, string> = {};
  for (const raw of s.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || l.startsWith("#")) continue;
    const i = l.indexOf(":");
    if (i <= 0 || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(l.slice(0, i).trim())) return { headers, bad: l };
    headers[l.slice(0, i).trim()] = l.slice(i + 1).trim();
  }
  return { headers };
}
