"use client";
import yaml from "js-yaml";
import { useMemo, useState } from "react";
import { Eye, EyeOff } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Tabs } from "@/components/ui/Tabs";
import { Check, CopyButton, ErrorText, Output, Segmented, fmt, type ToolProps } from "./kit";
import { MetaForm, b64, metaIssues, metaObj, metaStart, toYaml, unb64, type Meta } from "./_devops/k8s";
import { envLine, parseEnv } from "./_devops/env";
import { Area, CodeOut, GenLayout, Grid, KVRows, Pick, Section, Txt, type KV } from "./_devops/ui";

type SType = "Opaque" | "kubernetes.io/dockerconfigjson" | "kubernetes.io/tls" | "kubernetes.io/basic-auth" | "kubernetes.io/ssh-auth";

const KEY_RE = /^[-._a-zA-Z0-9]+$/;

function Encode({ t, c }: { t: Record<string, string>; c: Record<string, string> }) {
  const [meta, setMeta] = useState<Meta>(() => ({ ...metaStart("app-secrets", "app"), labels: [] }));
  const [type, setType] = useState<SType>("Opaque");
  const [kv, setKv] = useState<KV[]>([
    { k: "DATABASE_URL", v: "postgres://app:s3cret@db:5432/app" },
    { k: "API_KEY", v: "change-me" },
  ]);
  const [paste, setPaste] = useState("");
  const [stringData, setStringData] = useState(false);
  const [immutable, setImmutable] = useState(false);
  const [reg, setReg] = useState({ server: "ghcr.io", user: "", pass: "", email: "" });
  const [tls, setTls] = useState({ crt: "", key: "" });
  const [basic, setBasic] = useState({ user: "", pass: "" });
  const [ssh, setSsh] = useState("");

  const out = useMemo(() => {
    const warn: string[] = metaIssues(meta).map((w) => t[`w_${w}`]);
    let data: Record<string, string> = {};
    if (type === "Opaque") {
      for (const { k, v } of kv) if (k.trim()) data[k.trim()] = v;
      for (const e of parseEnv(paste).entries) data[e.key] = e.value;
    } else if (type === "kubernetes.io/dockerconfigjson") {
      const auth = b64(`${reg.user}:${reg.pass}`);
      data[".dockerconfigjson"] = JSON.stringify({ auths: { [reg.server.trim() || "https://index.docker.io/v1/"]: { username: reg.user, password: reg.pass, ...(reg.email ? { email: reg.email } : {}), auth } } });
      if (!reg.user || !reg.pass) warn.push(t.w_reg);
    } else if (type === "kubernetes.io/tls") {
      data = { "tls.crt": tls.crt.trim() ? tls.crt.trim() + "\n" : "", "tls.key": tls.key.trim() ? tls.key.trim() + "\n" : "" };
      if (tls.crt && !tls.crt.includes("BEGIN CERTIFICATE")) warn.push(t.w_crt);
      if (tls.key && !/BEGIN (RSA |EC |)PRIVATE KEY/.test(tls.key)) warn.push(t.w_key);
    } else if (type === "kubernetes.io/basic-auth") {
      data = { username: basic.user, password: basic.pass };
    } else {
      data = { "ssh-privatekey": ssh.trim() ? ssh.trim() + "\n" : "" };
    }
    const bad = Object.keys(data).filter((k) => !KEY_RE.test(k));
    if (bad.length) warn.push(fmt(t.w_badKey, { keys: bad.join(", ") }));
    const doc: Record<string, unknown> = { apiVersion: "v1", kind: "Secret", metadata: metaObj(meta), type };
    if (immutable) doc.immutable = true;
    if (stringData) doc.stringData = data;
    else doc.data = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, b64(v)]));
    return { yaml: toYaml(doc), warn };
  }, [meta, type, kv, paste, stringData, immutable, reg, tls, basic, ssh, t]);

  return (
    <GenLayout
      form={
        <>
          <Section title={t.type}>
            <Pick
              label={t.type}
              value={type}
              set={setType}
              options={[
                { value: "Opaque", label: t.opaque },
                { value: "kubernetes.io/dockerconfigjson", label: t.docker },
                { value: "kubernetes.io/tls", label: t.tls },
                { value: "kubernetes.io/basic-auth", label: t.basic },
                { value: "kubernetes.io/ssh-auth", label: t.ssh },
              ]}
            />
          </Section>
          <MetaForm m={meta} set={setMeta} t={t} c={c} />
          <Section title={t.values}>
            {type === "Opaque" && (
              <>
                <KVRows items={kv} set={setKv} c={c} addLabel={t.addKey} keyLabel={t.key} valueLabel={t.value} />
                <Area label={t.paste} value={paste} set={setPaste} placeholder="KEY=value" rows={4} hint={t.pasteHint} />
              </>
            )}
            {type === "kubernetes.io/dockerconfigjson" && (
              <Grid>
                <Txt label={t.server} value={reg.server} set={(server) => setReg({ ...reg, server })} />
                <Txt label={t.username} value={reg.user} set={(user) => setReg({ ...reg, user })} />
                <Txt label={t.password} type="password" value={reg.pass} set={(pass) => setReg({ ...reg, pass })} />
                <Txt label={t.email} value={reg.email} set={(email) => setReg({ ...reg, email })} />
              </Grid>
            )}
            {type === "kubernetes.io/tls" && (
              <>
                <Area label="tls.crt" value={tls.crt} set={(crt) => setTls({ ...tls, crt })} placeholder="-----BEGIN CERTIFICATE-----" rows={5} />
                <Area label="tls.key" value={tls.key} set={(key) => setTls({ ...tls, key })} placeholder="-----BEGIN PRIVATE KEY-----" rows={5} />
              </>
            )}
            {type === "kubernetes.io/basic-auth" && (
              <Grid>
                <Txt label={t.username} value={basic.user} set={(user) => setBasic({ ...basic, user })} />
                <Txt label={t.password} type="password" value={basic.pass} set={(pass) => setBasic({ ...basic, pass })} />
              </Grid>
            )}
            {type === "kubernetes.io/ssh-auth" && <Area label="ssh-privatekey" value={ssh} set={setSsh} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" rows={6} />}
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.stringData} v={stringData} set={setStringData} />
              <Check label={t.immutable} v={immutable} set={setImmutable} />
            </div>
          </Section>
        </>
      }
      code={<CodeOut value={out.yaml} c={c} label="secret.yaml" filename={`${meta.name || "secret"}.yaml`} rows={22} warnings={out.warn} note={t.encNote} />}
    />
  );
}

