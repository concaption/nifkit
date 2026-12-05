"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { ErrorText, fmt, type ToolProps } from "./kit";
import { anyToDer, digest, hex } from "./_security-2/asn1";
import { keyLabel, nameGet, nameToString, parseCsr, spkiPin, verifySig, type Csr } from "./_security-2/x509";
import { Mono, Rows, Section, TextFile, type Row } from "./_security-2/ui";
import { SAMPLE_CSR } from "./_security-2/samples";

export default function CsrDecoder({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [sig, setSig] = useState<boolean | null>(null);
  const [pin, setPin] = useState("");
  const [keyHash, setKeyHash] = useState("");
  const parsed = useMemo(() => {
    if (!text.trim()) return { csr: null as Csr | null, err: "" };
    try {
      return { csr: parseCsr(anyToDer(text, /REQUEST/)), err: "" };
    } catch (e) {
      return { csr: null, err: `${t.parseError} ${e instanceof Error ? e.message : ""}` };
    }
  }, [text, t.parseError]);
  const csr = parsed.csr;

  useEffect(() => {
    let live = true;
    setSig(null);
    if (!csr) return;
    verifySig(csr.sigAlg, csr.key, csr.tbs, csr.signature).then((v) => live && setSig(v));
    spkiPin(csr.key.spki).then((p) => live && setPin(p));
    digest("SHA-256", csr.key.spki).then((d) => live && setKeyHash(hex(d, ":").toUpperCase()));
    return () => {
      live = false;
    };
  }, [csr]);

  const warnings: string[] = [];
  if (csr) {
    if (csr.key.algorithm === "RSA" && csr.key.bits < 2048) warnings.push(fmt(t.warnRsa, { n: csr.key.bits }));
    if (/SHA-1|MD5/.test(csr.sigAlg)) warnings.push(t.warnHash);
    if (!csr.sans.length) warnings.push(t.warnNoSan);
    if (!nameGet(csr.subject, "CN") && !csr.sans.length) warnings.push(t.warnNoCn);
  }
  const rows: Row[] = csr
    ? [
        [t.subject, <Mono key="s">{nameToString(csr.subject) || "-"}</Mono>, nameToString(csr.subject)],
        ...csr.subject.map((a): Row => [<span key="k" className="ps-3 text-text-tertiary">{a.type}</span>, <span key="v" dir="auto">{a.value}</span>]),
        [t.key, keyLabel(csr.key)],
        ...(csr.key.exponent !== undefined ? [[t.exponent, String(csr.key.exponent)] as Row] : []),
        [t.sigAlg, csr.sigAlg],
        [t.version, String(csr.version)],
        [t.keySha, <Mono key="kh">{keyHash}</Mono>, keyHash],
        [t.pin, <Mono key="p">{pin}</Mono>, pin],
        ...csr.attributes.map((a): Row => [a.name, a.value]),
      ]
    : [];
  return (
    <div className="space-y-4">
      <TextFile id="csr-in" label={t.input} value={text} set={setText} c={c} accept=".csr,.pem,.req,.der,.p10" binaryLabel="CERTIFICATE REQUEST" openLabel={t.open} placeholder={t.placeholder} sample={SAMPLE_CSR} sampleLabel={t.sample} />
      <ErrorText msg={parsed.err} />
      {csr && (
        <Section
          title={<span dir="auto">{nameGet(csr.subject, "CN") ?? t.request}</span>}
          aside={sig === true ? <Badge variant="success">{t.sigOk}</Badge> : sig === false ? <Badge variant="error">{t.sigBad}</Badge> : <Badge>{t.sigUnknown}</Badge>}
        >
          {warnings.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-semantic-warning-muted px-3 py-2 text-sm text-semantic-warning-muted-foreground">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {csr.sans.length > 0 && (
            <div>
              <p className="label">{fmt(t.sans, { n: csr.sans.length })}</p>
              <div className="flex flex-wrap gap-1.5" dir="ltr">
                {csr.sans.map((s) => (
                  <Badge key={s} variant="brand" className="font-mono">
                    {s}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          <Rows rows={rows} c={c} />
          {csr.extensions.length > 0 && (
            <div>
              <p className="label">{t.extensions}</p>
              <Rows
                rows={csr.extensions.map((e) => [
                  <span key="n">
                    {e.name}
                    {e.critical && <Badge variant="warning" className="ms-1.5">{t.critical}</Badge>}
                  </span>,
                  <span key="v" dir="ltr" className="block whitespace-pre-wrap font-mono text-[13px]">
                    {e.lines.join("\n")}
                  </span>,
                ])}
              />
            </div>
          )}
        </Section>
      )}
    </div>
  );
}
