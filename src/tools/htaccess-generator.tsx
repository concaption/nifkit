"use client";
import { useMemo, useState } from "react";
import { Check, type ToolProps } from "./kit";
import { Area, CodeOut, GenLayout, Grid, Pick, Rows, Section, Txt, lines } from "./_devops/ui";

type Redirect = { from: string; to: string; code: "301" | "302" | "410" };
type S = {
  https: boolean;
  www: "none" | "add" | "remove";
  slash: "none" | "add" | "remove";
  noHtml: boolean;
  front: "none" | "spa" | "php";
  redirects: Redirect[];
  noIndex: boolean;
  protect: boolean;
  blockIps: string;
  hotlink: boolean;
  hotlinkDomain: string;
  auth: boolean;
  authFile: string;
  gzip: boolean;
  expires: boolean;
  headers: boolean;
  hsts: boolean;
  cors: string;
  errors: string;
  charset: boolean;
};

const START: S = {
  https: true,
  www: "remove",
  slash: "none",
  noHtml: false,
  front: "none",
  redirects: [{ from: "/old-page", to: "/new-page", code: "301" }],
  noIndex: true,
  protect: true,
  blockIps: "",
  hotlink: false,
  hotlinkDomain: "example.com",
  auth: false,
  authFile: "/home/user/.htpasswd",
  gzip: true,
  expires: true,
  headers: true,
  hsts: false,
  cors: "",
  errors: "404 /404.html",
  charset: true,
};

const esc = (s: string) => s.replace(/[.^$*+?()[\]{}|\\]/g, "\\$&");