type Decoded = { name: string; type: string; items: { key: string; value: string; binary: boolean }[] };

function decodeDocs(docs: unknown[], res: Decoded[] = []): Decoded[] {
  for (const d of docs) {
    if (!d || typeof d !== "object") continue;
    const doc = d as { kind?: string; metadata?: { name?: string }; type?: string; data?: Record<string, string>; stringData?: Record<string, string>; items?: unknown[] };
    if (doc.kind === "List" && Array.isArray(doc.items)) {
      decodeDocs(doc.items, res);
      continue;
    }
    if (doc.kind && doc.kind !== "Secret") continue;
    if (!doc.data && !doc.stringData) continue;
    const items: Decoded["items"] = [];
    for (const [k, v] of Object.entries(doc.data ?? {})) {
      try {
        items.push({ key: k, value: unb64(String(v ?? "")), binary: false });
      } catch {
        items.push({ key: k, value: String(v), binary: true });
      }
    }
    for (const [k, v] of Object.entries(doc.stringData ?? {})) items.push({ key: k, value: String(v), binary: false });
    res.push({ name: doc.metadata?.name ?? "", type: doc.type ?? "Opaque", items });
  }
  return res;
}

function decodeAll(text: string): Decoded[] {
  const trimmed = text.trim();
  return decodeDocs(trimmed.startsWith("{") ? [JSON.parse(trimmed)] : (yaml.loadAll(text) as unknown[]));
}

