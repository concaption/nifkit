"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { Outputs, ParamsField, ParseBox, SecretInput, TextField, dec, enc, paramsToLines, parseParamLines } from "./_database/conn";

type State = { tls: boolean; host: string; port: string; user: string; password: string; db: string; params: string; insecure: boolean };

function build(s: State) {
  const auth = s.user || s.password ? `${enc(s.user)}${s.password ? ":" + enc(s.password) : ""}@` : "";
  const host = s.host.includes(":") && !s.host.startsWith("[") ? `[${s.host}]` : s.host;
  const q = parseParamLines(s.params);
  return `redis${s.tls ? "s" : ""}://${auth}${host}${s.port ? ":" + s.port : ""}${s.db && s.db !== "0" ? "/" + s.db : ""}${q.length ? "?" + q.map(([k, v]) => `${enc(k)}=${enc(v)}`).join("&") : ""}`;
}

function parse(u: string): Partial<State> {
  const m = /^(rediss?):\/\/(?:([^:@/]*)(?::([^@/]*))?@)?(\[[^\]]+\]|[^:/?]+)(?::(\d+))?(?:\/(\d+))?\/?(?:\?(.*))?$/i.exec(u.trim());
  if (!m) throw new Error("bad");
  const params = (m[7] ?? "").split("&").filter(Boolean).map((x) => x.split("=").map(dec) as [string, string]);
  const db = m[6] ?? params.find(([k]) => k === "db")?.[1] ?? "0";
  return {
    tls: m[1].toLowerCase() === "rediss",
    user: dec(m[2] ?? ""),
    password: dec(m[3] ?? ""),
    host: m[4].replace(/^\[|\]$/g, ""),
    port: m[5] ?? "6379",
    db,
    params: paramsToLines(params.filter(([k]) => k !== "db")),
  };
}

const sh = (v: string) => (/^[\w@%+=:,./-]+$/.test(v) ? v : `'${v.replace(/'/g, "'\\''")}'`);

export default function RedisUrlBuilder({ t, c }: ToolProps) {
  const [s, setS] = useState<State>({ tls: true, host: "cache.example.com", port: "6380", user: "default", password: "", db: "0", params: "", insecure: false });
  const set = (p: Partial<State>) => setS((x) => ({ ...x, ...p }));
  const url = build(s);
  const cli = ["redis-cli", "-h", sh(s.host), "-p", s.port || "6379", s.user && s.user !== "default" ? `--user ${sh(s.user)}` : "", s.password ? `-a ${sh(s.password)}` : "", s.db && s.db !== "0" ? `-n ${s.db}` : "", s.tls ? "--tls" : "", s.tls && s.insecure ? "--insecure" : ""].filter(Boolean).join(" ");
  const envVars = [`REDIS_URL=${sh(url)}`, `REDIS_HOST=${s.host}`, `REDIS_PORT=${s.port || "6379"}`, s.user && `REDIS_USERNAME=${sh(s.user)}`, s.password && `REDIS_PASSWORD=${sh(s.password)}`, `REDIS_DB=${s.db || "0"}`, `REDIS_TLS=${s.tls}`].filter(Boolean).join("\n");
  return (
    <div className="space-y-4">
      <ParseBox id="redis-parse" label={t.parseLabel} placeholder="rediss://default:password@cache.example.com:6380/0" errorText={t.parseError} onParse={(v) => setS((x) => ({ ...x, ...parse(v) }))} />
      <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-wrap gap-x-6 sm:col-span-2 lg:col-span-3">
          <Check label={t.tls} v={s.tls} set={(b) => set({ tls: b, port: s.port === "6379" && b ? "6380" : s.port === "6380" && !b ? "6379" : s.port })} />
          {s.tls && <Check label={t.insecure} v={s.insecure} set={(b) => set({ insecure: b })} />}
        </div>
        <TextField id="redis-host" label={t.host} value={s.host} onChange={(v) => set({ host: v })} />
        <TextField id="redis-port" label={t.port} value={s.port} onChange={(v) => set({ port: v.replace(/\D/g, "") })} />
        <Select label={t.db} value={s.db} onChange={(v) => set({ db: v })} options={Array.from({ length: 16 }, (_, i) => ({ value: String(i), label: String(i) }))} />
        <TextField id="redis-user" label={t.user} value={s.user} onChange={(v) => set({ user: v })} placeholder="default" />
        <SecretInput id="redis-pass" label={t.password} value={s.password} onChange={(v) => set({ password: v })} show={t.show} hide={t.hide} />
        <div className="sm:col-span-2 lg:col-span-3">
          <ParamsField id="redis-params" label={t.params} value={s.params} onChange={(v) => set({ params: v })} hint={t.paramsHint} />
        </div>
      </div>
      <Outputs
        c={c}
        rows={[
          [t.url, url],
          ["redis-cli", cli],
          [t.cliUrl, `redis-cli -u ${sh(url)}${s.tls && s.insecure ? " --insecure" : ""}`],
          [t.env, envVars],
        ]}
      />
      <p className="text-xs text-text-tertiary">{t.aclNote}</p>
    </div>
  );
}
