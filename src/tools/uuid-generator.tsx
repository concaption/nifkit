"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { RefreshCw } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Field, Segmented, type ToolProps } from "./kit";
import { KV } from "./_developer/ui";

type Ver = "v4" | "v7" | "nil";

function v7() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  let ts = Date.now();
  for (let i = 5; i >= 0; i--) {
    b[i] = ts & 0xff;
    ts = Math.floor(ts / 256);
  }
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function inspect(s: string) {
  const h = s.trim().replace(/^urn:uuid:/i, "").replace(/[{}-]/g, "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(h)) return null;
  const version = parseInt(h[12], 16);
  const vb = parseInt(h[16], 16);
  const variant = vb >> 3 === 0 ? "NCS" : vb >> 2 === 2 ? "RFC 9562" : vb >> 1 === 6 ? "Microsoft" : "Future";
  let time: Date | null = null;
  if (version === 7) time = new Date(parseInt(h.slice(0, 12), 16));
  if (version === 1) {
    const ts = BigInt("0x" + h.slice(13, 16) + h.slice(8, 12) + h.slice(0, 8));
    time = new Date(Number((ts - 0x01b21dd213814000n) / 10000n));
  }
  return { version, variant, time, nil: /^0+$/.test(h), max: /^f+$/.test(h) };
}

export default function UuidGenerator({ t, c }: ToolProps) {
  const [ver, setVer] = useState<Ver>("v4");
  const [n, setN] = useState<number | null>(5);
  const [upper, setUpper] = useState(false);
  const [hyphens, setHyphens] = useState(true);
  const [braces, setBraces] = useState(false);
  const [list, setList] = useState<string[]>([]);
  const [check, setCheck] = useState("");

  const gen = useCallback(() => {
    const k = Math.max(1, Math.min(10000, n || 1));
    setList(Array.from({ length: k }, () => (ver === "v4" ? crypto.randomUUID() : ver === "v7" ? v7() : "00000000-0000-0000-0000-000000000000")));
  }, [n, ver]);
  useEffect(gen, [ver, n]); // eslint-disable-line react-hooks/exhaustive-deps

  const shape = (x: string) => {
    let s = hyphens ? x : x.replace(/-/g, "");
    if (upper) s = s.toUpperCase();
    return braces ? `{${s}}` : s;
  };
  const text = list.map(shape).join("\n");
  const info = check.trim() ? inspect(check) : null;

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.version}>
          <Segmented
            value={ver}
            onChange={setVer}
            options={[
              { value: "v4", label: t.v4 },
              { value: "v7", label: t.v7 },
              { value: "nil", label: "Nil" },
            ]}
            label={t.version}
          />
        </Field>
        <NumberField className="w-32" label={t.count} value={n} onChange={setN} min={1} max={10000} allowEmpty />
        <Check label={t.uppercase} v={upper} set={setUpper} />
        <Check label={t.hyphens} v={hyphens} set={setHyphens} />
        <Check label={t.braces} v={braces} set={setBraces} />
        <Button type="button" variant="secondary" onClick={gen} className="gap-1.5">
          <RefreshCw size={15} aria-hidden="true" />
          {c.generate}
        </Button>
      </Controls>
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-text-secondary">{list.length} UUID</span>
          <div className="flex gap-2">
            <DownloadButton data={text} filename="uuids.txt" c={c} />
            <CopyButton text={text} c={c} variant="primary" />
          </div>
        </div>
        <pre className="max-h-[28rem] overflow-auto rounded-xl bg-surface-section p-3 font-mono text-[13px] leading-6 text-text-primary" dir="ltr">
          {text}
        </pre>
      </div>
      <div className="panel space-y-3">
        <Input label={t.inspect} value={check} onChange={(e) => setCheck(e.target.value)} placeholder="018f3c9e-7b2a-7c1d-9e4f-0a1b2c3d4e5f" dir="ltr" className="font-mono" />
        {check.trim() && !info && <ErrorText msg={t.invalid} />}
        {info && (
          <KV
            rows={[
              [t.versionLabel, info.nil ? "Nil" : info.max ? "Max" : String(info.version)],
              [t.variant, info.variant],
              ...(info.time ? [[t.created, `${info.time.toISOString()} (${info.time.toLocaleString()})`] as [string, string]] : []),
            ]}
          />
        )}
      </div>
    </div>
  );
}
