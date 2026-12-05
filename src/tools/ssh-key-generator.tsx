"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { Panel, fmt, type ToolProps } from "./kit";
import { KeyFiles, KeyGenShell, useAutoGenerate, useKeyGen } from "./_developer-3/KeyGen";
import { KVList } from "./_developer-3/ui";
import type { KeyAlg } from "./_developer-3/keys";

export default function SshKeyGenerator({ t, c }: ToolProps) {
  const [alg, setAlg] = useState<KeyAlg>("ed25519");
  const [comment, setComment] = useState("");
  const [name, setName] = useState("");
  const g = useKeyGen();
  const k = g.key;
  useAutoGenerate(g, !g.ed && alg === "ed25519", () => g.run(alg, comment, { unsupported: t.noEd25519, failed: t.failed }));
  const edOk = g.ed;
  useEffect(() => {
    if (!edOk) setAlg((a) => (a === "ed25519" ? "rsa-4096" : a));
  }, [edOk]);
  const kind = k ? k.sshType : alg === "ed25519" ? "ssh-ed25519" : alg.startsWith("rsa") ? "ssh-rsa" : "ecdsa";
  const def = kind === "ssh-ed25519" ? "id_ed25519" : kind === "ssh-rsa" ? "id_rsa" : "id_ecdsa";
  const file = (name.trim() || def).replace(/[^\w.-]/g, "_");

  const setup = k
    ? [`mkdir -p ~/.ssh && chmod 700 ~/.ssh`, `mv ~/Downloads/${file} ~/Downloads/${file}.pub ~/.ssh/`, `chmod 600 ~/.ssh/${file}`, `chmod 644 ~/.ssh/${file}.pub`, `ssh-add ~/.ssh/${file}`, `ssh-keygen -p -f ~/.ssh/${file}   # ${t.addPassphrase}`].join("\n")
    : "";
  const sshConfig = k ? `Host github.com\n  HostName github.com\n  User git\n  IdentityFile ~/.ssh/${file}\n  IdentitiesOnly yes` : "";

  return (
    <KeyGenShell
      label={k ? t.regenerate : t.generate}
      busy={g.busy}
      err={g.err}
      staleHint={!!k && comment.trim() !== g.usedComment && t.commentStale}
      slowHint={alg.startsWith("rsa") ? t.slow : undefined}
      onGenerate={() => g.run(alg, comment, { unsupported: t.noEd25519, failed: t.failed })}
      controls={
        <>
          <Select
            label={t.keyType}
            value={alg}
            onChange={(v) => setAlg(v as KeyAlg)}
            containerClassName="w-full sm:w-64"
            options={[
              { value: "ed25519", label: g.ed ? t.ed25519 : `${t.ed25519} (${t.unavailable})`, disabled: !g.ed },
              { value: "rsa-4096", label: t.rsa4096 },
              { value: "rsa-3072", label: "RSA 3072" },
              { value: "ecdsa-p256", label: "ECDSA P-256" },
              { value: "ecdsa-p384", label: "ECDSA P-384" },
            ]}
          />
          <div className="min-w-48 flex-1">
            <Input label={t.comment} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="you@example.com" dir="ltr" />
          </div>
          <div className="w-full sm:w-48">
            <Input label={t.fileName} value={name} onChange={(e) => setName(e.target.value)} placeholder={def} dir="ltr" />
          </div>
        </>
      }
    >
      {k && (
        <>
          <KVList c={c} rows={[{ label: t.fingerprint, value: k.fingerprintSha256 }]} />
          <KeyFiles
            c={c}
            files={[
              { label: fmt(t.privFile, { file }), value: k.opensshPrivate, filename: file },
              { label: fmt(t.pubFile, { file: `${file}.pub` }), value: k.opensshPublic, filename: `${file}.pub`, rows: 5 },
            ]}
          />
          <Panel className="space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">{t.installTitle}</h2>
            <CodeBlock code={setup} label="bash" />
            <h3 className="text-sm font-semibold text-text-primary">{t.githubTitle}</h3>
            <ol className="list-decimal space-y-1 ps-5 text-sm text-text-secondary">
              <li>{t.gh1}</li>
              <li>{t.gh2}</li>
              <li>{t.gh3}</li>
            </ol>
            <CodeBlock code={`ssh -T git@github.com`} label="bash" />
            <h3 className="text-sm font-semibold text-text-primary">{t.configTitle}</h3>
            <CodeBlock code={sshConfig} label="~/.ssh/config" />
            <h3 className="text-sm font-semibold text-text-primary">{t.serverTitle}</h3>
            <CodeBlock code={`ssh-copy-id -i ~/.ssh/${file}.pub user@server\n# ${t.orManually}\necho '${k.opensshPublic}' >> ~/.ssh/authorized_keys`} label="bash" />
          </Panel>
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </KeyGenShell>
  );
}
