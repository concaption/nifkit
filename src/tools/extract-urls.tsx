"use client";
import { useCallback, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, Panel, type ToolProps } from "./kit";
import { ExtractTool } from "./_text/ExtractTool";

const URL_RE = /\b(?:(?:https?|ftp):\/\/|www\.)[^\s<>"'`{}|\\^\[\]]+/gi;
const BARE_RE = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|net|io|co|ai|dev|app|edu|gov|uk|de|fr|es|it|nl|ca|au|in|pk|jp|cn|ru|br|me|info|biz|xyz|tech|us|ly|gg|tv)\b(?:\/[^\s<>"'`]*)?/gi;

function tidy(u: string) {
  let x = u.replace(/[.,;:!?)\]}'"»”’]+$/, "");
  // keep a closing paren that belongs to the URL, e.g. wikipedia links
  const open = (x.match(/\(/g) ?? []).length;
  const close = (x.match(/\)/g) ?? []).length;
  if (open > close && u.slice(x.length).startsWith(")")) x += ")";
  return x;
}

function host(u: string) {
  try {
    return new URL(/^[a-z]+:\/\//i.test(u) ? u : "http://" + u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export default function ExtractUrls({ t, c }: ToolProps) {
  const [bare, setBare] = useState(false);
  const [https, setHttps] = useState(false);
  const [strip, setStrip] = useState(false);
  const [domain, setDomain] = useState("");
  const extract = useCallback(
    (s: string) => {
      const text = s.replace(/&amp;/g, "&");
      let found = [...text.matchAll(URL_RE)].map((m) => ({ i: m.index ?? 0, u: tidy(m[0]) }));
      if (bare) {
        const taken = found.map((f) => [f.i, f.i + f.u.length]);
        for (const m of text.matchAll(BARE_RE)) {
          const i = m.index ?? 0;
          if (taken.some(([a, b]) => i >= a && i < b)) continue;
          if (text[i - 1] === "@" || /[\w.-]@/.test(text.slice(Math.max(0, i - 2), i))) continue;
          found.push({ i, u: tidy(m[0]) });
        }
        found.sort((a, b) => a.i - b.i);
      }
      let out = found.map((f) => f.u);
      if (https) out = out.map((u) => (/^www\./i.test(u) || !/^[a-z]+:\/\//i.test(u) ? "https://" + u : u));
      if (strip)
        out = out.map((u) => {
          try {
            const x = new URL(/^[a-z]+:\/\//i.test(u) ? u : "https://" + u);
            [...x.searchParams.keys()].filter((k) => /^(utm_|fbclid|gclid|mc_|ref$|ref_src)/i.test(k)).forEach((k) => x.searchParams.delete(k));
            const r = x.toString();
            return /^[a-z]+:\/\//i.test(u) ? r : r.replace(/^https:\/\//, "");
          } catch {
            return u;
          }
        });
      const d = domain.trim().toLowerCase().replace(/^www\./, "");
      if (d) out = out.filter((u) => host(u) === d || host(u).endsWith("." + d));
      return out;
    },
    [bare, https, strip, domain],
  );
  return (
    <ExtractTool
      t={t}
      c={c}
      extract={extract}
      outName="urls.txt"
      initial={"Read https://example.com/docs?utm_source=news and www.example.org/about.\nAlso see (https://en.wikipedia.org/wiki/URL_(disambiguation)) or ftp://files.example.net/a.zip"}
      controls={
        <>
          <div className="w-48">
            <Input label={t.domain} value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" dir="ltr" />
          </div>
          <Check label={t.stripTracking} v={strip} set={setStrip} />
        </>
      }
      more={
        <>
          <Check label={t.bare} v={bare} set={setBare} />
          <Check label={t.https} v={https} set={setHttps} />
        </>
      }
      stats={(items) => [[t.domains, new Set(items.map(host).filter(Boolean)).size]]}
      after={(items) => {
        const counts = new Map<string, number>();
        items.forEach((u) => {
          const h = host(u);
          if (h) counts.set(h, (counts.get(h) ?? 0) + 1);
        });
        if (!counts.size) return null;
        return (
          <Panel>
            <h2 className="mb-2 text-sm font-medium text-text-primary">{t.byDomain}</h2>
            <ul className="divide-y divide-border text-sm">
              {[...counts.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([h, n]) => (
                  <li key={h} className="flex justify-between gap-4 py-1.5" dir="ltr">
                    <span className="truncate font-mono text-text-primary">{h}</span>
                    <span className="text-text-secondary tabular-nums">{n}</span>
                  </li>
                ))}
            </ul>
          </Panel>
        );
      }}
    />
  );
}
