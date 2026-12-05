"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Controls, ErrorText, FileResult, Segmented, type ToolProps } from "./kit";
import { pemBlocks } from "./_security-2/asn1";
import { keyLabel, nameGet, nameToString, parseCert } from "./_security-2/x509";
import { buildPfx, jwkOfPkcs8, jwkOfSpki, toPkcs8 } from "./_security-2/pkcs12";
import { Rows, TextFile } from "./_security-2/ui";

export default function PemToPkcs12({ t, c }: ToolProps) {
  const [certText, setCertText] = useState("");
  const [keyText, setKeyText] = useState("");
  const [chainText, setChainText] = useState("");
  const [keyPass, setKeyPass] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [name, setName] = useState("");
  const [ext, setExt] = useState<"p12" | "pfx">("p12");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<{ blob: Blob; name: string; rows: [string, string][] } | null>(null);
  const keyEncrypted = /ENCRYPTED PRIVATE KEY/.test(keyText);

  async function run() {
    setErr("");
    setOut(null);
    const certBlocks = [...pemBlocks(certText), ...pemBlocks(chainText)].filter((b) => b.label === "CERTIFICATE" || b.label === "TRUSTED CERTIFICATE");
    if (!certBlocks.length) return setErr(t.needCert);
    if (!pass) return setErr(t.needPass);
    if (pass !== pass2) return setErr(t.passMismatch);
    setBusy(true);
    try {
      const certs = certBlocks.map((b) => parseCert(b.der));
      let pkcs8: Uint8Array;
      try {
        pkcs8 = await toPkcs8(keyText, keyPass);
      } catch (e) {
        const code = e instanceof Error ? e.message : "";
        throw new Error(code === "BAD_KEY_PASSWORD" ? t.badKeyPass : code === "ENCRYPTED_UNSUPPORTED" || code === "LEGACY_ENCRYPTED" ? t.encUnsupported : t.needKey);
      }
      // Does the key belong to the first certificate?
      const [a, b] = await Promise.all([jwkOfPkcs8(pkcs8), jwkOfSpki(certs[0].key.spki, certs[0].key.algorithm, certs[0].key.curve)]);
      let match = t.matchUnknown;
      if (a && b) {
        const same = (a.n && a.n === b.n) || (a.x && a.x === b.x && a.y === b.y);
        if (!same) throw new Error(t.mismatch);
        match = t.matchYes;
      }
      const der = await buildPfx({ keyPkcs8: pkcs8, certs: certs.map((x) => x.der), password: pass, friendlyName: name.trim() || undefined });
      const cn = nameGet(certs[0].subject, "CN") ?? "certificate";
      setOut({
        blob: new Blob([der as BlobPart], { type: "application/x-pkcs12" }),
        name: `${cn.replace(/^\*\./, "wildcard.").replace(/[^\w.-]+/g, "_")}.${ext}`,
        rows: [
          [t.leaf, nameToString(certs[0].subject)],
          [t.keyType, keyLabel(certs[0].key)],
          [t.keyMatch, match],
          [t.chainCerts, String(certs.length - 1)],
          [t.encryption, "AES-256-CBC, PBKDF2-HMAC-SHA256 (2048), MAC HMAC-SHA256"],
        ],
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <TextFile id="p12-cert" label={t.cert} value={certText} set={setCertText} c={c} accept=".pem,.crt,.cer,.der" binaryLabel="CERTIFICATE" openLabel={t.open} placeholder="-----BEGIN CERTIFICATE-----" />
        <TextFile id="p12-key" label={t.key} value={keyText} set={setKeyText} c={c} accept=".key,.pem" binaryLabel="PRIVATE KEY" openLabel={t.open} placeholder="-----BEGIN PRIVATE KEY-----" />
      </div>
      <TextFile id="p12-chain" label={t.chain} value={chainText} set={setChainText} c={c} accept=".pem,.crt,.cer,.ca-bundle" binaryLabel="CERTIFICATE" openLabel={t.open} placeholder={t.chainPh} rows={5} />
      <Controls>
        {keyEncrypted && (
          <div className="w-56">
            <Input label={t.keyPass} type="password" value={keyPass} onChange={(e) => setKeyPass(e.target.value)} autoComplete="off" />
          </div>
        )}
        <div className="w-56">
          <Input label={t.pass} type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" />
        </div>
        <div className="w-56">
          <Input label={t.pass2} type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
        </div>
        <div className="w-56">
          <Input label={t.friendly} value={name} onChange={(e) => setName(e.target.value)} placeholder={t.friendlyPh} dir="auto" />
        </div>
        <Segmented label={t.ext} showLabel value={ext} onChange={setExt} options={[{ value: "p12", label: ".p12" }, { value: "pfx", label: ".pfx" }]} />
        <Button onClick={run} isLoading={busy}>
          {t.create}
        </Button>
      </Controls>
      <ErrorText msg={err} />
      {out && (
        <div className="space-y-3">
          <FileResult c={c} blob={out.blob} filename={out.name} />
          <Rows rows={out.rows} />
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
