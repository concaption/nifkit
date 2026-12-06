"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { DataTable, fmt, Output, Panel, Stat, Stats, type ToolProps } from "./kit";
import { TextFile } from "./_security-2/ui";

type Sev = "high" | "medium" | "low" | "info";
type Finding = { sev: Sev; directive: string; key: string; vars?: Record<string, string> };

const KNOWN = new Set([
  "default-src", "script-src", "script-src-elem", "script-src-attr", "style-src", "style-src-elem", "style-src-attr", "img-src", "font-src", "connect-src", "media-src", "object-src", "frame-src", "child-src", "worker-src", "manifest-src", "fenced-frame-src",
  "base-uri", "form-action", "frame-ancestors", "sandbox", "upgrade-insecure-requests", "report-uri", "report-to", "require-trusted-types-for", "trusted-types", "webrtc", "navigate-to",
]);
const DEPRECATED = new Set(["block-all-mixed-content", "plugin-types", "referrer", "reflected-xss", "prefetch-src", "disown-opener", "require-sri-for"]);
const FETCH = ["script-src", "style-src", "img-src", "font-src", "connect-src", "media-src", "object-src", "frame-src", "worker-src", "manifest-src"];
const KEYWORDS = ["self", "none", "unsafe-inline", "unsafe-eval", "strict-dynamic", "unsafe-hashes", "report-sample", "wasm-unsafe-eval", "unsafe-allow-redirects", "inline-speculation-rules"];
// Hosts that serve JSONP endpoints or old AngularJS / script gadgets, which let attackers run code despite an allowlist.
const BYPASS = ["*.googleapis.com", "ajax.googleapis.com", "www.googleapis.com", "*.google.com", "www.google.com", "accounts.google.com", "*.gstatic.com", "www.gstatic.com", "www.google-analytics.com", "*.google-analytics.com", "cdnjs.cloudflare.com", "cdn.jsdelivr.net", "unpkg.com", "*.cloudflare.com", "raw.githubusercontent.com", "*.githubusercontent.com", "*.cloudfront.net", "*.amazonaws.com", "*.s3.amazonaws.com", "*.azurewebsites.net", "*.herokuapp.com", "*.firebaseapp.com", "*.appspot.com", "*.blogspot.com", "www.youtube.com", "*.youtube.com", "*.facebook.com", "connect.facebook.net", "*.yandex.ru", "*.vk.com", "api.twitter.com", "*.doubleclick.net"];

const SAMPLE = `Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://ajax.googleapis.com https://www.google-analytics.com; style-src 'self' 'unsafe-inline'; img-src * data:; connect-src 'self' https://api.example.com; frame-ancestors 'self'; report-uri /csp-report`;