const DEC_SAMPLE = `apiVersion: v1
kind: Secret
metadata:
  name: app-secrets
type: Opaque
data:
  DATABASE_URL: cG9zdGdyZXM6Ly9hcHA6czNjcmV0QGRiOjU0MzIvYXBw
  API_KEY: Y2hhbmdlLW1l
`;

function Decode({ t, c }: { t: Record<string, string>; c: Record<string, string> }) {
  const [text, setText] = useState(DEC_SAMPLE);
  const [show, setShow] = useState(true);
  const [single, setSingle] = useState("");
  const [dir, setDir] = useState<"dec" | "enc">("dec");
  const res = useMemo(() => {
    try {
      return { list: decodeAll(text), err: "" };
    } catch (e) {
      return { list: [] as Decoded[], err: (e as Error).message.split("\n")[0] };
    }
  }, [text]);
  const singleOut = useMemo(() => {
    if (!single) return { v: "", err: "" };
    try {
      return { v: dir === "dec" ? unb64(single.trim()) : b64(single), err: "" };
    } catch {
      return { v: "", err: t.badB64 };
    }
  }, [single, dir, t.badB64]);
  const env = res.list.flatMap((s) => s.items.filter((i) => !i.binary).map((i) => envLine(i.key, i.value))).join("\n");
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Section title={t.pasteSecret}>
          <textarea aria-label={t.pasteSecret} className="code-field min-h-72" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
          <ErrorText msg={res.err && fmt(t.yamlErr, { msg: res.err })} />
        </Section>
        <div className="min-w-0 space-y-3">
          <div className="flex justify-end">
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setShow(!show)}>
              {show ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              {show ? t.hide : t.show}
            </Button>
          </div>
          {!res.err && !res.list.length && <p className="text-sm text-text-secondary">{t.noSecret}</p>}
          {res.list.map((s, i) => (
            <div key={i} className="panel space-y-2">
              <p className="text-sm font-semibold text-text-primary">
                <span dir="ltr">{s.name || "?"}</span> <span className="text-xs font-normal text-text-tertiary">{s.type}</span>
              </p>
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <tbody>
                    {s.items.map((it) => (
                      <tr key={it.key} className="border-t border-border align-top">
                        <td className="py-1.5 pe-3 font-mono text-[13px] text-text-secondary" dir="ltr">
                          {it.key}
                        </td>
                        <td className="w-full py-1.5 font-mono text-[13px] text-text-primary" dir="ltr">
                          {it.binary ? <span className="text-semantic-warning">{t.binary}</span> : <span className="whitespace-pre-wrap break-all">{show ? it.value : "•".repeat(Math.min(12, it.value.length || 1))}</span>}
                        </td>
                        <td className="py-1 ps-2">{!it.binary && <CopyButton text={it.value} c={c} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {env && <Output value={env} c={c} label={t.asEnv} filename=".env" rows={6} />}
        </div>
      </div>
      <Section title={t.single}>
        <Segmented label={t.single} value={dir} onChange={setDir} options={[{ value: "dec", label: c.decode }, { value: "enc", label: c.encode }]} />
        <div className="grid gap-4 lg:grid-cols-2">
          <textarea aria-label={c.input} className="code-field min-h-24" dir="ltr" value={single} onChange={(e) => setSingle(e.target.value)} spellCheck={false} />
          <div>
            <Output value={singleOut.v} c={c} rows={3} />
            <ErrorText msg={singleOut.err} />
          </div>
        </div>
      </Section>
    </div>
  );
}

export default function KubernetesSecretEncoder({ t, c }: ToolProps) {
  const [tab, setTab] = useState("enc");
  return (
    <div className="space-y-4">
      <Tabs tabs={[{ id: "enc", label: t.tabEncode }, { id: "dec", label: t.tabDecode }]} activeTab={tab} onChange={setTab} />
      {tab === "enc" ? <Encode t={t} c={c} /> : <Decode t={t} c={c} />}
    </div>
  );
}
