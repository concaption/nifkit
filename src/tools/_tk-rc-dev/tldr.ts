// tldr-pages: index search, page parsing and command rendering. Pure, unit-checked in node.

export type Entry = { name: string; plat: number; lang: number; desc: string };

export function parseIndex(src: string): Entry[] {
  return src.split("\n").map((l) => {
    const [name, p, g, desc = ""] = l.split("\t");
    return { name, plat: parseInt(p, 36) || 0, lang: parseInt(g, 36) || 0, desc };
  });
}

/** Everyday commands get a small boost so "extract archive" shows tar before rarely used tools. */
const POPULAR = new Set("tar zip unzip gzip git ssh scp rsync curl wget ffmpeg find grep sed awk docker kubectl npm pnpm yarn pip python node ls cp mv rm mkdir chmod chown ps kill top du df ln cat less head tail sort uniq wc xargs jq convert magick openssl ping dig nc lsof systemctl journalctl crontab tmux vim nano make cargo go brew apt dnf pacman winget".split(" "));

/** Rank: exact name, name prefix, name contains, then every word found in name + description. */
export function searchIndex(list: Entry[], q: string, platMask: number, limit = 60): Entry[] {
  const query = q.trim().toLowerCase();
  const pool = platMask ? list.filter((e) => e.plat & platMask) : list;
  if (!query) return [];
  const words = query.split(/\s+/);
  const dashed = words.join("-");
  const scored: [Entry, number][] = [];
  for (const e of pool) {
    const n = e.name.toLowerCase();
    let s = 0;
    if (n === query || n === dashed) s = 100;
    else if (n.startsWith(query) || n.startsWith(dashed)) s = 60 - Math.min(20, n.length - dashed.length);
    else if (n.includes(query)) s = 30;
    else {
      const hay = `${n} ${e.desc.toLowerCase()}`;
      let all = true;
      let w = 0;
      for (const x of words) {
        const i = hay.indexOf(x);
        if (i < 0) {
          all = false;
          break;
        }
        w += /\w/.test(hay[i - 1] ?? " ") ? 1 : 3;
      }
      if (!all) continue;
      s = 5 + w - (e.desc.startsWith("Alias of") ? 4 : 0);
    }
    if (POPULAR.has(n)) s += 4;
    scored.push([e, s]);
  }
  scored.sort((a, b) => b[1] - a[1] || a[0].name.length - b[0].name.length || a[0].name.localeCompare(b[0].name));
  return scored.slice(0, limit).map(([e]) => e);
}

export type Tok = { k: "text"; v: string } | { k: "ph"; v: string } | { k: "opt"; short: string; long: string };
export type Example = { desc: string; cmd: Tok[] };
export type Page = { name: string; desc: string[]; more?: string; seeAlso: string[]; examples: Example[] };

const OPT = /^\[(-[^|\]\s]+)\|(--?[^\]\s]+)\]$/;

/** Split one command line into text, placeholders ({{x}}) and short|long options ([-x|--long]). */
export function tokenize(cmd: string): Tok[] {
  const out: Tok[] = [];
  const push = (t: Tok) => {
    const last = out[out.length - 1];
    if (t.k === "text" && last?.k === "text") last.v += t.v;
    else if (t.k !== "text" || t.v) out.push(t);
  };
  const text = (s: string) => {
    // Options can also appear outside braces.
    const re = /\[(-[^|\]\s]+)\|(--?[^\]\s]+)\]/g;
    let i = 0;
    for (let m; (m = re.exec(s)); ) {
      push({ k: "text", v: s.slice(i, m.index) });
      push({ k: "opt", short: m[1], long: m[2] });
      i = m.index + m[0].length;
    }
    push({ k: "text", v: s.slice(i) });
  };
  const re = /\{\{(.*?)\}\}(?!\})/g;
  let i = 0;
  for (let m; (m = re.exec(cmd)); ) {
    text(cmd.slice(i, m.index));
    const inner = m[1];
    const o = inner.match(OPT);
    if (o) push({ k: "opt", short: o[1], long: o[2] });
    else push({ k: "ph", v: inner });
    i = m.index + m[0].length;
  }
  text(cmd.slice(i));
  return out;
}

export function parsePage(md: string): Page {
  const page: Page = { name: "", desc: [], seeAlso: [], examples: [] };
  let pending: string | null = null;
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("# ")) page.name = line.slice(2).trim();
    else if (line.startsWith("> ")) {
      const d = line.slice(2).trim();
      const more = d.match(/<(https?:\/\/[^>]+)>/);
      if (/^[^:]{0,40}:\s*<https?:/.test(d) && more) page.more = more[1];
      else if (/^(See also|Voir aussi|Véase también|Vea también|参见|参照|另请参阅)/i.test(d) || /^See also:/i.test(d)) page.seeAlso = [...d.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
      else page.desc.push(d);
    } else if (line.startsWith("- ")) pending = line.slice(2).replace(/:$/, "");
    else if (line.startsWith("`") && line.endsWith("`") && line.length > 1) {
      page.examples.push({ desc: pending ?? "", cmd: tokenize(line.slice(1, -1)) });
      pending = null;
    }
  }
  return page;
}

export type OptStyle = "short" | "long" | "both";

/** Render tokens as a runnable string. Unfilled placeholders keep their tldr text, without braces. */
export function renderCmd(toks: Tok[], fill: Record<string, string>, opt: OptStyle): string {
  return toks
    .map((t) => {
      if (t.k === "text") return t.v;
      if (t.k === "opt") return opt === "long" ? t.long : opt === "both" ? `${t.short}|${t.long}` : t.short;
      const v = fill[t.v];
      return v && v.trim() ? v : t.v;
    })
    .join("");
}

/** Distinct placeholders across all examples, in first-seen order. */
export function placeholders(p: Page): string[] {
  const seen = new Set<string>();
  for (const e of p.examples) for (const t of e.cmd) if (t.k === "ph") seen.add(t.v);
  return [...seen];
}

/** Split a description into text, inline code and mnemonic letters: "[c]reate" -> c underlined. */
export function descParts(s: string): { k: "t" | "code" | "mn"; v: string }[] {
  const out: { k: "t" | "code" | "mn"; v: string }[] = [];
  const re = /`([^`]+)`|\[([A-Za-z0-9]{1,3})\](?=\w)|(?<=\w)\[([A-Za-z0-9]{1,3})\]/g;
  let i = 0;
  for (let m; (m = re.exec(s)); ) {
    if (m.index > i) out.push({ k: "t", v: s.slice(i, m.index) });
    if (m[1] != null) out.push({ k: "code", v: m[1] });
    else out.push({ k: "mn", v: m[2] ?? m[3] });
    i = m.index + m[0].length;
  }
  if (i < s.length) out.push({ k: "t", v: s.slice(i) });
  return out;
}

/** jsDelivr first (immutable cache), GitHub raw as the fallback. */
export function pageUrls(tag: string, lang: string, platform: string, cmd: string): string[] {
  const dir = lang === "en" ? "pages" : `pages.${lang}`;
  const path = `${dir}/${platform}/${encodeURIComponent(cmd)}.md`;
  return [`https://cdn.jsdelivr.net/gh/tldr-pages/tldr@${tag}/${path}`, `https://raw.githubusercontent.com/tldr-pages/tldr/${tag}/${path}`];
}
