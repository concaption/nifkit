"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { Outputs, ParamsField, ParseBox, SecretInput, TextField, dec, enc, paramsToLines, parseParamLines } from "./_database/conn";

type State = {
  srv: boolean;
  hosts: string;
  user: string;
  password: string;
  database: string;
  authSource: string;
  authMechanism: string;
  replicaSet: string;
  tls: string;
  retryWrites: string;
  w: string;
  readPreference: string;
  appName: string;
  directConnection: boolean;
  params: string;
};

const MECH = ["", "SCRAM-SHA-256", "SCRAM-SHA-1", "MONGODB-X509", "MONGODB-AWS", "MONGODB-OIDC", "PLAIN", "GSSAPI"];
const READ = ["", "primary", "primaryPreferred", "secondary", "secondaryPreferred", "nearest"];
const KNOWN = ["authSource", "authMechanism", "replicaSet", "tls", "ssl", "retryWrites", "w", "readPreference", "appName", "directConnection"];

function build(s: State) {
  const auth = s.user ? `${enc(s.user)}${s.password ? ":" + enc(s.password) : ""}@` : "";
  const hosts = s.hosts
    .split(/[,\n]/)
    .map((h) => h.trim())
    .filter(Boolean);
  const hostPart = s.srv ? (hosts[0] ?? "").replace(/:\d+$/, "") : hosts.join(",");
  const opts: [string, string][] = [];
  if (s.authSource) opts.push(["authSource", s.authSource]);
  if (s.authMechanism) opts.push(["authMechanism", s.authMechanism]);
  if (s.replicaSet && !s.srv) opts.push(["replicaSet", s.replicaSet]);
  if (s.tls) opts.push(["tls", s.tls]);
  if (s.retryWrites) opts.push(["retryWrites", s.retryWrites]);
  if (s.w) opts.push(["w", s.w]);
  if (s.readPreference) opts.push(["readPreference", s.readPreference]);
  if (s.appName) opts.push(["appName", s.appName]);
  if (s.directConnection && !s.srv) opts.push(["directConnection", "true"]);
  opts.push(...parseParamLines(s.params));
  const q = opts.map(([k, v]) => `${k}=${enc(v)}`).join("&");
  return `mongodb${s.srv ? "+srv" : ""}://${auth}${hostPart}/${s.database ? enc(s.database) : ""}${q ? "?" + q : ""}`;
}

function parse(u: string): Partial<State> {
  const m = /^mongodb(\+srv)?:\/\/(?:([^:@/]*)(?::([^@/]*))?@)?([^/?]+)\/?([^?]*)(?:\?(.*))?$/i.exec(u.trim());
  if (!m) throw new Error("bad");
  const p = (m[6] ?? "").split("&").filter(Boolean).map((x) => {
    const i = x.indexOf("=");
    return [x.slice(0, i), dec(x.slice(i + 1))] as [string, string];
  });
  const g = (k: string) => p.find(([a]) => a.toLowerCase() === k.toLowerCase())?.[1] ?? "";
  return {
    srv: !!m[1],
    user: dec(m[2] ?? ""),
    password: dec(m[3] ?? ""),
    hosts: m[4].split(",").join(", "),
    database: dec(m[5] ?? ""),
    authSource: g("authSource"),
    authMechanism: g("authMechanism"),
    replicaSet: g("replicaSet"),
    tls: g("tls") || g("ssl"),
    retryWrites: g("retryWrites"),
    w: g("w"),
    readPreference: g("readPreference"),
    appName: g("appName"),
    directConnection: g("directConnection") === "true",
    params: paramsToLines(p.filter(([k]) => !KNOWN.some((x) => x.toLowerCase() === k.toLowerCase()))),
  };
}

