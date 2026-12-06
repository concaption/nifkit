"use client";
import { useMemo, useState } from "react";
import { Tabs } from "@/components/ui/Tabs";
import { Check, Output, Segmented, type ToolProps } from "./kit";
import { Area, ChipSet, GenLayout, Grid, Section, Txt, lines, list } from "./_devops/ui";

const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
type S = { any: boolean; origins: string; methods: string[]; headers: string; expose: string; creds: boolean; maxAge: string; pna: boolean };
const START: S = { any: false, origins: "https://app.example.com\nhttps://admin.example.com", methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"], headers: "Content-Type, Authorization", expose: "", creds: true, maxAge: "86400", pna: false };

const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function build(s: S) {
  const warn: string[] = [];
  const origins = s.any ? [] : lines(s.origins).map((o) => o.replace(/\/+$/, ""));
  for (const o of origins) if (!/^https?:\/\/[^/\s]+$/.test(o)) warn.push("badOrigin");
  if (!s.any && !origins.length) warn.push("noOrigin");
  if (s.any && s.creds) warn.push("anyCreds");
  const methods = s.methods.length ? s.methods : ["GET"];
  const headers = list(s.headers);
  const expose = list(s.expose);
  const max = s.maxAge.trim();
  if (Number(max) > 7200) warn.push("maxAge");
  const single = s.any ? "*" : origins.length === 1 ? origins[0] : null;
  const originVal = single ?? "<matching request Origin>";

  const pre: string[] = [`Access-Control-Allow-Origin: ${originVal}`, `Access-Control-Allow-Methods: ${methods.join(", ")}`];
  if (headers.length) pre.push(`Access-Control-Allow-Headers: ${headers.join(", ")}`);
  if (s.creds && !s.any) pre.push("Access-Control-Allow-Credentials: true");
  if (max) pre.push(`Access-Control-Max-Age: ${max}`);
  if (s.pna) pre.push("Access-Control-Allow-Private-Network: true");
  if (!s.any) pre.push("Vary: Origin");
  const act: string[] = [`Access-Control-Allow-Origin: ${originVal}`];
  if (s.creds && !s.any) act.push("Access-Control-Allow-Credentials: true");
  if (expose.length) act.push(`Access-Control-Expose-Headers: ${expose.join(", ")}`);
  if (!s.any) act.push("Vary: Origin");
  const raw = `# Preflight response (OPTIONS, status 204)\n${pre.join("\n")}\n\n# Actual response\n${act.join("\n")}\n`;

  // nginx
  const ngOrigin = s.any ? '"*"' : single ? `"${single}"` : "$cors_origin";
  let nginx = "";
  if (!s.any && !single) nginx += `# In the http {} block:\nmap $http_origin $cors_origin {\n    default "";\n${origins.map((o) => `    "${o}" $http_origin;`).join("\n")}\n}\n\n`;
  const ngAdd = (h: string, v: string) => `    add_header ${h} ${v.startsWith('"') || v.startsWith("$") ? v : `"${v}"`} always;\n`;
  const preNg: [string, string][] = [["Access-Control-Allow-Origin", ngOrigin], ["Access-Control-Allow-Methods", methods.join(", ")]];
  if (headers.length) preNg.push(["Access-Control-Allow-Headers", headers.join(", ")]);
  if (s.creds && !s.any) preNg.push(["Access-Control-Allow-Credentials", "true"]);
  if (max) preNg.push(["Access-Control-Max-Age", max]);
  if (s.pna) preNg.push(["Access-Control-Allow-Private-Network", "true"]);
  if (!s.any) preNg.push(["Vary", "Origin"]);
  nginx += `# In the server {} or location {} block. nginx only inherits add_header when a block sets none, so all of them are repeated here.\nlocation /api/ {\n    if ($request_method = OPTIONS) {\n${preNg.map(([h, v]) => "    " + ngAdd(h, v)).join("")}        add_header Content-Length 0;\n        return 204;\n    }\n${ngAdd("Access-Control-Allow-Origin", ngOrigin)}${s.creds && !s.any ? ngAdd("Access-Control-Allow-Credentials", "true") : ""}${expose.length ? ngAdd("Access-Control-Expose-Headers", expose.join(", ")) : ""}${!s.any ? ngAdd("Vary", "Origin") : ""}\n    proxy_pass http://127.0.0.1:3000;\n}\n`;

  // Express
  const corsOpts: string[] = [`  origin: ${s.any ? '"*"' : single ? JSON.stringify(single) : `[${origins.map((o) => JSON.stringify(o)).join(", ")}]`},`, `  methods: ${JSON.stringify(methods)},`];
  if (headers.length) corsOpts.push(`  allowedHeaders: ${JSON.stringify(headers)},`);
  if (expose.length) corsOpts.push(`  exposedHeaders: ${JSON.stringify(expose)},`);
  if (s.creds && !s.any) corsOpts.push("  credentials: true,");
  if (max) corsOpts.push(`  maxAge: ${Number(max) || 0},`);
  const express = `// npm install cors\nimport express from "express";\nimport cors from "cors";\n\nconst app = express();\n\nconst corsOptions = {\n${corsOpts.join("\n")}\n};\n\napp.use(cors(corsOptions));\n// Answers preflight requests for every route (Express 5 path syntax)\napp.options("/{*splat}", cors(corsOptions));\n`;

  // Apache
  let apache = "<IfModule mod_headers.c>\n";
  if (s.any) apache += `    Header always set Access-Control-Allow-Origin "*"\n`;
  else {
    apache += `    SetEnvIf Origin "^(${origins.map(reEsc).join("|")})$" CORS_ORIGIN=$0\n    Header always set Access-Control-Allow-Origin "%{CORS_ORIGIN}e" env=CORS_ORIGIN\n`;
    if (s.creds) apache += `    Header always set Access-Control-Allow-Credentials "true" env=CORS_ORIGIN\n`;
    apache += `    Header always merge Vary Origin\n`;
  }
  apache += `    Header always set Access-Control-Allow-Methods "${methods.join(", ")}"\n`;
  if (headers.length) apache += `    Header always set Access-Control-Allow-Headers "${headers.join(", ")}"\n`;
  if (expose.length) apache += `    Header always set Access-Control-Expose-Headers "${expose.join(", ")}"\n`;
  if (max) apache += `    Header always set Access-Control-Max-Age "${max}"\n`;
  apache += "</IfModule>\n<IfModule mod_rewrite.c>\n    RewriteEngine On\n    RewriteCond %{REQUEST_METHOD} OPTIONS\n    RewriteRule ^ - [R=204,L]\n</IfModule>\n";

  // Next.js middleware
  const next = `// middleware.ts (Next.js). Applies to /api routes.\nimport { NextResponse, type NextRequest } from "next/server";\n\nconst allowed = ${s.any ? '["*"]' : JSON.stringify(origins)};\n\nexport function middleware(req: NextRequest) {\n  const origin = req.headers.get("origin") ?? "";\n  const ok = ${s.any ? "true" : "allowed.includes(origin)"};\n  const headers: Record<string, string> = {\n    "Access-Control-Allow-Methods": ${JSON.stringify(methods.join(", "))},\n${headers.length ? `    "Access-Control-Allow-Headers": ${JSON.stringify(headers.join(", "))},\n` : ""}${expose.length ? `    "Access-Control-Expose-Headers": ${JSON.stringify(expose.join(", "))},\n` : ""}${max ? `    "Access-Control-Max-Age": "${max}",\n` : ""}${s.creds && !s.any ? '    "Access-Control-Allow-Credentials": "true",\n' : ""}${s.any ? "" : '    Vary: "Origin",\n'}  };\n  if (ok) headers["Access-Control-Allow-Origin"] = ${s.any ? '"*"' : "origin"};\n\n  if (req.method === "OPTIONS") return new NextResponse(null, { status: 204, headers });\n  const res = NextResponse.next();\n  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);\n  return res;\n}\n\nexport const config = { matcher: "/api/:path*" };\n`;
  return { raw, nginx, express, apache, next, warn: [...new Set(warn)] };
}

export default function CorsHeaderBuilder({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const [tab, setTab] = useState("raw");
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => build(s), [s]);
  const files: Record<string, [string, string]> = { raw: [out.raw, "cors-headers.txt"], nginx: [out.nginx, "cors.nginx.conf"], express: [out.express, "cors.js"], apache: [out.apache, ".htaccess"], next: [out.next, "middleware.ts"] };
  return (
    <GenLayout
      form={
        <>
          <Section title={t.origins}>
            <Segmented label={t.origins} value={s.any ? "any" : "list"} onChange={(v) => up({ any: v === "any" })} options={[{ value: "list", label: t.listed }, { value: "any", label: t.any }]} />
            {!s.any && <Area label={t.originList} value={s.origins} set={(v) => up({ origins: v })} rows={3} placeholder="https://app.example.com" hint={t.originHint} />}
          </Section>
          <Section title={t.request}>
            <ChipSet label={t.methods} all={METHODS} value={s.methods} set={(methods) => up({ methods })} mono />
            <Txt label={t.headers} value={s.headers} set={(v) => up({ headers: v })} hint={t.headersHint} />
            <Txt label={t.expose} value={s.expose} set={(v) => up({ expose: v })} placeholder="X-Request-Id, Content-Disposition" hint={t.exposeHint} />
            <Grid>
              <Txt label={t.maxAge} value={s.maxAge} set={(v) => up({ maxAge: v.replace(/\D/g, "") })} hint={t.maxAgeHint} />
            </Grid>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.creds} v={s.creds} set={(b) => up({ creds: b })} />
              <Check label={t.pna} v={s.pna} set={(b) => up({ pna: b })} />
            </div>
          </Section>
        </>
      }
      code={
        <>
          <Tabs tabs={[{ id: "raw", label: t.raw }, { id: "nginx", label: "nginx" }, { id: "express", label: "Express" }, { id: "apache", label: "Apache" }, { id: "next", label: "Next.js" }]} activeTab={tab} onChange={setTab} />
          <Output value={files[tab][0]} c={c} label={files[tab][1]} filename={files[tab][1]} rows={22} />
          {out.warn.length > 0 && (
            <ul className="space-y-1 rounded-xl border border-semantic-warning/30 bg-semantic-warning-muted p-3 text-xs text-semantic-warning-muted-foreground">
              {out.warn.map((w) => (
                <li key={w}>{t[`w_${w}`]}</li>
              ))}
            </ul>
          )}
        </>
      }
    />
  );
}
