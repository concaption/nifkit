"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Field, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { KeyFiles, KeyGenShell, useAutoGenerate, useKeyGen, type KeyFile } from "./_developer-3/KeyGen";
import { KVList } from "./_developer-3/ui";
import type { KeyAlg } from "./_developer-3/keys";

type Fmt = "openssh" | "pem" | "jwk";

export default function KeyPairGenerator({ t, c }: ToolProps) {
  const [alg, setAlg] = useState<KeyAlg>("ed25519");
  const [comment, setComment] = useState("");
  const [fmt, setFmt] = useState<Fmt>("openssh");
  const g = useKeyGen();
  const k = g.key;
  useAutoGenerate(g, !g.ed && alg === "ed25519", () => g.run(alg, comment, { unsupported: t.noEd25519, failed: t.failed }));
  const edOk = g.ed;
  useEffect(() => {
    if (!edOk) setAlg((a) => (a === "ed25519" ? "ecdsa-p256" : a));
  }, [edOk]);

  const base = k ? (k.sshType === "ssh-ed25519" ? "id_ed25519" : k.sshType === "ssh-rsa" ? "id_rsa" : "id_ecdsa") : "key";
  const files: KeyFile[] = !k
    ? []
    : fmt === "openssh"
      ? [
          { label: t.privOpenssh, value: k.opensshPrivate, filename: base },
          { label: t.pubOpenssh, value: k.opensshPublic, filename: `${base}.pub`, rows: 5 },
        ]
      : fmt === "pem"
        ? [
            { label: t.privPkcs8, value: k.pkcs8Pem, filename: "private.pem" },
            { label: t.pubSpki, value: k.spkiPem, filename: "public.pem" },
            ...(k.pkcs1PrivatePem ? [{ label: t.privPkcs1, value: k.pkcs1PrivatePem, filename: "private-rsa.pem" }] : []),
            ...(k.pkcs1PublicPem ? [{ label: t.pubPkcs1, value: k.pkcs1PublicPem, filename: "public-rsa.pem" }] : []),
          ]
        : [
            { label: t.privJwk, value: k.jwkPrivate, filename: "private.jwk.json" },
            { label: t.pubJwk, value: k.jwkPublic, filename: "public.jwk.json" },
          ];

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
            label={t.algorithm}
            value={alg}
            onChange={(v) => setAlg(v as KeyAlg)}
            containerClassName="w-full sm:w-72"
            options={[
              { value: "ed25519", label: g.ed ? t.a_ed25519 : `${t.a_ed25519} (${t.unavailable})`, disabled: !g.ed },
              { value: "ecdsa-p256", label: "ECDSA P-256" },
              { value: "ecdsa-p384", label: "ECDSA P-384" },
              { value: "ecdsa-p521", label: "ECDSA P-521" },
              { value: "rsa-2048", label: "RSA 2048" },
              { value: "rsa-3072", label: "RSA 3072" },
              { value: "rsa-4096", label: "RSA 4096" },
            ]}
          />
          <div className="min-w-48 flex-1">
            <Input label={t.comment} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="you@example.com" dir="ltr" />
          </div>
        </>
      }
    >
      {k && (
        <>
          <Stats>
            <Stat label={t.type} value={<span className="font-mono text-base">{k.sshType}</span>} />
            <Stat label={t.size} value={`${k.bits} ${t.bits}`} />
          </Stats>
          <KVList
            c={c}
            rows={[
              { label: t.fpSha, value: k.fingerprintSha256 },
              { label: t.fpMd5, value: k.fingerprintMd5 },
            ]}
          />
          <Field label={t.format}>
            <Segmented
              value={fmt}
              onChange={setFmt}
              label={t.format}
              options={[
                { value: "openssh", label: "OpenSSH" },
                { value: "pem", label: "PEM" },
                { value: "jwk", label: "JWK" },
              ]}
            />
          </Field>
          <KeyFiles files={files} c={c} />
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </KeyGenShell>
  );
}
