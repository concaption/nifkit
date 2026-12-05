"use client";
import { useMemo, useState } from "react";
import { Check, type ToolProps } from "./kit";
import { CodeOut, GenLayout, Grid, Pick, Presets, Section, Txt, lines, list } from "./_devops/ui";

type Mode = "proxy" | "static" | "spa" | "php" | "lb" | "redirect";
type S = {
  mode: Mode;
  domains: string;
  wwwRedirect: "none" | "to-apex" | "to-www";
  root: string;
  upstreams: string;
  lbMethod: "" | "least_conn" | "ip_hash";
  websocket: boolean;
  redirectTo: string;
  ssl: boolean;
  certbot: boolean;
  cert: string;
  key: string;
  http2: boolean;
  hsts: boolean;
  gzip: boolean;
  cache: boolean;
  headers: boolean;
  bodySize: string;
  rateLimit: string;
  logs: boolean;
  phpSock: string;
  denyHidden: boolean;
  timeout: string;
};

const START: S = {
  mode: "proxy",
  domains: "example.com www.example.com",
  wwwRedirect: "to-apex",
  root: "/var/www/example.com",
  upstreams: "127.0.0.1:3000",
  lbMethod: "",
  websocket: true,
  redirectTo: "https://new.example.com",
  ssl: true,
  certbot: true,
  cert: "",
  key: "",
  http2: true,
  hsts: true,
  gzip: true,
  cache: true,
  headers: true,
  bodySize: "10m",
  rateLimit: "",
  logs: true,
  phpSock: "unix:/run/php/php8.3-fpm.sock",
  denyHidden: true,
  timeout: "60",
};

const PRESETS: Record<string, Partial<S>> = {
  proxy: { mode: "proxy", upstreams: "127.0.0.1:3000", websocket: true },
  spa: { mode: "spa", root: "/var/www/app/dist", websocket: false },
  static: { mode: "static", root: "/var/www/example.com", websocket: false },
  php: { mode: "php", root: "/var/www/example.com/public", websocket: false },
  lb: { mode: "lb", upstreams: "10.0.0.11:8080\n10.0.0.12:8080\n10.0.0.13:8080", lbMethod: "least_conn", websocket: false },
  redirect: { mode: "redirect", redirectTo: "https://new.example.com", cache: false, gzip: false },
};

