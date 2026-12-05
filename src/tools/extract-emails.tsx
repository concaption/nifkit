"use client";
import { useCallback, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, Panel, type ToolProps } from "./kit";
import { ExtractTool } from "./_text/ExtractTool";

const EMAIL_RE = /[\p{L}\p{N}._%+'-]+@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+\p{L}{2,24}/gu;

export default function ExtractEmails({ t, c }: ToolProps) {
  const [lower, setLower] = useState(true);
  const [obfuscated, setObfuscated] = useState(true);
  const [mailto, setMailto] = useState(false);
  const [domain, setDomain] = useState("");
  const extract = useCallback(
    (s: string) => {
      let text = s;
      if (obfuscated)
        text = text
          .replace(/\s*[[({]\s*(?:at|@)\s*[\])}]\s*/gi, "@")
          .replace(/\s*[[({]\s*(?:dot|\.)\s*[\])}]\s*/gi, ".")
          .replace(/(\S)\s+at\s+(\S+)\s+dot\s+(\w)/gi, "$1@$2.$3");
      let out = (text.match(EMAIL_RE) ?? []).map((e) => e.replace(/^[.'-]+|[.'-]+$/g, ""));
      out = out.filter((e) => !/\.(png|jpe?g|gif|webp|svg)$/i.test(e));
      if (lower) out = out.map((e) => e.toLowerCase());
      const d = domain.trim().toLowerCase().replace(/^@/, "");
      if (d) out = out.filter((e) => e.toLowerCase().endsWith("@" + d) || e.toLowerCase().endsWith("." + d));
      if (mailto) out = out.map((e) => "mailto:" + e);
      return out;
    },
    [lower, obfuscated, mailto, domain],
  );
  return (
    <ExtractTool
      t={t}
      c={c}
      extract={extract}
      outName="emails.txt"
      uniqueKey={(e) => e.toLowerCase()}
      initial={"Contact sales@example.com or Support@Example.com.\nPress: jane.doe+press@news.example.co.uk, john [at] example [dot] org"}
      controls={
        <>
          <div className="w-48">
            <Input label={t.domain} value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" dir="ltr" />
          </div>
        </>
      }
      more={
        <>
          <Check label={t.lowercase} v={lower} set={setLower} />
          <Check label={t.obfuscated} v={obfuscated} set={setObfuscated} />
          <Check label={t.mailto} v={mailto} set={setMailto} />
        </>
      }
      stats={(items) => [[t.domains, new Set(items.map((e) => e.split("@")[1]?.toLowerCase())).size]]}
      after={(items) => {
        const counts = new Map<string, number>();
        items.forEach((e) => {
          const d = e.split("@")[1]?.toLowerCase();
          if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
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
