"use client";
import { useState } from "react";
import { KeyRound } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, DownloadButton, ErrorText, Field, MoreOptions, Output, Panel, fmt, type ToolProps } from "./kit";
import { bytesToB64, pem, pkcs8ToPkcs1, quotedTxt, splitTxt, zoneLine } from "./_outreach/records";
import { RecordBox } from "./_outreach/ui";

type Keys = { pub: string; privPem: string; privPkcs1: string; pubPem: string; bits: number };

export default function DkimKeyGenerator({ t, c }: ToolProps) {
  const [domain, setDomain] = useState("example.com");
  const [selector, setSelector] = useState(() => `s${new Date().toISOString().slice(0, 7).replace("-", "")}`);
  const [bits, setBits] = useState("2048");
  const [testing, setTesting] = useState(false);
  const [strictSub, setStrictSub] = useState(false);
  const [pkcs1, setPkcs1] = useState(false);
  const [keys, setKeys] = useState<Keys | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const d = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") || "example.com";
  const sel = selector.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "") || "default";

  async function generate() {
    setBusy(true);
    setErr(null);
    try {
      const pair = await crypto.subtle.generateKey(
        { name: "RSASSA-PKCS1-v1_5", modulusLength: Number(bits), publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
        true,
        ["sign", "verify"],
      );
      const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
      const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
      setKeys({
        pub: bytesToB64(spki),
        pubPem: pem("PUBLIC KEY", spki),
        privPem: pem("PRIVATE KEY", pkcs8),
        privPkcs1: pem("RSA PRIVATE KEY", pkcs8ToPkcs1(pkcs8)),
        bits: Number(bits),
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const flags = [testing && "y", strictSub && "s"].filter(Boolean).join(":");
  const value = keys ? `v=DKIM1; k=rsa;${flags ? ` t=${flags};` : ""} p=${keys.pub}` : "";
  const host = `${sel}._domainkey.${d}`;
  const priv = keys ? (pkcs1 ? keys.privPkcs1 : keys.privPem) : "";
  const chunks = value ? splitTxt(value) : [];

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.domain} className="w-full sm:w-56">
          <Input value={domain} onChange={(e) => setDomain(e.target.value)} dir="ltr" aria-label={t.domain} />
        </Field>
        <Field label={t.selector} className="w-full sm:w-44" hint={t.selectorHint}>
          <Input value={selector} onChange={(e) => setSelector(e.target.value)} dir="ltr" aria-label={t.selector} />
        </Field>
        <div className="w-full sm:w-44">
          <Select
            label={t.size}
            value={bits}
            onChange={setBits}
            options={[
              { value: "2048", label: t.b2048 },
              { value: "1024", label: t.b1024 },
            ]}
          />
        </div>
        <Button type="button" onClick={generate} isLoading={busy} className="gap-1.5">
          <KeyRound size={16} aria-hidden="true" />
          {keys ? t.regenerate : c.generate}
        </Button>
        <MoreOptions c={c} className="w-full">
          <Check v={testing} set={setTesting} label={t.testing} />
          <Check v={strictSub} set={setStrictSub} label={t.strictSub} />
          <Check v={pkcs1} set={setPkcs1} label={t.pkcs1} />
        </MoreOptions>
      </Controls>
      <ErrorText msg={err} />
      <p className="text-xs text-text-tertiary">{t.local}</p>

      {keys && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <RecordBox c={c} type="TXT" host={host} value={value} hostLabel={t.host} valueLabel={t.value} note={fmt(t.length, { n: value.length, k: chunks.length })} />
            <RecordBox c={c} type="TXT" host={`${host}.`} value={quotedTxt(value)} hostLabel={t.host} valueLabel={t.split} note={t.splitNote} />
          </div>
          <Panel className="space-y-4">
            <Output label={fmt(t.privateKey, { bits: keys.bits })} value={priv} c={c} rows={8} filename={`${sel}.${d}.private.pem`} />
            <p className="text-xs text-semantic-warning">{t.keepSecret}</p>
            <Output label={t.publicKey} value={keys.pubPem} c={c} rows={5} filename={`${sel}.${d}.public.pem`} />
            <div className="flex flex-wrap gap-2">
              <DownloadButton data={zoneLine(host, value)} filename={`${sel}._domainkey.${d}.zone.txt`} c={c} label={t.zoneFile} />
            </div>
          </Panel>
          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.nextTitle}</h3>
            <ol className="list-decimal space-y-1 ps-5 text-sm text-text-secondary">
              <li>{t.next1}</li>
              <li>{t.next2}</li>
              <li>{t.next3}</li>
              <li>{t.next4}</li>
            </ol>
          </Panel>
        </>
      )}
    </div>
  );
}
