"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { type ToolProps } from "./kit";
import { Outputs, ParamsField, ParseBox, SecretInput, TextField, dec, enc, paramsToLines, parseParamLines } from "./_database/conn";

type State = { hosts: string; database: string; user: string; password: string; sslmode: string; appName: string; timeout: string; params: string };

const SSL = ["", "disable", "allow", "prefer", "require", "verify-ca", "verify-full"];

function hostList(s: string) {
  return s
    .split(/[,\n]/)
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => {
      const m = /^\[?([^\]]+?)\]?(?::(\d+))?$/.exec(h)!;
      const host = m[1];
      return { host, port: m[2] ?? "", ipv6: host.includes(":") };
    });
}

function allParams(s: State): [string, string][] {
  const p: [string, string][] = [];
  if (s.sslmode) p.push(["sslmode", s.sslmode]);
  if (s.appName) p.push(["application_name", s.appName]);
  if (s.timeout) p.push(["connect_timeout", s.timeout]);
  return [...p, ...parseParamLines(s.params)];
}

function toUri(s: State) {
  const auth = s.user ? `${enc(s.user)}${s.password ? ":" + enc(s.password) : ""}@` : "";
  const hosts = hostList(s.hosts)
    .map((h) => (h.ipv6 ? `[${h.host}]` : enc(h.host).replace(/%2F/gi, "%2F")) + (h.port ? ":" + h.port : ""))
    .join(",");
  const q = allParams(s);
  return `postgresql://${auth}${hosts}${s.database ? "/" + enc(s.database) : ""}${q.length ? "?" + q.map(([k, v]) => `${enc(k)}=${enc(v)}`).join("&") : ""}`;
}

