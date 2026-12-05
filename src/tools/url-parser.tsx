"use client";
import { useMemo, useState } from "react";
import { CopyButton, ErrorText, Field, type ToolProps } from "./kit";
import { Table } from "./_developer-2/ui";

const DEFAULT_PORT: Record<string, string> = { "http:": "80", "https:": "443", "ws:": "80", "wss:": "443", "ftp:": "21" };

function dec(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export default function UrlParser({ t, c }: ToolProps) {
  const [input, setInput] = useState("https://user:secret@shop.example.co.uk:8443/products/shoes/running%20shoes?color=blue&size=42&tag=new&tag=sale#reviews");
  const u = useMemo(() => {
    const s = input.trim();
    if (!s) return null;
    try {
      return new URL(s);
    } catch {
      try {
        return /^[\w-]+(\.[\w-]+)+/.test(s) ? new URL("https://" + s) : "bad";
      } catch {
        return "bad";
      }
    }
  }, [input]);

  const url = u && u !== "bad" ? u : null;
  const parts: [string, string][] = url
    ? [
        [t.protocol, url.protocol],
        [t.username, dec(url.username)],
        [t.password, dec(url.password)],
        [t.hostname, url.hostname],
        [t.port, url.port || (DEFAULT_PORT[url.protocol] ? `${DEFAULT_PORT[url.protocol]} (${t.default})` : "")],
        [t.host, url.host],
        [t.origin, url.origin === "null" ? "" : url.origin],
        [t.path, url.pathname],
        [t.pathDecoded, dec(url.pathname)],
        [t.search, url.search],
        [t.hash, url.hash],
        [t.hashDecoded, dec(url.hash.slice(1))],
      ]
    : [];
  const labels = url?.hostname && !/^[\d.]+$|:/.test(url.hostname) ? url.hostname.split(".") : [];
  const segments = url ? url.pathname.split("/").filter(Boolean).map(dec) : [];
  const params = url ? [...url.searchParams.entries()] : [];
  const json = url
    ? JSON.stringify(
        {
          href: url.href,
          protocol: url.protocol,
          username: url.username,
          password: url.password,
          hostname: url.hostname,
          port: url.port,
          pathname: url.pathname,
          segments,
          search: url.search,
          query: params.reduce<Record<string, string | string[]>>((o, [k, v]) => {
            const cur = o[k];
            o[k] = cur === undefined ? v : Array.isArray(cur) ? [...cur, v] : [cur, v];
            return o;
          }, {}),
          hash: url.hash,
        },
        null,
        2,
      )
    : "";

  return (
    <div className="space-y-4">
      <div className="panel">
        <Field label={t.url} htmlFor="up-url">
          <textarea id="up-url" className="field min-h-20 resize-y break-all font-mono text-[13px]" dir="ltr" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} placeholder="https://example.com/path?x=1#top" />
        </Field>
        {u === "bad" && <ErrorText msg={t.invalid} />}
        {url && url.href !== input.trim() && (
          <p className="mt-2 break-all font-mono text-xs text-text-tertiary" dir="ltr">
            {t.normalized}: {url.href}
          </p>
        )}
      </div>
      {url && (
        <>
          <Table
            head={[t.part, t.value, ""]}
            rows={parts.map(([k, v]) => [
              <span key="k" className="whitespace-nowrap text-text-secondary">{k}</span>,
              <span key="v" dir="ltr" className="break-all font-mono">{v || <span className="text-text-muted">-</span>}</span>,
              v ? <CopyButton key="c" text={v} c={c} variant="ghost" /> : null,
            ])}
          />
          {labels.length > 1 && (
            <div className="panel">
              <span className="label">{t.domainLabels}</span>
              <div className="flex flex-wrap items-center gap-1 font-mono text-[13px]" dir="ltr">
                {labels.map((l, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {i > 0 && <span className="text-text-muted">.</span>}
                    <span className="rounded-md border border-border bg-surface-section px-2 py-0.5">{l}</span>
                  </span>
                ))}
              </div>
              <p className="mt-2 text-xs text-text-tertiary">{t.tldNote}</p>
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0">
              <span className="label">{t.segments}</span>
              {segments.length ? <Table mono head={["#", t.segment]} rows={segments.map((s, i) => [i + 1, s])} /> : <p className="text-sm text-text-tertiary">{t.none}</p>}
            </div>
            <div className="min-w-0">
              <span className="label">{t.query}</span>
              {params.length ? <Table mono head={[t.key, t.value]} rows={params.map(([k, v]) => [k, v])} /> : <p className="text-sm text-text-tertiary">{t.none}</p>}
            </div>
          </div>
          <div className="panel">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium text-text-primary">JSON</span>
              <CopyButton text={json} c={c} />
            </div>
            <pre dir="ltr" className="max-h-80 overflow-auto rounded-xl bg-surface-section p-3 font-mono text-[13px] text-text-primary">{json}</pre>
          </div>
        </>
      )}
    </div>
  );
}