function gen(s: S) {
  const warn: string[] = [];
  const b: string[] = [];
  const rw: string[] = [];
  if (s.https) rw.push("# Force HTTPS\nRewriteCond %{HTTPS} off\nRewriteCond %{HTTP:X-Forwarded-Proto} !https\nRewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]");
  if (s.www === "remove") rw.push(`# Remove www\nRewriteCond %{HTTP_HOST} ^www\\.(.+)$ [NC]\nRewriteRule ^ ${s.https ? "https" : "%{REQUEST_SCHEME}"}://%1%{REQUEST_URI} [L,R=301]`);
  if (s.www === "add") rw.push(`# Add www\nRewriteCond %{HTTP_HOST} !^www\\. [NC]\nRewriteRule ^ ${s.https ? "https" : "%{REQUEST_SCHEME}"}://www.%{HTTP_HOST}%{REQUEST_URI} [L,R=301]`);
  if (s.slash === "remove") rw.push("# Remove trailing slash (not for real folders)\nRewriteCond %{REQUEST_FILENAME} !-d\nRewriteRule ^(.+)/$ /$1 [L,R=301]");
  if (s.slash === "add") rw.push("# Add trailing slash (not for files)\nRewriteCond %{REQUEST_FILENAME} !-f\nRewriteCond %{REQUEST_URI} !/$\nRewriteRule ^(.*)$ /$1/ [L,R=301]");
  if (s.noHtml) rw.push("# Hide .html extensions\nRewriteCond %{THE_REQUEST} \\s/+(.+?)\\.html[\\s?] [NC]\nRewriteRule ^ /%1 [L,R=301]\nRewriteCond %{REQUEST_FILENAME} !-d\nRewriteCond %{REQUEST_FILENAME}.html -f\nRewriteRule ^(.+?)/?$ $1.html [L]");
  if (s.hotlink) {
    const d = esc(s.hotlinkDomain.trim().replace(/^https?:\/\//, "").replace(/^www\./, "") || "example.com");
    rw.push(`# Block image hotlinking\nRewriteCond %{HTTP_REFERER} !^$\nRewriteCond %{HTTP_REFERER} !^https?://(www\\.)?${d}/ [NC]\nRewriteRule \\.(jpe?g|png|gif|webp|avif|svg)$ - [F,NC,L]`);
  }
  const reds = s.redirects.filter((r) => r.from.trim());
  for (const r of reds) {
    if (!r.from.startsWith("/")) warn.push("fromSlash");
    if (r.code !== "410" && !r.to.trim()) warn.push("noTarget");
  }
  if (s.front === "spa") rw.push("# Single-page app: send unknown paths to index.html\nRewriteCond %{REQUEST_FILENAME} !-f\nRewriteCond %{REQUEST_FILENAME} !-d\nRewriteRule ^ index.html [L]");
  if (s.front === "php") rw.push("# Front controller: route everything else through index.php\nRewriteCond %{REQUEST_FILENAME} !-f\nRewriteCond %{REQUEST_FILENAME} !-d\nRewriteRule ^ index.php [QSA,L]");

  if (s.charset) b.push("AddDefaultCharset UTF-8");
  if (s.noIndex) b.push("# Disable directory listings\nOptions -Indexes");
  if (reds.length) b.push("# Redirects\n" + reds.map((r) => (r.code === "410" ? `Redirect gone ${r.from.trim()}` : `Redirect ${r.code} ${r.from.trim()} ${r.to.trim()}`)).join("\n"));
  if (rw.length) b.push("<IfModule mod_rewrite.c>\nRewriteEngine On\n\n" + rw.join("\n\n") + "\n</IfModule>");
  if (s.protect) b.push('# Block access to hidden and sensitive files\n<FilesMatch "^\\.|\\.(env|ini|log|sh|sql|bak|swp|dist)$|^(composer\\.(json|lock)|package(-lock)?\\.json)$">\n    Require all denied\n</FilesMatch>\n<FilesMatch "^\\.well-known">\n    Require all granted\n</FilesMatch>');
  const ips = lines(s.blockIps);
  if (ips.length) b.push("# Block IP addresses\n<RequireAll>\n    Require all granted\n" + ips.map((ip) => `    Require not ip ${ip}`).join("\n") + "\n</RequireAll>");
  if (s.auth) b.push(`# Password protection (create the file with: htpasswd -c ${s.authFile.trim() || "/path/.htpasswd"} username)\nAuthType Basic\nAuthName "Restricted"\nAuthUserFile ${s.authFile.trim() || "/path/.htpasswd"}\nRequire valid-user`);
  const errs = lines(s.errors);
  if (errs.length) b.push("# Custom error pages\n" + errs.map((e) => `ErrorDocument ${e}`).join("\n"));
  const hdr: string[] = [];
  if (s.headers) hdr.push('Header always set X-Content-Type-Options "nosniff"', 'Header always set X-Frame-Options "SAMEORIGIN"', 'Header always set Referrer-Policy "strict-origin-when-cross-origin"', 'Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"');
  if (s.hsts) hdr.push('Header always set Strict-Transport-Security "max-age=63072000; includeSubDomains" "expr=%{HTTPS} == \'on\'"');
  if (s.cors.trim()) hdr.push(`Header always set Access-Control-Allow-Origin "${s.cors.trim()}"`, 'Header always set Access-Control-Allow-Methods "GET, POST, OPTIONS"', 'Header always set Access-Control-Allow-Headers "Content-Type, Authorization"', ...(s.cors.trim() !== "*" ? ["Header always merge Vary Origin"] : []));
  if (hdr.length) b.push("<IfModule mod_headers.c>\n" + hdr.map((h) => "    " + h).join("\n") + "\n</IfModule>");
  if (s.gzip) b.push("# Compression\n<IfModule mod_deflate.c>\n    AddOutputFilterByType DEFLATE text/html text/plain text/css text/xml application/xml application/json application/javascript application/rss+xml image/svg+xml font/ttf font/otf\n</IfModule>");
  if (s.expires)
    b.push(
      '# Browser caching\n<IfModule mod_expires.c>\n    ExpiresActive On\n    ExpiresDefault "access plus 1 month"\n    ExpiresByType text/html "access plus 0 seconds"\n    ExpiresByType application/json "access plus 0 seconds"\n    ExpiresByType text/css "access plus 1 year"\n    ExpiresByType application/javascript "access plus 1 year"\n    ExpiresByType image/svg+xml "access plus 1 year"\n    ExpiresByType image/webp "access plus 1 year"\n    ExpiresByType image/avif "access plus 1 year"\n    ExpiresByType image/png "access plus 1 year"\n    ExpiresByType image/jpeg "access plus 1 year"\n    ExpiresByType image/x-icon "access plus 1 year"\n    ExpiresByType font/woff2 "access plus 1 year"\n</IfModule>',
    );
  if (reds.length && rw.length) warn.push("mix");
  return { text: b.join("\n\n") + "\n", warn: [...new Set(warn)] };
}

export default function HtaccessGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => gen(s), [s]);
  return (
    <GenLayout
      form={
        <>
          <Section title={t.urls}>
            <Check label={t.https} v={s.https} set={(b) => up({ https: b })} />
            <Grid>
              <Pick label="www" value={s.www} set={(v) => up({ www: v })} options={[{ value: "remove", label: t.wwwRemove }, { value: "add", label: t.wwwAdd }, { value: "none", label: t.leave }]} />
              <Pick label={t.slash} value={s.slash} set={(v) => up({ slash: v })} options={[{ value: "none", label: t.leave }, { value: "remove", label: t.slashRemove }, { value: "add", label: t.slashAdd }]} />
              <Pick label={t.front} value={s.front} set={(v) => up({ front: v })} options={[{ value: "none", label: t.frontNone }, { value: "spa", label: t.frontSpa }, { value: "php", label: t.frontPhp }]} />
            </Grid>
            <Check label={t.noHtml} v={s.noHtml} set={(b) => up({ noHtml: b })} />
          </Section>
          <Section title={t.redirects}>
            <Rows
              items={s.redirects}
              set={(redirects) => up({ redirects })}
              make={(): Redirect => ({ from: "", to: "", code: "301" })}
              addLabel={t.addRedirect}
              c={c}
              reorder
              render={(r, u) => (
                <Grid cols={3}>
                  <Txt label={t.from} value={r.from} set={(from) => u({ from })} placeholder="/old" />
                  <Txt label={t.to} value={r.to} set={(to) => u({ to })} placeholder="/new or https://..." />
                  <Pick label={t.code} value={r.code} set={(code) => u({ code })} options={[{ value: "301", label: t.c301 }, { value: "302", label: t.c302 }, { value: "410", label: t.c410 }]} />
                </Grid>
              )}
            />
          </Section>
          <Section title={t.security}>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.noIndex} v={s.noIndex} set={(b) => up({ noIndex: b })} />
              <Check label={t.protect} v={s.protect} set={(b) => up({ protect: b })} />
              <Check label={t.headers} v={s.headers} set={(b) => up({ headers: b })} />
              <Check label={t.hsts} v={s.hsts} set={(b) => up({ hsts: b })} />
              <Check label={t.hotlink} v={s.hotlink} set={(b) => up({ hotlink: b })} />
              <Check label={t.auth} v={s.auth} set={(b) => up({ auth: b })} />
            </div>
            <Grid>
              {s.hotlink && <Txt label={t.hotlinkDomain} value={s.hotlinkDomain} set={(v) => up({ hotlinkDomain: v })} />}
              {s.auth && <Txt label={t.authFile} value={s.authFile} set={(v) => up({ authFile: v })} />}
              <Txt label={t.cors} value={s.cors} set={(v) => up({ cors: v })} placeholder="https://app.example.com" hint={t.corsHint} />
            </Grid>
            <Area label={t.blockIps} value={s.blockIps} set={(v) => up({ blockIps: v })} placeholder={"203.0.113.7\n198.51.100.0/24"} rows={3} />
          </Section>
          <Section title={t.performance}>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.gzip} v={s.gzip} set={(b) => up({ gzip: b })} />
              <Check label={t.expires} v={s.expires} set={(b) => up({ expires: b })} />
              <Check label={t.charset} v={s.charset} set={(b) => up({ charset: b })} />
            </div>
            <Area label={t.errors} value={s.errors} set={(v) => up({ errors: v })} placeholder={"404 /404.html\n500 /500.html"} rows={3} hint={t.errorsHint} />
          </Section>
        </>
      }
      code={<CodeOut value={out.text} c={c} label=".htaccess" filename=".htaccess" rows={28} warnings={out.warn.map((w) => t[`w_${w}`])} note={t.note} />}
    />
  );
}
