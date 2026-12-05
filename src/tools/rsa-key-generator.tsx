"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Field, Segmented, type ToolProps } from "./kit";
import { KeyFiles, KeyGenShell, useAutoGenerate, useKeyGen, type KeyFile } from "./_developer-3/KeyGen";
import { KVList } from "./_developer-3/ui";
import type { KeyAlg } from "./_developer-3/keys";

type Size = "2048" | "3072" | "4096";
type Std = "pkcs8" | "pkcs1" | "openssh" | "jwk";

export default function RsaKeyGenerator({ t, c }: ToolProps) {
  const [size, setSize] = useState<Size>("2048");
  const [std, setStd] = useState<Std>("pkcs8");
  const [comment, setComment] = useState("");
  const g = useKeyGen();
  const k = g.key;
  useAutoGenerate(g, false, () => g.run(`rsa-${size}` as KeyAlg, comment, { unsupported: t.failed, failed: t.failed }));

  const files: KeyFile[] = !k
    ? []
    : std === "pkcs8"
      ? [
          { label: t.privPkcs8, value: k.pkcs8Pem, filename: "private.pem" },
          { label: t.pubSpki, value: k.spkiPem, filename: "public.pem" },
        ]
      : std === "pkcs1"
        ? [
            { label: t.privPkcs1, value: k.pkcs1PrivatePem ?? "", filename: "private-rsa.pem" },
            { label: t.pubPkcs1, value: k.pkcs1PublicPem ?? "", filename: "public-rsa.pem" },
          ]
        : std === "openssh"
          ? [
              { label: t.privOpenssh, value: k.opensshPrivate, filename: "id_rsa" },
              { label: t.pubOpenssh, value: k.opensshPublic, filename: "id_rsa.pub", rows: 6 },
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
      staleHint={!!k && std === "openssh" && comment.trim() !== g.usedComment && t.commentStale}
      slowHint={t.slow}
      onGenerate={() => g.run(`rsa-${size}` as KeyAlg, comment, { unsupported: t.failed, failed: t.failed })}
      controls={
        <>
          <Field label={t.size}>
            <Segmented
              value={size}
              onChange={setSize}
              label={t.size}
              options={[
                { value: "2048", label: "2048" },
                { value: "3072", label: "3072" },
                { value: "4096", label: "4096" },
              ]}
            />
          </Field>
          {std === "openssh" && (
            <div className="min-w-48 flex-1">
              <Input label={t.comment} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="you@example.com" dir="ltr" />
            </div>
          )}
        </>
      }
    >
      {k && (
        <>
          <Field label={t.format}>
            <Segmented
              value={std}
              onChange={setStd}
              label={t.format}
              options={[
                { value: "pkcs8", label: "PKCS#8 / SPKI" },
                { value: "pkcs1", label: "PKCS#1" },
                { value: "openssh", label: "OpenSSH" },
                { value: "jwk", label: "JWK" },
              ]}
            />
          </Field>
          <p className="text-sm text-text-secondary">{t[`h_${std}`]}</p>
          <KeyFiles files={files} c={c} />
          <KVList
            c={c}
            rows={[
              { label: t.bits, value: String(k.bits) },
              { label: t.exponent, value: "65537 (0x10001)" },
              { label: t.fingerprint, value: k.fingerprintSha256 },
            ]}
          />
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </KeyGenShell>
  );
}
