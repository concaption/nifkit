"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { bitLen, gcd, modInv, modPow, randomPrime } from "./_security-2/bigint";
import { Mono, Rows, type Row } from "./_security-2/ui";

type Broken = { p: bigint; q: bigint; method: string; ms: number };

function textToBig(s: string): bigint {
  let v = 0n;
  for (const b of new TextEncoder().encode(s)) v = (v << 8n) | BigInt(b);
  return v;
}
function bigToText(v: bigint): string {
  const bytes: number[] = [];
  while (v > 0n) {
    bytes.unshift(Number(v & 0xffn));
    v >>= 8n;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return "";
  }
}
function parseBig(s: string): bigint | null {
  const t = s.trim().replace(/[\s_,]/g, "");
  if (!t) return null;
  try {
    return BigInt(/^[0-9a-f]+$/i.test(t) && /[a-f]/i.test(t) ? `0x${t}` : t);
  } catch {
    return null;
  }
}

export default function RsaToyKeyBreaker({ t }: ToolProps) {
  const [nText, setNText] = useState("");
  const [eText, setEText] = useState("65537");
  const [bits, setBits] = useState("48");
  const [msgMode, setMsgMode] = useState<"text" | "number">("text");
  const [msg, setMsg] = useState("Hi");
  const [cText, setCText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<Broken | null>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  const n = parseBig(nText);
  const e = parseBig(eText) ?? 65537n;

  function generate() {
    const b = Number(bits);
    let p: bigint, q: bigint, phi: bigint;
    do {
      p = randomPrime(b / 2);
      q = randomPrime(b / 2);
      phi = (p - 1n) * (q - 1n);
    } while (p === q || gcd(e, phi) !== 1n);
    const nn = p * q;
    setNText(nn.toString());
    setRes(null);
    setErr("");
    const m = msgMode === "text" ? textToBig(msg) : parseBig(msg) ?? 42n;
    setCText(m < nn ? modPow(m, e, nn).toString() : "");
  }

  function breakIt() {
    setErr("");
    setRes(null);
    if (!n || n < 4n) return setErr(t.needN);
    if (bitLen(n) > 160) return setErr(t.tooBig);
    setBusy(true);
    worker.current?.terminate();
    const w = new Worker(new URL("./_security-2/factor.worker.ts", import.meta.url));
    worker.current = w;
    w.onmessage = (ev) => {
      const d = ev.data as { ok: boolean; p?: string; q?: string; method: string; ms: number; prime?: boolean };
      setBusy(false);
      w.terminate();
      worker.current = null;
      if (d.prime) return setErr(t.isPrime);
      if (!d.ok) return setErr(t.failed);
      setRes({ p: BigInt(d.p!), q: BigInt(d.q!), method: d.method, ms: d.ms });
    };
  }
  function cancel() {
    worker.current?.terminate();
    worker.current = null;
    setBusy(false);
  }

  let rows: Row[] = [];
  let plain = "";
  let decErr = "";
  if (res && n) {
    const phi = (res.p - 1n) * (res.q - 1n);
    const lambda = phi / gcd(res.p - 1n, res.q - 1n);
    const d = modInv(e, phi);
    rows = [
      ["p", <Mono key="p">{res.p.toString()}</Mono>, res.p.toString()],
      ["q", <Mono key="q">{res.q.toString()}</Mono>, res.q.toString()],
      [t.phi, <Mono key="phi">{phi.toString()}</Mono>],
      [t.lambda, <Mono key="l">{lambda.toString()}</Mono>],
      [t.d, d === null ? t.noInverse : <Mono key="d">{d.toString()}</Mono>, d?.toString()],
    ];
    const c = parseBig(cText);
    if (c !== null && d !== null) {
      if (c >= n) decErr = t.cTooBig;
      else {
        const m = modPow(c, d, n);
        plain = `${m.toString()}${bigToText(m) ? `  ("${bigToText(m)}")` : ""}`;
      }
    }
  }
  const nBits = n ? bitLen(n) : 0;
  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.size}
          value={bits}
          onChange={setBits}
          containerClassName="w-40"
          options={["16", "24", "32", "40", "48", "56", "64", "72", "80", "96", "112", "128"].map((b) => ({ value: b, label: fmt(t.bitsN, { n: b }) }))}
        />
        <Segmented label={t.msgMode} showLabel value={msgMode} onChange={setMsgMode} options={[{ value: "text", label: t.text }, { value: "number", label: t.number }]} />
        <div className="w-48">
          <Input label={t.message} value={msg} onChange={(ev) => setMsg(ev.target.value)} dir="auto" />
        </div>
        <Button variant="secondary" onClick={generate}>
          {t.generate}
        </Button>
      </Controls>
      <Panel className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <Input label={t.n} value={nText} onChange={(ev) => { setNText(ev.target.value); setRes(null); }} placeholder="3233" className="font-mono" dir="ltr" />
          <Input label={t.e} value={eText} onChange={(ev) => { setEText(ev.target.value); setRes(null); }} className="font-mono" dir="ltr" />
        </div>
        <Input label={t.cipher} value={cText} onChange={(ev) => setCText(ev.target.value)} placeholder={t.cipherPh} className="font-mono" dir="ltr" />
        <div className="flex flex-wrap gap-2">
          <Button onClick={breakIt} isLoading={busy} disabled={!n}>
            {t.break}
          </Button>
          {busy && (
            <Button variant="ghost" onClick={cancel}>
              {t.cancel}
            </Button>
          )}
        </div>
        {nBits > 0 && <p className="text-xs text-text-tertiary">{fmt(t.nInfo, { bits: nBits, digits: n!.toString().length })}</p>}
      </Panel>
      <ErrorText msg={err} />
      {res && (
        <>
          <Stats>
            <Stat label={t.method} value={t[`m_${res.method}`]} />
            <Stat label={t.time} value={`${res.ms < 10 ? res.ms.toFixed(2) : Math.round(res.ms)} ms`} />
            <Stat label={t.modulus} value={fmt(t.bitsN, { n: nBits })} />
          </Stats>
          <Rows rows={rows} />
          {(plain || decErr) && (
            <Panel>
              <p className="label">{t.decrypted}</p>
              {decErr ? <ErrorText msg={decErr} /> : <p dir="ltr" className="break-all font-mono text-sm text-text-primary">{plain}</p>}
            </Panel>
          )}
        </>
      )}
      <Panel className="space-y-2 text-sm text-text-secondary">
        <h2 className="text-base font-semibold text-text-primary">{t.whyTitle}</h2>
        <p>{t.why1}</p>
        <p>{t.why2}</p>
      </Panel>
    </div>
  );
}
