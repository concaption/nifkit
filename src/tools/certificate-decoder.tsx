"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { ErrorText, DownloadButton, fmt, type ToolProps } from "./kit";
import { anyToDer, pemBlocks, toPem } from "./_security-2/asn1";
import { fingerprints, keyLabel, nameGet, nameToString, parseCert, spkiPin, verifySig, type Cert } from "./_security-2/x509";
import { Mono, Rows, Section, TextFile, type Row } from "./_security-2/ui";
import { SAMPLE_CERT } from "./_security-2/samples";

type Extra = { sha1: string; sha256: string; pin: string; sig: boolean | null };

function load(text: string): Cert[] {
  const blocks = pemBlocks(text).filter((b) => /CERTIFICATE/.test(b.label) && !/REQUEST/.test(b.label));
  if (blocks.length) return blocks.map((b) => parseCert(b.der));
  return [parseCert(anyToDer(text))];
}

export default function CertificateDecoder({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [extras, setExtras] = useState<Extra[]>([]);
  const parsed = useMemo(() => {
    if (!text.trim()) return { certs: [] as Cert[], err: "" };
    try {
      return { certs: load(text), err: "" };
    } catch (e) {
      return { certs: [] as Cert[], err: `${t.parseError} ${e instanceof Error ? e.message : ""}` };
    }
  }, [text, t.parseError]);

  useEffect(() => {
    let live = true;
    const certs = parsed.certs;
    Promise.all(
      certs.map(async (cert, i) => {
        const fp = await fingerprints(cert.der);
        const pin = await spkiPin(cert.key.spki);
        const issuerCert = cert.selfIssued ? cert : certs[i + 1] && nameToString(certs[i + 1].subject) === nameToString(cert.issuer) ? certs[i + 1] : null;
        const sig = issuerCert ? await verifySig(cert.sigAlg, issuerCert.key, cert.tbs, cert.signature) : null;
        return { ...fp, pin, sig };
      }),
    ).then((x) => live && setExtras(x));
    return () => {
      live = false;
    };
  }, [parsed.certs]);

  const now = Date.now();
  return (
    <div className="space-y-4">
      <TextFile
        id="cert-in"
        label={t.input}
        value={text}
        set={setText}
        c={c}
        accept=".pem,.crt,.cer,.der,.cert,application/x-x509-ca-cert,application/pkix-cert"
        binaryLabel="CERTIFICATE"
        openLabel={t.open}
        placeholder={t.placeholder}
        sample={SAMPLE_CERT}
        sampleLabel={t.sample}
      />
      <ErrorText msg={parsed.err} />
      {parsed.certs.length > 1 && <p className="text-sm text-text-secondary">{fmt(t.chainCount, { n: parsed.certs.length })}</p>}
      {parsed.certs.map((cert, i) => {
        const x = extras[i];
        const expired = now > cert.notAfter.getTime();
        const early = now < cert.notBefore.getTime();
        const days = Math.floor((cert.notAfter.getTime() - now) / 86400000);
        const total = Math.round((cert.notAfter.getTime() - cert.notBefore.getTime()) / 86400000);
        const cn = nameGet(cert.subject, "CN") ?? nameToString(cert.subject);
        const rows: Row[] = [
          [t.subject, <Mono key="s">{nameToString(cert.subject)}</Mono>, nameToString(cert.subject)],
          [t.issuer, <Mono key="i">{nameToString(cert.issuer)}</Mono>, nameToString(cert.issuer)],
          [t.notBefore, cert.notBefore.toUTCString()],
          [t.notAfter, cert.notAfter.toUTCString()],
          [t.lifetime, fmt(t.daysN, { n: total })],
          [t.serial, <Mono key="se">{cert.serial}</Mono>, cert.serial],
          [t.version, `v${cert.version}`],
          [t.sigAlg, cert.sigAlg],
          [t.key, keyLabel(cert.key)],
        ];
        if (cert.key.exponent !== undefined) rows.push([t.exponent, String(cert.key.exponent)]);
        if (cert.key.modulus !== undefined) rows.push([t.modulus, <Mono key="m">{cert.key.modulus.toString(16).replace(/(..)/g, "$1:").slice(0, -1).toUpperCase()}</Mono>]);
        if (x) {
          rows.push([t.sha256, <Mono key="f2">{x.sha256}</Mono>, x.sha256]);
          rows.push([t.sha1, <Mono key="f1">{x.sha1}</Mono>, x.sha1]);
          rows.push([t.pin, <Mono key="p">{x.pin}</Mono>, x.pin]);
        }
        return (
          <Section
            key={i}
            title={
              <span dir="auto">
                {parsed.certs.length > 1 && <span className="me-2 text-text-tertiary">#{i + 1}</span>}
                {cn}
              </span>
            }
            aside={
              <div className="flex flex-wrap gap-1.5">
                {expired ? <Badge variant="error">{t.expired}</Badge> : early ? <Badge variant="warning">{t.notYet}</Badge> : <Badge variant={days < 30 ? "warning" : "success"}>{fmt(t.validDays, { n: days })}</Badge>}
                {cert.isCA && <Badge variant="info">{t.ca}</Badge>}
                {cert.selfIssued && <Badge>{t.selfSigned}</Badge>}
                {x?.sig === true && <Badge variant="success">{cert.selfIssued ? t.sigSelfOk : t.sigChainOk}</Badge>}
                {x?.sig === false && <Badge variant="error">{t.sigBad}</Badge>}
              </div>
            }
          >
            {cert.sans.length > 0 && (
              <div>
                <p className="label">{fmt(t.sans, { n: cert.sans.length })}</p>
                <div className="flex flex-wrap gap-1.5" dir="ltr">
                  {cert.sans.map((s) => (
                    <Badge key={s} variant="brand" className="font-mono">
                      {s}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            <Rows rows={rows} c={c} />
            {cert.extensions.length > 0 && (
              <div>
                <p className="label">{t.extensions}</p>
                <Rows
                  rows={cert.extensions.map((e) => [
                    <span key="n">
                      {e.name}
                      {e.critical && <Badge variant="warning" className="ms-1.5">{t.critical}</Badge>}
                      {e.name === e.oid ? null : <span className="block font-mono text-[11px] text-text-tertiary">{e.oid}</span>}
                    </span>,
                    <span key="v" dir="ltr" className="block whitespace-pre-wrap font-mono text-[13px]">
                      {e.lines.join("\n")}
                    </span>,
                  ])}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <DownloadButton data={toPem("CERTIFICATE", cert.der)} filename={`${cn.replace(/[^\w.-]+/g, "_") || "certificate"}.pem`} c={c} label={t.dlPem} />
              <DownloadButton data={new Blob([cert.der as BlobPart], { type: "application/pkix-cert" })} filename={`${cn.replace(/[^\w.-]+/g, "_") || "certificate"}.der`} c={c} label={t.dlDer} />
            </div>
          </Section>
        );
      })}
    </div>
  );
}
