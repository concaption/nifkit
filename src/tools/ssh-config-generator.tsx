"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, fmt, type ToolProps } from "./kit";
import { Area, CodeOut, GenLayout, Grid, Rows, Section, Txt } from "./_devops/ui";

type H = {
  alias: string;
  hostName: string;
  user: string;
  port: string;
  identity: string;
  identitiesOnly: boolean;
  proxyJump: string;
  forwardAgent: boolean;
  localForward: string;
  extra: string;
};
type G = { addKeys: boolean; keychain: boolean; alive: boolean; multiplex: boolean; hashHosts: boolean; strict: "" | "accept-new" | "yes" };

const newHost = (): H => ({ alias: "", hostName: "", user: "", port: "", identity: "", identitiesOnly: false, proxyJump: "", forwardAgent: false, localForward: "", extra: "" });

const START: H[] = [
  { ...newHost(), alias: "github.com", hostName: "github.com", user: "git", identity: "~/.ssh/id_ed25519_github", identitiesOnly: true },
  { ...newHost(), alias: "bastion", hostName: "203.0.113.10", user: "ubuntu", identity: "~/.ssh/id_ed25519" },
  { ...newHost(), alias: "app-prod", hostName: "10.0.1.25", user: "deploy", port: "2222", identity: "~/.ssh/id_ed25519", proxyJump: "bastion", localForward: "5432 localhost:5432" },
];

const KNOWN = new Set(["host", "hostname", "user", "port", "identityfile", "identitiesonly", "proxyjump", "forwardagent", "localforward"]);

function parse(text: string): { hosts: H[]; skipped: number } {
  const hosts: H[] = [];
  let cur: H | null = null;
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(\S+?)\s*(?:=\s*|\s+)(.+)$/.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase();
    const v = m[2].trim().replace(/^"(.*)"$/, "$1");
    if (k === "host") {
      cur = { ...newHost(), alias: v };
      hosts.push(cur);
      continue;
    }
    if (k === "match") {
      cur = null;
      skipped++;
      continue;
    }
    if (!cur) {
      skipped++;
      continue;
    }
    if (k === "hostname") cur.hostName = v;
    else if (k === "user") cur.user = v;
    else if (k === "port") cur.port = v;
    else if (k === "identityfile") cur.identity = v;
    else if (k === "identitiesonly") cur.identitiesOnly = /^yes$/i.test(v);
    else if (k === "proxyjump") cur.proxyJump = v;
    else if (k === "forwardagent") cur.forwardAgent = /^yes$/i.test(v);
    else if (k === "localforward") cur.localForward = v;
    else if (!KNOWN.has(k)) cur.extra += `${m[1]} ${v}\n`;
  }
  return { hosts: hosts.filter((h) => h.alias !== "*"), skipped };
}

function gen(hosts: H[], g: G) {
  const warn: string[] = [];
  const blocks: string[] = [];
  const aliases = new Set<string>();
  for (const h of hosts) {
    const alias = h.alias.trim();
    if (!alias) {
      if (h.hostName.trim()) warn.push("noAlias");
      continue;
    }
    if (aliases.has(alias)) warn.push("dupe");
    aliases.add(alias);
    const l = [`Host ${alias}`];
    if (h.hostName.trim()) l.push(`    HostName ${h.hostName.trim()}`);
    if (h.user.trim()) l.push(`    User ${h.user.trim()}`);
    if (h.port.trim() && h.port.trim() !== "22") l.push(`    Port ${h.port.trim()}`);
    if (h.identity.trim()) l.push(`    IdentityFile ${/\s/.test(h.identity.trim()) ? `"${h.identity.trim()}"` : h.identity.trim()}`);
    if (h.identitiesOnly) l.push("    IdentitiesOnly yes");
    if (h.proxyJump.trim()) {
      l.push(`    ProxyJump ${h.proxyJump.trim()}`);
      const first = h.proxyJump.trim().split(",")[0].replace(/^.*@/, "").replace(/:\d+$/, "");
      if (!hosts.some((x) => x.alias.trim() === first) && !first.includes(".")) warn.push("jump");
    }
    if (h.forwardAgent) {
      l.push("    ForwardAgent yes");
      warn.push("agent");
    }
    for (const f of h.localForward.split(/[\n;]/).map((x) => x.trim()).filter(Boolean)) l.push(`    LocalForward ${f}`);
    for (const x of h.extra.split("\n").map((y) => y.trim()).filter(Boolean)) l.push(`    ${x}`);
    if (h.port.trim() && !/^\d+$/.test(h.port.trim())) warn.push("port");
    blocks.push(l.join("\n"));
  }
  const glob: string[] = [];
  if (g.addKeys) glob.push("    AddKeysToAgent yes");
  if (g.keychain) glob.push("    IgnoreUnknown UseKeychain", "    UseKeychain yes");
  if (g.alive) glob.push("    ServerAliveInterval 60", "    ServerAliveCountMax 3");
  if (g.multiplex) glob.push("    ControlMaster auto", "    ControlPath ~/.ssh/sockets/%r@%h-%p", "    ControlPersist 10m");
  if (g.hashHosts) glob.push("    HashKnownHosts yes");
  if (g.strict) glob.push(`    StrictHostKeyChecking ${g.strict}`);
  // Host * goes last: ssh uses the first value it finds, so specific hosts must come first.
  if (glob.length) blocks.push(["Host *", ...glob].join("\n"));
  return { text: blocks.join("\n\n") + "\n", warn: [...new Set(warn)], multiplex: g.multiplex };
}

