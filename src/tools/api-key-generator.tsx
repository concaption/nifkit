"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle, Refresh, XCircle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Field, MoreOptions, Output, PresetCards, Presets, Segmented, Stat, Stats, fmt, usePresets, useUrlState, type ToolProps } from "./kit";
import { ALPHABETS, checksum, digestHex, entropyBits, randomString, uniqueChars, verifyChecksum } from "./_tk-dev-security/keys";

type Charset = keyof typeof ALPHABETS | "custom";
type Format = "list" | "env" | "json" | "csv";
const CHARSETS: Charset[] = ["base62", "hex", "base64url", "alnumLower", "base32", "custom"];

function group(s: string, every: number, sep: string) {
  if (!every || every < 1 || !sep) return s;
  const parts: string[] = [];
  for (let i = 0; i < s.length; i += every) parts.push(s.slice(i, i + every));
  return parts.join(sep);
}

export default function ApiKeyGenerator({ t, c }: ToolProps) {
  const [prefix, setPrefix] = useState("sk_live_");
  const [charset, setCharset] = useState<Charset>("base62");
  const [custom, setCustom] = useState("ABCDEFGHJKLMNPQRSTUVWXYZ23456789");
  const [length, setLength] = useState<number | null>(32);
  const [withSum, setWithSum] = useState(false);
  const [every, setEvery] = useState<number | null>(0);
  const [sep, setSep] = useState("-");
  const [count, setCount] = useState<number | null>(5);
  const [format, setFormat] = useState<Format>("list");
  const [envName, setEnvName] = useState("API_KEY");
  const [withHash, setWithHash] = useState(false);
  const [keys, setKeys] = useState<string[]>([]);
  const [hashes, setHashes] = useState<string[]>([]);
  const [check, setCheck] = useState("");

  const presets = usePresets<{ prefix: string; charset: Charset; length: number | null; withSum: boolean; every: number | null }>(
    [
      { id: "stripe", label: t.pStripe, hint: t.pStripeHint, values: { prefix: "sk_live_", charset: "base62", length: 32, withSum: false, every: 0 } },
      { id: "github", label: t.pGithub, hint: t.pGithubHint, values: { prefix: "ghp_", charset: "base62", length: 30, withSum: true, every: 0 } },
      { id: "hex", label: t.pHex, hint: t.pHexHint, values: { prefix: "", charset: "hex", length: 64, withSum: false, every: 0 } },
      { id: "license", label: t.pLicense, hint: t.pLicenseHint, values: { prefix: "", charset: "base32", length: 20, withSum: false, every: 5 } },
      { id: "url", label: t.pUrl, hint: t.pUrlHint, values: { prefix: "", charset: "base64url", length: 43, withSum: false, every: 0 } },
    ],
    { prefix: [prefix, setPrefix], charset: [charset, setCharset], length: [length, setLength], withSum: [withSum, setWithSum], every: [every, setEvery] },
  );

  useUrlState({
    prefix: { value: prefix, default: "sk_live_", set: setPrefix, maxLen: 40 },
    cs: { value: charset, default: "base62", set: (v: string) => CHARSETS.includes(v as Charset) && setCharset(v as Charset) },
    len: { value: length ?? 32, default: 32, set: (v: number) => setLength(Math.max(4, Math.min(256, Math.round(v)))) },
    sum: { value: withSum, default: false, set: setWithSum },
    n: { value: count ?? 5, default: 5, set: (v: number) => setCount(Math.max(1, Math.min(1000, Math.round(v)))) },
    out: { value: format, default: "list", set: (v: string) => ["list", "env", "json", "csv"].includes(v) && setFormat(v as Format) },
  });

  const alphabet = charset === "custom" ? uniqueChars(custom) : ALPHABETS[charset];
  const L = Math.max(4, Math.min(256, length ?? 32));
  const N = Math.max(1, Math.min(1000, count ?? 1));
  const bad = Array.from(alphabet).length < 2 ? t.customTooShort : Array.from(alphabet).length > 256 ? t.customTooLong : "";

  const generate = useCallback(() => {
    if (bad) return setKeys([]);
    setKeys(
      Array.from({ length: N }, () => {
        const body = randomString(alphabet, L);
        return prefix + group(body + (withSum ? checksum(body) : ""), every ?? 0, sep);
      }),
    );
  }, [alphabet, L, N, prefix, withSum, every, sep, bad]);
  useEffect(() => generate(), [generate]);

  useEffect(() => {
    if (!withHash) return setHashes([]);
    let live = true;
    Promise.all(keys.map((k) => digestHex("SHA-256", k))).then((h) => live && setHashes(h));
    return () => {
      live = false;
    };
  }, [keys, withHash]);

  const output = useMemo(() => {
    const name = envName.trim().replace(/[^A-Za-z0-9_]/g, "_") || "API_KEY";
    const h = (i: number) => (withHash ? hashes[i] ?? "" : "");
    if (format === "env") return keys.map((k, i) => `${name}${N > 1 ? `_${i + 1}` : ""}=${k}`).join("\n");
    if (format === "json") return JSON.stringify(withHash ? keys.map((k, i) => ({ key: k, sha256: h(i) })) : keys, null, 2);
    if (format === "csv") return (withHash ? ["key,sha256", ...keys.map((k, i) => `${k},${h(i)}`)] : ["key", ...keys]).join("\n");
    return keys.map((k, i) => (withHash ? `${k}  ${h(i)}` : k)).join("\n");
  }, [keys, hashes, format, envName, withHash, N]);

  const bits = entropyBits(Array.from(alphabet).length, L);
  const total = keys[0]?.length ?? 0;
  const ext = format === "json" ? "json" : format === "csv" ? "csv" : format === "env" ? "env" : "txt";
  const checkBody = check.trim().slice(prefix && check.trim().startsWith(prefix) ? prefix.length : 0);
  const checkClean = sep ? checkBody.split(sep).join("") : checkBody;

  return (
    <div className="space-y-4">
      <Controls>
        <Presets ctl={presets} c={c} className="basis-full" />
        <div className="w-full sm:w-44"><Input label={t.prefix} value={prefix} onChange={(e) => setPrefix(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} placeholder="sk_live_" /></div>
        <Select label={t.charset} value={charset} onChange={(v) => setCharset(v as Charset)} containerClassName="w-full sm:w-56" options={CHARSETS.map((x) => ({ value: x, label: t[`cs_${x}`] }))} />
        <NumberField label={t.length} value={length} onChange={setLength} min={4} max={256} suffix={t.chars} className="w-36" />
        <NumberField label={t.count} value={count} onChange={setCount} min={1} max={1000} className="w-28" />
        <Button type="button" variant="primary" className="gap-1.5 self-end" onClick={generate} disabled={!!bad}>
          <Refresh size={16} aria-hidden="true" />
          {t.regenerate}
        </Button>
        {charset === "custom" && (
          <div className="basis-full">
            <Input label={t.customChars} value={custom} onChange={(e) => setCustom(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} error={bad || undefined} />
          </div>
        )}
        <div className="basis-full">
          <MoreOptions c={c}>
            <div className="flex flex-wrap items-end gap-4 pt-2">
              <Check label={t.checksum} v={withSum} set={setWithSum} />
              <NumberField label={t.groupEvery} value={every} onChange={setEvery} min={0} max={32} className="w-36" hint={t.groupHint} />
              <div className="w-24"><Input label={t.separator} value={sep} onChange={(e) => setSep(e.target.value.slice(0, 3))} dir="ltr" className="font-mono" /></div>
              <Check label={t.hash} v={withHash} set={setWithHash} />
            </div>
            <p className="mt-2 text-xs text-text-tertiary">{t.checksumHint}</p>
          </MoreOptions>
        </div>
      </Controls>

      <Stats>
        <Stat label={t.entropy} value={`${Math.floor(bits)} ${t.bits}`} hint={bits < 128 ? t.weak : t.strong} live />
        <Stat label={t.keyLength} value={`${total} ${t.chars}`} />
        <Stat label={t.alphabetSize} value={Array.from(alphabet).length} />
      </Stats>

      <div className="space-y-2">
        <Field label={t.output}>
          <Segmented
            value={format}
            onChange={setFormat}
            label={t.output}
            options={[
              { value: "list", label: t.fmtList },
              { value: "env", label: ".env" },
              { value: "json", label: "JSON" },
              { value: "csv", label: "CSV" },
            ]}
          />
        </Field>
        {format === "env" && <div className="w-full sm:w-64"><Input label={t.envName} value={envName} onChange={(e) => setEnvName(e.target.value)} dir="ltr" className="font-mono" /></div>}
        <Output value={output} c={c} label={fmt(t.keysN, { n: keys.length })} filename={`api-keys.${ext}`} rows={Math.min(12, Math.max(4, keys.length + 1))} />
        {withHash && <p className="text-xs text-text-tertiary">{t.hashHint}</p>}
      </div>

      <div className="panel space-y-2">
        <Input label={t.checkLabel} value={check} onChange={(e) => setCheck(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} placeholder={keys[0] ?? ""} />
        <p className="text-xs text-text-tertiary">{t.checkHint}</p>
        {check.trim() && (
          <p className="flex items-center gap-1.5 text-sm" aria-live="polite">
            {verifyChecksum(checkClean) ? (
              <>
                <CheckCircle size={16} className="text-semantic-success" aria-hidden="true" />
                {t.checkOk}
              </>
            ) : (
              <>
                <XCircle size={16} className="text-semantic-error" aria-hidden="true" />
                {t.checkBad}
              </>
            )}
          </p>
        )}
      </div>

      <PresetCards ctl={presets} c={c} />
    </div>
  );
}
