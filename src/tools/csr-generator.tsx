"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Output, Panel, type ToolProps } from "./kit";
import { buildCsr, generateKey, type Hash, type KeyType, type Subject } from "./_security-2/csr";

const FIELDS: (keyof Subject)[] = ["CN", "O", "OU", "L", "ST", "C", "emailAddress"];

export default function CsrGenerator({ t, c }: ToolProps) {
  const [subject, setSubject] = useState<Subject>({ CN: "", O: "", OU: "", L: "", ST: "", C: "", emailAddress: "" });
  const [sanText, setSanText] = useState("");
  const [addCn, setAddCn] = useState(true);
  const [keyType, setKeyType] = useState<KeyType>("rsa2048");
  const [hash, setHash] = useState<Hash>("SHA-256");
  const [serverAuth, setServerAuth] = useState(true);
  const [clientAuth, setClientAuth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<{ csr: string; key: string } | null>(null);

  const cn = subject.CN?.trim() ?? "";
  const sans = [...new Set([...(addCn && cn && !cn.includes(" ") ? [cn] : []), ...sanText.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)])];
  const label = (k: keyof Subject) => t[`f_${k}`];

  async function run() {
    setErr("");
    if (!cn && !sans.length) return setErr(t.needCn);
    if (subject.C && !/^[A-Za-z]{2}$/.test(subject.C.trim())) return setErr(t.badCountry);
    setBusy(true);
    try {
      const keys = await generateKey(keyType);
      const r = await buildCsr({ subject: { ...subject, C: subject.C?.trim().toUpperCase() }, sans, keyType, hash, usage: { serverAuth, clientAuth }, keys });
      setOut({ csr: r.csrPem, key: r.keyPem });
    } catch (e) {
      setErr(keyType === "ed25519" ? t.noEd25519 : `${c.error}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  const fileBase = (cn || sans[0] || "request").replace(/^\*\./, "wildcard.").replace(/[^\w.-]+/g, "_");
  const subj = FIELDS.filter((k) => subject[k]?.trim())
    .map((k) => `/${k}=${subject[k]!.trim().replace(/\//g, "\\/")}`)
    .join("");
  const keyArg = keyType.startsWith("rsa") ? `-newkey rsa:${keyType.slice(3)}` : keyType === "ed25519" ? "-newkey ed25519" : `-newkey ec -pkeyopt ec_paramgen_curve:${keyType === "p256" ? "P-256" : "P-384"}`;
  const cmd = `openssl req -new ${keyArg} -nodes -keyout ${fileBase}.key -out ${fileBase}.csr${keyType === "ed25519" ? "" : ` -${hash.replace("-", "").toLowerCase()}`} -subj "${subj}"${sans.length ? ` -addext "subjectAltName=${sans.map((s) => (/^[\d.]+$|:/.test(s) ? `IP:${s}` : s.includes("@") ? `email:${s}` : `DNS:${s}`)).join(",")}"` : ""}`;

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FIELDS.map((k) => (
            <Input
              key={k}
              label={label(k)}
              value={subject[k] ?? ""}
              onChange={(e) => setSubject({ ...subject, [k]: e.target.value })}
              placeholder={t[`p_${k}`]}
              maxLength={k === "C" ? 2 : 64}
              dir="auto"
            />
          ))}
        </div>
        <div>
          <label className="label" htmlFor="csr-sans">
            {t.sans}
          </label>
          <textarea id="csr-sans" className="field min-h-20 resize-y font-mono text-[13px]" dir="ltr" value={sanText} onChange={(e) => setSanText(e.target.value)} placeholder={t.sansPh} spellCheck={false} />
          <p className="mt-1 text-xs text-text-tertiary">{t.sansHint}</p>
        </div>
      </Panel>
      <Controls>
        <Select
          label={t.keyType}
          value={keyType}
          onChange={(v) => setKeyType(v as KeyType)}
          containerClassName="w-48"
          options={[
            { value: "rsa2048", label: "RSA 2048" },
            { value: "rsa3072", label: "RSA 3072" },
            { value: "rsa4096", label: "RSA 4096" },
            { value: "p256", label: "ECDSA P-256" },
            { value: "p384", label: "ECDSA P-384" },
            { value: "ed25519", label: "Ed25519" },
          ]}
        />
        <Select
          label={t.hash}
          value={keyType === "ed25519" ? "SHA-512" : hash}
          onChange={(v) => setHash(v as Hash)}
          containerClassName="w-36"
          disabled={keyType === "ed25519"}
          options={["SHA-256", "SHA-384", "SHA-512"].map((v) => ({ value: v, label: v }))}
        />
        <Check label={t.addCn} v={addCn} set={setAddCn} />
        <Check label={t.serverAuth} v={serverAuth} set={setServerAuth} />
        <Check label={t.clientAuth} v={clientAuth} set={setClientAuth} />
        <Button onClick={run} isLoading={busy}>
          {t.generate}
        </Button>
      </Controls>
      <ErrorText msg={err} />
      {sans.length > 0 && (
        <p className="text-sm text-text-secondary">
          {t.sanList} <span dir="ltr" className="font-mono">{sans.join(", ")}</span>
        </p>
      )}
      {out && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Output value={out.csr} c={c} label={t.csr} filename={`${fileBase}.csr`} rows={14} />
          <div>
            <Output value={out.key} c={c} label={t.key} filename={`${fileBase}.key`} rows={14} />
            <p className="mt-1 text-xs text-semantic-warning">{t.keyWarn}</p>
          </div>
        </div>
      )}
      <Output value={cmd} c={c} label={t.openssl} rows={3} />
    </div>
  );
}
