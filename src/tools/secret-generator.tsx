"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Refresh } from "@/components/icons";
import { Check, Controls, Field, Output, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { KVList } from "./_developer-3/ui";
import { randomBytes, toB64, toB64Url, toBase32, toHex } from "./_developer-3/bytes";

type Format = "hex" | "base64" | "base64url" | "base32";

const ENCODE: Record<Format, (b: Uint8Array) => string> = {
  hex: toHex,
  base64: toB64,
  base64url: toB64Url,
  base32: toBase32,
};

const USES: [string, number, Format][] = [
  ["JWT_SECRET", 256, "base64url"],
  ["SESSION_SECRET", 256, "hex"],
  ["NEXTAUTH_SECRET", 256, "base64"],
  ["APP_KEY", 256, "base64"],
  ["SECRET_KEY", 384, "base64url"],
  ["ENCRYPTION_KEY", 256, "hex"],
  ["WEBHOOK_SECRET", 256, "hex"],
  ["API_KEY", 192, "base64url"],
];

export default function SecretGenerator({ t, c }: ToolProps) {
  const [bits, setBits] = useState("256");
  const [format, setFormat] = useState<Format>("hex");
  const [count, setCount] = useState<number | null>(1);
  const [envName, setEnvName] = useState("");
  const [upper, setUpper] = useState(false);
  const [keys, setKeys] = useState<Uint8Array[]>([]);

  const bytes = Math.max(1, +bits / 8);
  const n = Math.max(1, Math.min(count ?? 1, 500));
  const generate = useCallback(() => setKeys(Array.from({ length: n }, () => randomBytes(bytes))), [n, bytes]);
  useEffect(() => {
    generate();
  }, [generate]);

  const enc = (b: Uint8Array) => {
    const s = ENCODE[format](b);
    return format === "hex" && upper ? s.toUpperCase() : s;
  };
  const values = keys.map(enc);
  const name = envName.trim().replace(/[^A-Za-z0-9_]/g, "_");
  const out = values.map((v, i) => (name ? `${name}${n > 1 ? `_${i + 1}` : ""}=${v}` : v)).join("\n");
  const first = keys[0];

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.strength}
          value={bits}
          onChange={setBits}
          containerClassName="w-full sm:w-56"
          options={["128", "192", "256", "384", "512", "1024"].map((b) => ({ value: b, label: `${b} ${t.bits} (${+b / 8} ${t.bytes})` }))}
        />
        <Field label={t.format}>
          <Segmented
            value={format}
            onChange={setFormat}
            label={t.format}
            options={[
              { value: "hex", label: "Hex" },
              { value: "base64", label: "Base64" },
              { value: "base64url", label: "Base64URL" },
              { value: "base32", label: "Base32" },
            ]}
          />
        </Field>
        <NumberField label={t.count} value={count} onChange={setCount} min={1} max={500} className="w-28" />
        <div className="min-w-48 flex-1">
          <Input label={t.envName} value={envName} onChange={(e) => setEnvName(e.target.value)} placeholder="JWT_SECRET" dir="ltr" className="font-mono" spellCheck={false} />
        </div>
        {format === "hex" && <Check label={t.upper} v={upper} set={setUpper} />}
      </Controls>
      <div className="flex flex-wrap gap-1.5">
        <span className="me-1 self-center text-xs text-text-tertiary">{t.quick}</span>
        {USES.map(([nm, b, f]) => (
          <Button
            key={nm}
            size="sm"
            variant="secondary"
            onClick={() => {
              setEnvName(nm);
              setBits(String(b));
              setFormat(f);
            }}
          >
            <span className="font-mono text-xs">{nm}</span>
          </Button>
        ))}
      </div>
      <Stats>
        <Stat label={t.entropy} value={`${bits} ${t.bits}`} />
        <Stat label={t.length} value={values[0]?.length ?? 0} hint={t.chars} />
        <Stat label={t.keys} value={n} />
      </Stats>
      <div className="flex justify-end">
        <Button className="gap-1.5" onClick={generate}>
          <Refresh size={16} aria-hidden="true" />
          {t.regenerate}
        </Button>
      </div>
      <Output value={out} c={c} rows={Math.min(12, Math.max(3, n + 1))} filename={name ? ".env" : "secrets.txt"} label={name ? t.envOut : c.output} />
      {first && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-text-primary">{t.sameKey}</h2>
          <KVList
            c={c}
            rows={[
              { label: "Hex", value: toHex(first) },
              { label: "Base64", value: toB64(first) },
              { label: "Base64URL", value: toB64Url(first) },
              { label: "Base32", value: toBase32(first) },
            ]}
          />
        </section>
      )}
      <details className="panel">
        <summary className="cursor-pointer text-sm font-medium text-text-primary">{t.cli}</summary>
        <KVList
          className="mt-3"
          c={c}
          rows={[
            { label: "OpenSSL (hex)", value: `openssl rand -hex ${bytes}` },
            { label: "OpenSSL (Base64)", value: `openssl rand -base64 ${bytes}` },
            { label: "Node.js", value: `node -e "console.log(require('crypto').randomBytes(${bytes}).toString('hex'))"` },
            { label: "Python", value: `python3 -c "import secrets; print(secrets.token_urlsafe(${bytes}))"` },
            { label: "Linux", value: `head -c ${bytes} /dev/urandom | base64` },
          ]}
        />
      </details>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