export default function SshConfigGenerator({ t, c }: ToolProps) {
  const [hosts, setHosts] = useState<H[]>(START);
  const [g, setG] = useState<G>({ addKeys: true, keychain: false, alive: true, multiplex: false, hashHosts: false, strict: "" });
  const [importText, setImportText] = useState("");
  const [msg, setMsg] = useState("");
  const out = useMemo(() => gen(hosts, g), [hosts, g]);
  const upG = (p: Partial<G>) => setG((x) => ({ ...x, ...p }));

  return (
    <GenLayout
      form={
        <>
          <Section title={t.hosts}>
            <Rows
              items={hosts}
              set={setHosts}
              make={newHost}
              addLabel={t.addHost}
              c={c}
              reorder
              render={(h, u) => (
                <div className="space-y-3">
                  <Grid>
                    <Txt label={t.alias} value={h.alias} set={(alias) => u({ alias })} placeholder="prod" hint={t.aliasHint} />
                    <Txt label={t.hostName} value={h.hostName} set={(hostName) => u({ hostName })} placeholder="203.0.113.10" />
                    <Txt label={t.user} value={h.user} set={(user) => u({ user })} placeholder="ubuntu" />
                    <Txt label={t.port} value={h.port} set={(port) => u({ port })} placeholder="22" />
                    <Txt label={t.identity} value={h.identity} set={(identity) => u({ identity })} placeholder="~/.ssh/id_ed25519" />
                    <Txt label={t.proxyJump} value={h.proxyJump} set={(proxyJump) => u({ proxyJump })} placeholder="bastion" />
                    <Txt label={t.localForward} value={h.localForward} set={(localForward) => u({ localForward })} placeholder="8080 localhost:80" hint={t.forwardHint} className="sm:col-span-2" />
                  </Grid>
                  <div className="flex flex-wrap gap-x-5">
                    <Check label={t.identitiesOnly} v={h.identitiesOnly} set={(identitiesOnly) => u({ identitiesOnly })} />
                    <Check label={t.forwardAgent} v={h.forwardAgent} set={(forwardAgent) => u({ forwardAgent })} />
                  </div>
                  <Area label={t.extra} value={h.extra} set={(extra) => u({ extra })} rows={2} placeholder="Compression yes" />
                </div>
              )}
            />
          </Section>
          <Section title={t.global}>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.addKeys} v={g.addKeys} set={(addKeys) => upG({ addKeys })} />
              <Check label={t.keychain} v={g.keychain} set={(keychain) => upG({ keychain })} />
              <Check label={t.alive} v={g.alive} set={(alive) => upG({ alive })} />
              <Check label={t.multiplex} v={g.multiplex} set={(multiplex) => upG({ multiplex })} />
              <Check label={t.hashHosts} v={g.hashHosts} set={(hashHosts) => upG({ hashHosts })} />
              <Check label={t.acceptNew} v={g.strict === "accept-new"} set={(b) => upG({ strict: b ? "accept-new" : "" })} />
            </div>
          </Section>
          <Section title={t.import}>
            <Area label={t.importLabel} value={importText} set={setImportText} rows={4} placeholder={"Host prod\n    HostName 203.0.113.10\n    User ubuntu"} />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!importText.trim()}
                onClick={() => {
                  const r = parse(importText);
                  setHosts(r.hosts);
                  setMsg(fmt(t.imported, { n: r.hosts.length }) + (r.skipped ? " " + fmt(t.skipped, { n: r.skipped }) : ""));
                }}
              >
                {t.load}
              </Button>
              {msg && <span className="text-xs text-text-secondary">{msg}</span>}
            </div>
          </Section>
        </>
      }
      code={<CodeOut value={out.text} c={c} label="~/.ssh/config" filename="config" rows={24} warnings={out.warn.map((w) => t[`w_${w}`])} note={out.multiplex ? t.multiplexNote : t.note} />}
    />
  );
}