export default function MongodbConnectionString({ t, c }: ToolProps) {
  const [s, setS] = useState<State>({
    srv: true,
    hosts: "cluster0.ab1cd.mongodb.net",
    user: "app",
    password: "p@ss:word",
    database: "shop",
    authSource: "admin",
    authMechanism: "",
    replicaSet: "",
    tls: "",
    retryWrites: "true",
    w: "majority",
    readPreference: "",
    appName: "",
    directConnection: false,
    params: "",
  });
  const set = (p: Partial<State>) => setS((x) => ({ ...x, ...p }));
  const uri = build(s);
  const tri = (label: string, v: string, on: (v: string) => void) => (
    <Select
      label={label}
      value={v}
      onChange={on}
      options={[
        { value: "", label: t.notSet },
        { value: "true", label: "true" },
        { value: "false", label: "false" },
      ]}
    />
  );
  return (
    <div className="space-y-4">
      <ParseBox id="mongo-parse" label={t.parseLabel} placeholder="mongodb+srv://user:pass@cluster0.example.mongodb.net/db?retryWrites=true&w=majority" errorText={t.parseError} onParse={(v) => setS((x) => ({ ...x, ...parse(v) }))} />
      <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-3">
          <Check label={t.srv} v={s.srv} set={(b) => set({ srv: b })} />
          <p className="text-xs text-text-tertiary">{s.srv ? t.srvHint : t.hostsHint}</p>
        </div>
        <TextField id="mongo-hosts" label={s.srv ? t.srvHost : t.hosts} value={s.hosts} onChange={(v) => set({ hosts: v })} placeholder={s.srv ? "cluster0.example.mongodb.net" : "host1:27017, host2:27017"} />
        <TextField id="mongo-user" label={t.user} value={s.user} onChange={(v) => set({ user: v })} />
        <SecretInput id="mongo-pass" label={t.password} value={s.password} onChange={(v) => set({ password: v })} show={t.show} hide={t.hide} />
        <TextField id="mongo-db" label={t.database} value={s.database} onChange={(v) => set({ database: v })} />
        <TextField id="mongo-authsrc" label="authSource" value={s.authSource} onChange={(v) => set({ authSource: v })} placeholder="admin" />
        <Select label="authMechanism" value={s.authMechanism} onChange={(v) => set({ authMechanism: v })} options={MECH.map((x) => ({ value: x, label: x || t.notSet }))} />
        {!s.srv && <TextField id="mongo-rs" label="replicaSet" value={s.replicaSet} onChange={(v) => set({ replicaSet: v })} />}
        {tri("tls", s.tls, (v) => set({ tls: v }))}
        {tri("retryWrites", s.retryWrites, (v) => set({ retryWrites: v }))}
        <Select
          label={t.writeConcern}
          value={s.w}
          onChange={(v) => set({ w: v })}
          options={["", "majority", "0", "1", "2", "3"].map((x) => ({ value: x, label: x || t.notSet }))}
        />
        <Select label="readPreference" value={s.readPreference} onChange={(v) => set({ readPreference: v })} options={READ.map((x) => ({ value: x, label: x || t.notSet }))} />
        <TextField id="mongo-app" label="appName" value={s.appName} onChange={(v) => set({ appName: v })} />
        {!s.srv && (
          <div className="flex items-end">
            <Check label="directConnection" v={s.directConnection} set={(b) => set({ directConnection: b })} />
          </div>
        )}
        <div className="sm:col-span-2">
          <ParamsField id="mongo-params" label={t.params} value={s.params} onChange={(v) => set({ params: v })} hint={t.paramsHint} />
        </div>
      </div>
      <Outputs
        c={c}
        rows={[
          [t.uri, uri],
          ["mongosh", `mongosh "${uri}"`],
          [t.env, `MONGODB_URI="${uri}"`],
          ["Node.js", `const client = new MongoClient(process.env.MONGODB_URI);`],
        ]}
      />
      {s.srv && <p className="text-xs text-text-tertiary">{t.srvNote}</p>}
    </div>
  );
}
