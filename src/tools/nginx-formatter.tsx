"use client";
import { useState } from "react";
import { CodeFormatter } from "./_dev-format/CodeFormatter";
import { IndentSelect, type Indent } from "./_dev-format/controls";
import { formatNginx } from "./_dev-format/nginx";
import { Check, type ToolProps } from "./kit";

const SAMPLE = `user  nginx;
worker_processes auto;
events{worker_connections 1024;}
http{
include mime.types; default_type application/octet-stream;
gzip on;gzip_types text/css application/javascript application/json;
upstream app{server 127.0.0.1:3000;server 127.0.0.1:3001 backup;}
server{listen 80;server_name example.com www.example.com; # redirect to https
return 301 https://$host$request_uri;}
server{listen 443 ssl;http2 on;server_name example.com;
ssl_certificate /etc/letsencrypt/live/example.com/fullchain.pem;ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;
location / {proxy_pass http://app;proxy_set_header Host $host;proxy_set_header X-Real-IP $remote_addr;proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;}
location ~* \\.(css|js|png|jpg|svg|woff2)$ { expires 30d; add_header Cache-Control "public, immutable"; }
}}
`;

export default function NginxFormatter({ t, c }: ToolProps) {
  const [indent, setIndent] = useState<Indent>("4");
  const [align, setAlign] = useState(true);
  const [keepBlank, setKeepBlank] = useState(true);
  const [blankAfterBlock, setBlankAfterBlock] = useState(false);
  return (
    <CodeFormatter
      t={t}
      c={c}
      accept=".conf,.nginx,.nginxconf,text/plain"
      sample={SAMPLE}
      outName="nginx.conf"
      deps={[indent, align, keepBlank, blankAfterBlock]}
      run={(src) => formatNginx(src, { indent: indent === "tab" ? "\t" : " ".repeat(Number(indent)), align, keepBlank, blankAfterBlock })}
      controls={
        <>
          <IndentSelect t={t} value={indent} onChange={setIndent} />
          <Check label={t.align} v={align} set={setAlign} />
          <Check label={t.keepBlank} v={keepBlank} set={setKeepBlank} />
          <Check label={t.blankAfterBlock} v={blankAfterBlock} set={setBlankAfterBlock} />
        </>
      }
      engine={t.engine}
    />
  );
}