function clean(input: string): { policy: string; meta: boolean } {
  let s = input.trim();
  const meta = /<meta[^>]+http-equiv=["']?content-security-policy/i.exec(s);
  if (meta) {
    const m = /content=["']([^"']*)["']/i.exec(s.slice(meta.index));
    return { policy: (m?.[1] ?? "").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"'), meta: true };
  }
  s = s.replace(/^content-security-policy(-report-only)?\s*:\s*/i, "");
  return { policy: s, meta: false };
}

function hostMatchesBypass(src: string) {
  const host = src.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase();
  return BYPASS.find((b) => (b.startsWith("*.") ? host === b || host.endsWith(b.slice(1)) || host === b.slice(2) : host === b || host === `*.${b}`));
}

function evaluate(input: string) {
  const { policy, meta } = clean(input);
  const findings: Finding[] = [];
  const dirs = new Map<string, string[]>();
  const policies = policy.split(/,(?=\s*[a-z-]+\s)/i);
  if (policies.length > 1) findings.push({ sev: "info", directive: "", key: "multi", vars: { n: String(policies.length) } });
  for (const part of policies[0].split(";")) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const name = tokens[0].toLowerCase();
    if (dirs.has(name)) {
      findings.push({ sev: "medium", directive: name, key: "dup" });
      continue;
    }
    dirs.set(name, tokens.slice(1));
    if (DEPRECATED.has(name)) findings.push({ sev: "low", directive: name, key: "deprecated" });
    else if (!KNOWN.has(name)) findings.push({ sev: "medium", directive: name, key: "unknown" });
  }
  const has = (d: string) => dirs.has(d);
  const src = (d: string) => dirs.get(d) ?? [];
  // keywords written without quotes
  for (const [d, list] of dirs)
    for (const s of list) {
      if (KEYWORDS.includes(s.toLowerCase())) findings.push({ sev: "high", directive: d, key: "unquoted", vars: { s } });
      if (s.startsWith("'nonce-") && s.length - 8 < 22) findings.push({ sev: "medium", directive: d, key: "shortNonce" });
      if (/^http:/i.test(s)) findings.push({ sev: "medium", directive: d, key: "http", vars: { s } });
    }
  for (const [d, list] of dirs) if (list.includes("'none'") && list.length > 1) findings.push({ sev: "low", directive: d, key: "noneMixed" });

  const scriptDir = has("script-src") ? "script-src" : has("default-src") ? "default-src" : "";
  if (!scriptDir) findings.push({ sev: "high", directive: "script-src", key: "noScript" });
  else {
    const s = src(scriptDir);
    const nonceOrHash = s.some((x) => /^'(nonce|sha256|sha384|sha512)-/i.test(x));
    const strictDyn = s.includes("'strict-dynamic'");
    if (s.includes("'unsafe-inline'")) findings.push(nonceOrHash ? { sev: "info", directive: scriptDir, key: "inlineIgnored" } : { sev: "high", directive: scriptDir, key: "unsafeInline" });
    if (s.includes("'unsafe-eval'")) findings.push({ sev: "medium", directive: scriptDir, key: "unsafeEval" });
    if (s.includes("*")) findings.push({ sev: "high", directive: scriptDir, key: "wildcard" });
    for (const x of s) {
      if (/^(https?|data|blob|filesystem):$/i.test(x) && !strictDyn) findings.push({ sev: "high", directive: scriptDir, key: x.toLowerCase() === "data:" ? "dataScript" : "schemeOnly", vars: { s: x } });
      if (!x.startsWith("'") && !/:$/.test(x) && x !== "*") {
        const b = hostMatchesBypass(x);
        if (b && !strictDyn) findings.push({ sev: "high", directive: scriptDir, key: "bypass", vars: { s: x } });
        else if (/^(https?:\/\/)?\*\./.test(x) && !strictDyn) findings.push({ sev: "medium", directive: scriptDir, key: "wildHost", vars: { s: x } });
      }
    }
    if (strictDyn && !nonceOrHash) findings.push({ sev: "medium", directive: scriptDir, key: "strictNoNonce" });
    if (!nonceOrHash && s.some((x) => !x.startsWith("'") || x === "'self'")) findings.push({ sev: "info", directive: scriptDir, key: "allowlist" });
  }
  const objDir = has("object-src") ? "object-src" : has("default-src") ? "default-src" : "";
  const obj = src(objDir);
  if (!objDir) findings.push({ sev: "high", directive: "object-src", key: "noObject" });
  else if (!(obj.length === 1 && obj[0] === "'none'")) findings.push({ sev: "medium", directive: objDir, key: "objectNotNone" });
  if (!has("base-uri")) findings.push({ sev: "medium", directive: "base-uri", key: "noBase" });
  if (!has("frame-ancestors")) findings.push({ sev: meta ? "info" : "low", directive: "frame-ancestors", key: "noFrameAnc" });
  else if (src("frame-ancestors").includes("*")) findings.push({ sev: "medium", directive: "frame-ancestors", key: "frameAncStar" });
  if (!has("form-action")) findings.push({ sev: "low", directive: "form-action", key: "noForm" });
  if (has("default-src") && src("default-src").includes("*")) findings.push({ sev: "medium", directive: "default-src", key: "defaultStar" });
  for (const d of ["style-src", "img-src", "connect-src", "frame-src", "media-src", "font-src"]) if (src(d).includes("*")) findings.push({ sev: "low", directive: d, key: "starOther" });
  if (src("style-src").includes("'unsafe-inline'")) findings.push({ sev: "low", directive: "style-src", key: "styleInline" });
  if (!has("upgrade-insecure-requests")) findings.push({ sev: "info", directive: "upgrade-insecure-requests", key: "noUpgrade" });
  if (has("report-uri") && !has("report-to")) findings.push({ sev: "info", directive: "report-uri", key: "reportUri" });
  if (!has("report-uri") && !has("report-to")) findings.push({ sev: "info", directive: "report-to", key: "noReport" });
  if (!has("require-trusted-types-for")) findings.push({ sev: "info", directive: "require-trusted-types-for", key: "noTT" });
  if (meta) for (const d of ["frame-ancestors", "report-uri", "report-to", "sandbox"]) if (has(d)) findings.push({ sev: "medium", directive: d, key: "metaIgnored" });

  const order: Sev[] = ["high", "medium", "low", "info"];
  findings.sort((a, b) => order.indexOf(a.sev) - order.indexOf(b.sev));
  const effective = FETCH.map((d) => ({ d, from: has(d) ? d : has("default-src") ? "default-src" : "", list: has(d) ? src(d) : src("default-src") }));
  return { findings, dirs, effective, meta, empty: !dirs.size };
}

const SEV_VARIANT = { high: "error", medium: "warning", low: "info", info: "default" } as const;

export default function CspEvaluator({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const r = useMemo(() => (text.trim() ? evaluate(text) : null), [text]);
  const count = (s: Sev) => r?.findings.filter((f) => f.sev === s).length ?? 0;
  const strict = `script-src 'nonce-{RANDOM}' 'strict-dynamic' https: 'unsafe-inline';\nobject-src 'none';\nbase-uri 'none';\nframe-ancestors 'self';\nform-action 'self';\nrequire-trusted-types-for 'script';\nreport-to csp-endpoint;`;
  return (
    <div className="space-y-4">
      <TextFile id="csp-in" label={t.input} value={text} set={setText} c={c} accept=".txt,.conf,.html,.htm,text/plain" openLabel={t.open} placeholder={t.placeholder} sample={SAMPLE} sampleLabel={t.sample} rows={5} mono />
      {r && !r.empty && (
        <>
          <Stats>
            <Stat label={t.high} value={count("high")} />
            <Stat label={t.medium} value={count("medium")} />
            <Stat label={t.low} value={count("low")} />
            <Stat label={t.directives} value={r.dirs.size} />
          </Stats>
          <Panel>
            <h2 className="mb-3 text-base font-semibold text-text-primary">{t.findings}</h2>
            <ul className="space-y-2.5">
              {r.findings.map((f, i) => (
                <li key={i} className="flex flex-wrap items-start gap-2 text-sm">
                  <Badge variant={SEV_VARIANT[f.sev]}>{t[`sev_${f.sev}`]}</Badge>
                  {f.directive && (
                    <code dir="ltr" className="rounded-sm bg-surface-section px-1.5 py-0.5 text-[12px] text-text-primary">
                      {f.directive}
                    </code>
                  )}
                  <span className="min-w-0 flex-1 basis-64 text-text-secondary">{fmt(t[`f_${f.key}`], f.vars ?? {})}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel>
            <h2 className="mb-3 text-base font-semibold text-text-primary">{t.effective}</h2>
            <DataTable
              dense
              hideHeader
              framed={false}
              maxHeight={null}
              caption={t.effective}
              className="rounded-xl border border-border"
              rows={r.effective}
              rowKey={(e) => e.d}
              cellClassName={(e, col) => (col.key === "list" && !e.from ? "text-semantic-warning" : undefined)}
              columns={[
                { key: "d", header: "", mono: true, className: "text-xs", render: (e) => e.d },
                {
                  key: "list",
                  header: t.effective,
                  mono: true,
                  wrap: true,
                  className: "text-xs text-text-secondary",
                  render: (e) => (
                    <>
                      {e.from ? e.list.join(" ") || "''" : t.unrestricted}
                      {e.from && e.from !== e.d && <span className="ms-2 font-sans text-text-tertiary">({fmt(t.fallback, { d: e.from })})</span>}
                    </>
                  ),
                },
              ]}
            />
          </Panel>
        </>
      )}
      <Output value={strict} c={c} label={t.strict} rows={7} />
      <p className="text-xs text-text-tertiary">{t.strictNote}</p>
    </div>
  );
}