const kv = (v: string) => (/^[^\s'\\]+$/.test(v) && v !== "" ? v : `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`);

function toKeyword(s: State) {
  const hs = hostList(s.hosts);
  const parts: string[] = [];
  if (hs.length) parts.push(`host=${kv(hs.map((h) => h.host).join(","))}`);
  if (hs.some((h) => h.port)) parts.push(`port=${hs.map((h) => h.port || "5432").join(",")}`);
  if (s.database) parts.push(`dbname=${kv(s.database)}`);
  if (s.user) parts.push(`user=${kv(s.user)}`);
  if (s.password) parts.push(`password=${kv(s.password)}`);
  for (const [k, v] of allParams(s)) parts.push(`${k}=${kv(v)}`);
  return parts.join(" ");
}

function parseUri(u: string): Partial<State> {
  const m = /^postgres(?:ql)?:\/\/(?:([^:@/]*)(?::([^@/]*))?@)?([^/?]*)(?:\/([^?]*))?(?:\?(.*))?$/i.exec(u);
  if (!m) throw new Error("bad");
  const params = (m[5] ?? "").split("&").filter(Boolean).map((x) => x.split("=").map(dec) as [string, string]);
  const pick = (k: string) => params.find(([a]) => a === k)?.[1] ?? "";
  return {
    user: dec(m[1] ?? ""),
    password: dec(m[2] ?? ""),
    hosts: m[3].split(",").map(dec).join(", "),
    database: dec(m[4] ?? ""),
    sslmode: pick("sslmode"),
    appName: pick("application_name"),
    timeout: pick("connect_timeout"),
    params: paramsToLines(params.filter(([k]) => !["sslmode", "application_name", "connect_timeout"].includes(k))),
  };
}

function parseKeyword(s: string): Partial<State> {
  const re = /(\w+)\s*=\s*('(?:[^'\\]|\\.)*'|\S+)/g;
  const map = new Map<string, string>();
  let any = false;
  for (const m of s.matchAll(re)) {
    any = true;
    let v = m[2];
    if (v.startsWith("'")) v = v.slice(1, -1).replace(/\\(.)/g, "$1");
    map.set(m[1], v);
  }
  if (!any) throw new Error("bad");
  const hosts = (map.get("host") ?? map.get("hostaddr") ?? "").split(",");
  const ports = (map.get("port") ?? "").split(",");
  const known = ["host", "hostaddr", "port", "dbname", "user", "password", "sslmode", "application_name", "connect_timeout"];
  return {
    hosts: hosts.map((h, i) => (h ? h + (ports[i] || ports[0] ? ":" + (ports[i] || ports[0]) : "") : "")).filter(Boolean).join(", "),
    database: map.get("dbname") ?? "",
    user: map.get("user") ?? "",
    password: map.get("password") ?? "",
    sslmode: map.get("sslmode") ?? "",
    appName: map.get("application_name") ?? "",
    timeout: map.get("connect_timeout") ?? "",
    params: paramsToLines([...map].filter(([k]) => !known.includes(k))),
  };
}

export default function PostgresConnectionString({ t, c }: ToolProps) {
  const [s, setS] = useState<State>({ hosts: "db.example.com:5432", database: "app", user: "app_user", password: "s3cret p@ss", sslmode: "require", appName: "", timeout: "10", params: "" });
  const set = (p: Partial<State>) => setS((x) => ({ ...x, ...p }));
  const hs = hostList(s.hosts);
  const first = hs[0];
  const env = [
    first && `PGHOST=${hs.map((h) => h.host).join(",")}`,
    hs.some((h) => h.port) && `PGPORT=${hs.map((h) => h.port || "5432").join(",")}`,
    s.database && `PGDATABASE=${s.database}`,
    s.user && `PGUSER=${s.user}`,
    s.password && `PGPASSWORD=${kv(s.password)}`,
    s.sslmode && `PGSSLMODE=${s.sslmode}`,
    s.appName && `PGAPPNAME=${kv(s.appName)}`,
    s.timeout && `PGCONNECT_TIMEOUT=${s.timeout}`,
  ]
    .filter(Boolean)
    .join("\n");
  const uri = toUri(s);
  const jdbcParams = [s.user && `user=${enc(s.user)}`, s.password && `password=${enc(s.password)}`, ...allParams(s).filter(([k]) => k !== "application_name" && k !== "connect_timeout").map(([k, v]) => `${k}=${enc(v)}`), s.appName && `ApplicationName=${enc(s.appName)}`, s.timeout && `connectTimeout=${s.timeout}`].filter(Boolean);
  const jdbc = `jdbc:postgresql://${hs.map((h) => (h.ipv6 ? `[${h.host}]` : h.host) + (h.port ? ":" + h.port : "")).join(",")}/${s.database}${jdbcParams.length ? "?" + jdbcParams.join("&") : ""}`;

  return (
    <div className="space-y-4">
      <ParseBox
        id="pg-parse"
        label={t.parseLabel}
        placeholder="postgresql://user:pass@host:5432/db?sslmode=require  or  host=localhost dbname=app user=me"
        errorText={t.parseError}
        onParse={(v) => setS((x) => ({ ...x, ...( /^postgres(ql)?:\/\//i.test(v) ? parseUri(v) : parseKeyword(v)) }))}
      />
      <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <TextField id="pg-hosts" label={t.hosts} value={s.hosts} onChange={(v) => set({ hosts: v })} placeholder="localhost:5432" />
        <TextField id="pg-db" label={t.database} value={s.database} onChange={(v) => set({ database: v })} />
        <TextField id="pg-user" label={t.user} value={s.user} onChange={(v) => set({ user: v })} />
        <SecretInput id="pg-pass" label={t.password} value={s.password} onChange={(v) => set({ password: v })} show={t.show} hide={t.hide} />
        <Select label="sslmode" value={s.sslmode} onChange={(v) => set({ sslmode: v })} options={SSL.map((x) => ({ value: x, label: x || t.notSet }))} />
        <TextField id="pg-app" label="application_name" value={s.appName} onChange={(v) => set({ appName: v })} />
        <TextField id="pg-timeout" label={t.timeout} value={s.timeout} onChange={(v) => set({ timeout: v.replace(/\D/g, "") })} />
        <div className="sm:col-span-2">
          <ParamsField id="pg-params" label={t.params} value={s.params} onChange={(v) => set({ params: v })} hint={t.paramsHint} />
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.hostsHint}</p>
      <Outputs
        c={c}
        rows={[
          [t.uri, uri],
          [t.keyword, toKeyword(s)],
          [t.env, env],
          ["psql", `psql "${uri}"`],
          ["JDBC", jdbc],
        ]}
      />
    </div>
  );
}