function gen(s: S) {
  const warn: string[] = [];
  const names = list(s.domains.replace(/\s+/g, ","));
  if (!names.length) warn.push("noDomain");
  const primary = names[0] || "example.com";
  const apex = primary.replace(/^www\./, "");
  const www = `www.${apex}`;
  const hasBoth = names.includes(apex) && names.includes(www);
  const canonical = s.wwwRedirect === "to-www" ? www : s.wwwRedirect === "to-apex" ? apex : null;
  const serveNames = canonical && hasBoth ? [canonical, ...names.filter((n) => n !== apex && n !== www)] : names;
  const otherName = canonical && hasBoth ? (canonical === apex ? www : apex) : null;
  if (s.wwwRedirect !== "none" && !hasBoth) warn.push("wwwBoth");
  const upstreamName = apex.replace(/[^a-z0-9]/gi, "_") + "_backend";
  const ups = lines(s.upstreams);
  const isProxy = s.mode === "proxy" || s.mode === "lb";
  if (isProxy && !ups.length) warn.push("noUpstream");
  const cert = s.cert.trim() || (s.certbot ? `/etc/letsencrypt/live/${primary}/fullchain.pem` : "/etc/ssl/certs/example.crt");
  const key = s.key.trim() || (s.certbot ? `/etc/letsencrypt/live/${primary}/privkey.pem` : "/etc/ssl/private/example.key");
  const zone = upstreamName.replace(/_backend$/, "") + "_limit";

  let o = `# Generated for ${primary}. Test with: sudo nginx -t && sudo systemctl reload nginx\n`;
  if (s.rateLimit.trim()) o += `\n# Put limit_req_zone in the http {} block (for example in nginx.conf) if this file is not included there.\nlimit_req_zone $binary_remote_addr zone=${zone}:10m rate=${s.rateLimit.trim().replace(/\s/g, "")};\n`;
  if (s.websocket && isProxy) o += `\nmap $http_upgrade $connection_upgrade {\n    default upgrade;\n    ''      close;\n}\n`;
  if (isProxy && (ups.length > 1 || s.mode === "lb")) {
    o += `\nupstream ${upstreamName} {\n${s.lbMethod ? `    ${s.lbMethod};\n` : ""}${ups.map((u) => `    server ${u.replace(/^https?:\/\//, "")}${ups.length > 1 ? " max_fails=3 fail_timeout=30s" : ""};`).join("\n")}\n    keepalive 32;\n}\n`;
  }

  // HTTP server: redirect to HTTPS (or serve directly when SSL is off)
  if (s.ssl) {
    o += `\nserver {\n    listen 80;\n    listen [::]:80;\n    server_name ${names.join(" ") || "_"};\n${s.certbot ? "\n    location ^~ /.well-known/acme-challenge/ {\n        root /var/www/certbot;\n    }\n\n" : ""}    location / {\n        return 301 https://${canonical && hasBoth ? canonical : "$host"}$request_uri;\n    }\n}\n`;
    if (otherName) o += `\nserver {\n    listen 443 ssl;\n    listen [::]:443 ssl;\n${s.http2 ? "    http2 on;\n" : ""}    server_name ${otherName};\n    ssl_certificate ${cert};\n    ssl_certificate_key ${key};\n    return 301 https://${canonical}$request_uri;\n}\n`;
  } else if (otherName) {
    o += `\nserver {\n    listen 80;\n    listen [::]:80;\n    server_name ${otherName};\n    return 301 http://${canonical}$request_uri;\n}\n`;
  }

  const listen = s.ssl ? `    listen 443 ssl;\n    listen [::]:443 ssl;\n${s.http2 ? "    http2 on;\n" : ""}` : "    listen 80;\n    listen [::]:80;\n";
  o += `\nserver {\n${listen}    server_name ${serveNames.join(" ") || "_"};\n`;
  if (s.ssl) {
    o += `\n    ssl_certificate ${cert};\n    ssl_certificate_key ${key};\n    ssl_protocols TLSv1.2 TLSv1.3;\n    ssl_prefer_server_ciphers off;\n    ssl_session_cache shared:SSL:10m;\n    ssl_session_timeout 1d;\n    ssl_session_tickets off;\n`;
  }
  if (s.logs) o += `\n    access_log /var/log/nginx/${primary}.access.log;\n    error_log /var/log/nginx/${primary}.error.log warn;\n`;
  if (s.bodySize.trim()) o += `\n    client_max_body_size ${s.bodySize.trim()};\n`;
  if (s.headers || (s.ssl && s.hsts)) {
    o += "\n";
    if (s.ssl && s.hsts) o += `    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains" always;\n`;
    if (s.headers) o += `    add_header X-Content-Type-Options "nosniff" always;\n    add_header X-Frame-Options "SAMEORIGIN" always;\n    add_header Referrer-Policy "strict-origin-when-cross-origin" always;\n    add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;\n`;
  }
  if (s.gzip && s.mode !== "redirect") {
    o += `\n    gzip on;\n    gzip_vary on;\n    gzip_proxied any;\n    gzip_comp_level 5;\n    gzip_min_length 256;\n    gzip_types text/plain text/css text/xml application/json application/javascript application/xml application/rss+xml image/svg+xml font/woff2;\n`;
  }
  if (s.denyHidden && s.mode !== "redirect") o += `\n    location ~ /\\.(?!well-known) {\n        deny all;\n    }\n`;

  const limit = s.rateLimit.trim() ? `        limit_req zone=${zone} burst=20 nodelay;\n` : "";
  const assets = `\n    location ~* \\.(?:css|js|mjs|woff2?|ttf|otf|eot|ico|png|jpe?g|gif|svg|webp|avif|mp4|webm)$ {\n        expires 1y;\n        add_header Cache-Control "public, immutable";\n        access_log off;\n${s.mode === "proxy" || s.mode === "lb" ? `        proxy_pass http://${ups.length > 1 || s.mode === "lb" ? upstreamName : ups[0]?.replace(/^https?:\/\//, "") ?? "127.0.0.1:3000"};\n` : "        try_files $uri =404;\n"}    }\n`;

  if (s.mode === "redirect") {
    o += `\n    return 301 ${s.redirectTo.trim().replace(/\/$/, "") || "https://example.org"}$request_uri;\n`;
  } else if (isProxy) {
    const target = ups.length > 1 || s.mode === "lb" ? upstreamName : (ups[0] ?? "127.0.0.1:3000").replace(/^https?:\/\//, "");
    if (s.cache) o += assets.replace("        try_files $uri =404;\n", "");
    o += `\n    location / {\n${limit}        proxy_pass http://${target};\n        proxy_http_version 1.1;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n        proxy_set_header X-Forwarded-Proto $scheme;\n${s.websocket ? "        proxy_set_header Upgrade $http_upgrade;\n        proxy_set_header Connection $connection_upgrade;\n" : '        proxy_set_header Connection "";\n'}        proxy_connect_timeout 10s;\n        proxy_read_timeout ${parseInt(s.timeout) || 60}s;\n        proxy_send_timeout ${parseInt(s.timeout) || 60}s;\n    }\n`;
  } else {
    o += `\n    root ${s.root.trim() || "/var/www/html"};\n    index ${s.mode === "php" ? "index.php " : ""}index.html;\n`;
    if (s.cache) o += assets;
    if (s.mode === "spa") o += `\n    location = /index.html {\n        add_header Cache-Control "no-cache";\n    }\n\n    location / {\n${limit}        try_files $uri $uri/ /index.html;\n    }\n`;
    else if (s.mode === "php") o += `\n    location / {\n${limit}        try_files $uri $uri/ /index.php?$query_string;\n    }\n\n    location ~ \\.php$ {\n        include snippets/fastcgi-php.conf;\n        fastcgi_pass ${s.phpSock.trim() || "unix:/run/php/php-fpm.sock"};\n        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;\n        fastcgi_read_timeout ${parseInt(s.timeout) || 60}s;\n    }\n`;
    else o += `\n    location / {\n${limit}        try_files $uri $uri/ =404;\n    }\n`;
  }
  o += "}\n";
  if (s.headers && s.cache && s.mode !== "redirect") warn.push("addHeader");
  if (s.ssl && s.certbot) warn.push("certbot");
  return { conf: o, warn, file: `${primary}.conf` };
}

export default function NginxConfigGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => gen(s), [s]);
  const isProxy = s.mode === "proxy" || s.mode === "lb";
  return (
    <GenLayout
      form={
        <>
          <Presets label={t.presets} items={(["proxy", "spa", "static", "php", "lb", "redirect"] as const).map((id) => ({ id, label: t[`m_${id}`] }))} onPick={(id) => up(PRESETS[id])} />
          <Section title={t.site}>
            <Grid>
              <Txt label={t.domains} value={s.domains} set={(v) => up({ domains: v })} hint={t.domainsHint} className="sm:col-span-2" />
              <Pick label={t.www} value={s.wwwRedirect} set={(v) => up({ wwwRedirect: v })} options={[{ value: "to-apex", label: t.toApex }, { value: "to-www", label: t.toWww }, { value: "none", label: t.noWww }]} />
              {!isProxy && s.mode !== "redirect" && <Txt label={t.root} value={s.root} set={(v) => up({ root: v })} />}
              {s.mode === "redirect" && <Txt label={t.redirectTo} value={s.redirectTo} set={(v) => up({ redirectTo: v })} />}
              {s.mode === "php" && <Txt label={t.phpSock} value={s.phpSock} set={(v) => up({ phpSock: v })} />}
            </Grid>
            {isProxy && (
              <>
                <label className="label" htmlFor="ng-ups">
                  {t.upstreams}
                </label>
                <textarea id="ng-ups" className="code-field min-h-20" dir="ltr" value={s.upstreams} onChange={(e) => up({ upstreams: e.target.value })} spellCheck={false} />
                <p className="text-xs text-text-tertiary">{t.upstreamsHint}</p>
                <Grid>
                  <Pick label={t.lbMethod} value={s.lbMethod} set={(v) => up({ lbMethod: v })} options={[{ value: "", label: t.roundRobin }, { value: "least_conn", label: "least_conn" }, { value: "ip_hash", label: "ip_hash" }]} />
                  <Txt label={t.timeout} value={s.timeout} set={(v) => up({ timeout: v.replace(/\D/g, "") })} />
                </Grid>
                <Check label={t.websocket} v={s.websocket} set={(b) => up({ websocket: b })} />
              </>
            )}
          </Section>
          <Section title="HTTPS">
            <Check label={t.ssl} v={s.ssl} set={(b) => up({ ssl: b })} />
            {s.ssl && (
              <>
                <div className="flex flex-wrap gap-x-5">
                  <Check label={t.certbot} v={s.certbot} set={(b) => up({ certbot: b })} />
                  <Check label={t.http2} v={s.http2} set={(b) => up({ http2: b })} />
                  <Check label={t.hsts} v={s.hsts} set={(b) => up({ hsts: b })} />
                </div>
                {!s.certbot && (
                  <Grid>
                    <Txt label={t.cert} value={s.cert} set={(v) => up({ cert: v })} placeholder="/etc/ssl/certs/site.crt" />
                    <Txt label={t.key} value={s.key} set={(v) => up({ key: v })} placeholder="/etc/ssl/private/site.key" />
                  </Grid>
                )}
              </>
            )}
          </Section>
          <Section title={t.performance}>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.gzip} v={s.gzip} set={(b) => up({ gzip: b })} />
              <Check label={t.cache} v={s.cache} set={(b) => up({ cache: b })} />
              <Check label={t.headers} v={s.headers} set={(b) => up({ headers: b })} />
              <Check label={t.denyHidden} v={s.denyHidden} set={(b) => up({ denyHidden: b })} />
              <Check label={t.logs} v={s.logs} set={(b) => up({ logs: b })} />
            </div>
            <Grid>
              <Txt label={t.bodySize} value={s.bodySize} set={(v) => up({ bodySize: v })} placeholder="10m" />
              <Txt label={t.rateLimit} value={s.rateLimit} set={(v) => up({ rateLimit: v })} placeholder="10r/s" hint={t.rateHint} />
            </Grid>
          </Section>
        </>
      }
      code={<CodeOut value={out.conf} c={c} label={`/etc/nginx/sites-available/${out.file}`} filename={out.file} rows={28} warnings={out.warn.map((w) => t[`w_${w}`])} />}
    />
  );
}
