"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/utils";
import { Check, Output, type ToolProps } from "./kit";
import { Area, Chip, GenLayout, Grid, Presets, Section, Txt } from "./_devops/ui";

const DIRECTIVES = ["default-src", "script-src", "style-src", "img-src", "connect-src", "font-src", "media-src", "object-src", "frame-src", "worker-src", "manifest-src", "base-uri", "form-action", "frame-ancestors"] as const;
type Dir = (typeof DIRECTIVES)[number];
const KEYWORDS = ["'self'", "'none'", "'unsafe-inline'", "'unsafe-eval'", "'strict-dynamic'", "'wasm-unsafe-eval'", "'unsafe-hashes'", "'report-sample'", "data:", "blob:", "https:"];
const KW_FOR: Partial<Record<Dir, string[]>> = {
  "frame-ancestors": ["'self'", "'none'", "https:"],
  "base-uri": ["'self'", "'none'"],
  "form-action": ["'self'", "'none'", "https:"],
  "img-src": ["'self'", "'none'", "data:", "blob:", "https:"],
  "font-src": ["'self'", "'none'", "data:", "https:"],
  "object-src": ["'none'", "'self'"],
};
type D = { on: boolean; kw: string[]; hosts: string };
type S = { dirs: Record<Dir, D>; upgrade: boolean; trusted: boolean; reportUri: string; reportTo: string; reportOnly: boolean; nonce: boolean };

const blank = (): Record<Dir, D> => Object.fromEntries(DIRECTIVES.map((d): [Dir, D] => [d, { on: false, kw: [], hosts: "" }])) as Record<Dir, D>;
const set = (m: Record<Dir, D>, d: Dir, kw: string[], hosts = "") => (m[d] = { on: true, kw, hosts });

function preset(id: string): S {
  const dirs = blank();
  const base: S = { dirs, upgrade: true, trusted: false, reportUri: "", reportTo: "", reportOnly: false, nonce: false };
  if (id === "strict") {
    set(dirs, "script-src", ["'strict-dynamic'", "https:", "'unsafe-inline'"]);
    set(dirs, "object-src", ["'none'"]);
    set(dirs, "base-uri", ["'none'"]);
    return { ...base, nonce: true, upgrade: false };
  }
  set(dirs, "default-src", ["'self'"]);
  set(dirs, "img-src", ["'self'", "data:"]);
  set(dirs, "object-src", ["'none'"]);
  set(dirs, "base-uri", ["'self'"]);
  set(dirs, "form-action", ["'self'"]);
  set(dirs, "frame-ancestors", ["'none'"]);
  if (id === "basic") return base;
  if (id === "spa") {
    set(dirs, "style-src", ["'self'", "'unsafe-inline'"]);
    set(dirs, "connect-src", ["'self'"], "https://api.example.com");
    set(dirs, "font-src", ["'self'", "data:"]);
    return base;
  }
  if (id === "google") {
    set(dirs, "script-src", ["'self'"], "https://www.googletagmanager.com");
    set(dirs, "style-src", ["'self'"], "https://fonts.googleapis.com");
    set(dirs, "font-src", ["'self'"], "https://fonts.gstatic.com");
    set(dirs, "img-src", ["'self'", "data:"], "https://*.google-analytics.com\nhttps://*.googletagmanager.com");
    set(dirs, "connect-src", ["'self'"], "https://*.google-analytics.com\nhttps://*.analytics.google.com\nhttps://*.googletagmanager.com");
    return base;
  }
  return base;
}

function parse(text: string): S {
  const s = preset("none");
  s.dirs = blank();
  s.upgrade = false;
  for (const part of text.replace(/^content-security-policy(-report-only)?:\s*/i, "").split(";")) {
    const [name, ...vals] = part.trim().split(/\s+/);
    const n = name?.toLowerCase();
    if (!n) continue;
    if (n === "upgrade-insecure-requests") s.upgrade = true;
    else if (n === "require-trusted-types-for") s.trusted = true;
    else if (n === "report-uri") s.reportUri = vals.join(" ");
    else if (n === "report-to") s.reportTo = vals.join(" ");
    else if ((DIRECTIVES as readonly string[]).includes(n)) {
      const kw = vals.filter((v) => KEYWORDS.includes(v.toLowerCase()) || /^'nonce-/.test(v));
      if (kw.some((v) => /^'nonce-/.test(v))) s.nonce = true;
      s.dirs[n as Dir] = { on: true, kw: kw.filter((v) => !/^'nonce-/.test(v)).map((v) => v.toLowerCase()), hosts: vals.filter((v) => !kw.includes(v)).join("\n") };
    }
  }
  return s;
}

function build(s: S) {
  const parts: string[] = [];
  const warn: string[] = [];
  for (const d of DIRECTIVES) {
    const x = s.dirs[d];
    if (!x.on) continue;
    let vals = [...x.kw, ...x.hosts.split(/[\s,]+/).filter(Boolean)];
    if (s.nonce && (d === "script-src" || d === "style-src")) vals.push("'nonce-{NONCE}'");
    if (vals.includes("'none'") && vals.length > 1) {
      warn.push("noneMix");
      vals = ["'none'"];
    }
    if (!vals.length) vals = ["'none'"];
    parts.push(`${d} ${vals.join(" ")}`);
    if (d === "script-src" && x.kw.includes("'unsafe-inline'") && !s.nonce && !x.kw.includes("'strict-dynamic'")) warn.push("inline");
    if (d === "script-src" && x.kw.includes("'unsafe-eval'")) warn.push("eval");
    for (const h of x.hosts.split(/[\s,]+/).filter(Boolean)) if (/^https?:\/\/[^/]+\/.+/.test(h) && !h.endsWith("/")) warn.push("path");
  }
  if (s.upgrade) parts.push("upgrade-insecure-requests");
  if (s.trusted) parts.push("require-trusted-types-for 'script'");
  if (s.reportUri.trim()) parts.push(`report-uri ${s.reportUri.trim()}`);
  if (s.reportTo.trim()) parts.push(`report-to ${s.reportTo.trim()}`);
  const scriptish = s.dirs["script-src"].on || s.dirs["default-src"].on;
  if (!scriptish) warn.push("noScript");
  if (!s.dirs["object-src"].on && !(s.dirs["default-src"].on && s.dirs["default-src"].kw.includes("'none'"))) warn.push("object");
  if (!s.dirs["base-uri"].on) warn.push("base");
  if (!s.dirs["frame-ancestors"].on) warn.push("frames");
  const value = parts.join("; ");
  const name = s.reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
  const metaValue = parts.filter((p) => !/^(frame-ancestors|report-uri|report-to|sandbox)\b/.test(p)).join("; ");
  return {
    value,
    warn: [...new Set(warn)],
    header: `${name}: ${value}`,
    meta: `<meta http-equiv="Content-Security-Policy" content="${metaValue.replace(/"/g, "&quot;")}">`,
    nginx: `add_header ${name} "${value.replace(/"/g, '\\"')}" always;`,
    apache: `<IfModule mod_headers.c>\n    Header always set ${name} "${value.replace(/"/g, '\\"')}"\n</IfModule>`,
    next: `// next.config.js\nmodule.exports = {\n  async headers() {\n    return [\n      {\n        source: "/(.*)",\n        headers: [{ key: "${name}", value: ${JSON.stringify(value)} }],\n      },\n    ];\n  },\n};`,
    metaLoss: metaValue !== value,
  };
}

export default function CspHeaderBuilder({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(() => preset("basic"));
  const [tab, setTab] = useState("value");
  const [importText, setImportText] = useState("");
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const upDir = (d: Dir, p: Partial<D>) => setS((x) => ({ ...x, dirs: { ...x.dirs, [d]: { ...x.dirs[d], ...p } } }));
  const out = useMemo(() => build(s), [s]);
  const views: Record<string, [string, string]> = { value: [out.value, "csp.txt"], header: [out.header, "csp-header.txt"], meta: [out.meta, "csp-meta.html"], nginx: [out.nginx, "csp.nginx.conf"], apache: [out.apache, ".htaccess"], next: [out.next, "next.config.js"] };

  return (
    <GenLayout
      form={
        <>
          <Presets label={t.presets} items={[{ id: "basic", label: t.p_basic }, { id: "spa", label: t.p_spa }, { id: "google", label: t.p_google }, { id: "strict", label: t.p_strict }]} onPick={(id) => setS(preset(id))} />
          <Section title={t.directives}>
            <div className="space-y-2">
              {DIRECTIVES.map((d) => {
                const x = s.dirs[d];
                return (
                  <div key={d} className={cn("rounded-xl border p-3", x.on ? "border-border-hover bg-surface-card" : "border-border bg-surface-section")}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Check label={<span className="font-mono text-[13px]">{d}</span>} v={x.on} set={(on) => upDir(d, { on })} />
                      <span className="text-xs text-text-tertiary">{t[`d_${d}`]}</span>
                    </div>
                    {x.on && (
                      <div className="mt-2 space-y-2">
                        <div className="flex flex-wrap gap-1.5 font-mono" dir="ltr">
                          {(KW_FOR[d] ?? KEYWORDS).map((k) => (
                            <Chip key={k} on={x.kw.includes(k)} onClick={() => upDir(d, { kw: x.kw.includes(k) ? x.kw.filter((y) => y !== k) : [...x.kw, k] })}>
                              {k}
                            </Chip>
                          ))}
                        </div>
                        <textarea aria-label={`${d} ${t.hosts}`} className="code-field min-h-10" rows={1} dir="ltr" value={x.hosts} placeholder={t.hostsPh} onChange={(e) => upDir(d, { hosts: e.target.value })} spellCheck={false} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Section>
          <Section title={t.other}>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.nonce} v={s.nonce} set={(nonce) => up({ nonce })} />
              <Check label="upgrade-insecure-requests" v={s.upgrade} set={(upgrade) => up({ upgrade })} />
              <Check label={t.trusted} v={s.trusted} set={(trusted) => up({ trusted })} />
              <Check label={t.reportOnly} v={s.reportOnly} set={(reportOnly) => up({ reportOnly })} />
            </div>
            <Grid>
              <Txt label="report-uri" value={s.reportUri} set={(reportUri) => up({ reportUri })} placeholder="https://example.com/csp-report" />
              <Txt label="report-to" value={s.reportTo} set={(reportTo) => up({ reportTo })} placeholder="csp-endpoint" hint={t.reportToHint} />
            </Grid>
          </Section>
          <Section title={t.import}>
            <Area label={t.importLabel} value={importText} set={setImportText} rows={3} placeholder="default-src 'self'; img-src 'self' data:" />
            <Button type="button" size="sm" variant="secondary" disabled={!importText.trim()} onClick={() => setS(parse(importText))}>
              {t.load}
            </Button>
          </Section>
        </>
      }
      code={
        <>
          <Tabs tabs={[{ id: "value", label: t.v_value }, { id: "header", label: t.v_header }, { id: "meta", label: "<meta>" }, { id: "nginx", label: "nginx" }, { id: "apache", label: "Apache" }, { id: "next", label: "Next.js" }]} activeTab={tab} onChange={setTab} />
          <Output value={views[tab][0]} c={c} label={views[tab][1]} filename={views[tab][1]} rows={10} />
          {tab === "meta" && out.metaLoss && <p className="text-xs text-semantic-warning">{t.metaLoss}</p>}
          {s.nonce && <p className="text-xs text-text-tertiary">{t.nonceNote}</p>}
          {out.warn.length > 0 && (
            <ul className="space-y-1 rounded-xl border border-semantic-warning/30 bg-semantic-warning-muted p-3 text-xs text-semantic-warning-muted-foreground">
              {out.warn.map((w) => (
                <li key={w}>{t[`w_${w}`]}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      }
    />
  );
}
