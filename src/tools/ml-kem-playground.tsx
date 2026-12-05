"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Controls, ErrorText, fmt, Panel, Segmented, type ToolProps } from "./kit";
import { BytesField, decodeBytes, encode, type Enc } from "./_security-2/bytes";

type Level = "512" | "768" | "1024";
const lib = () => import("@noble/post-quantum/ml-kem.js");
const kem = async (l: Level) => {
  const m = await lib();
  return l === "512" ? m.ml_kem512 : l === "768" ? m.ml_kem768 : m.ml_kem1024;
};
const SIZES: Record<Level, { pk: number; sk: number; ct: number; cat: number }> = {
  "512": { pk: 800, sk: 1632, ct: 768, cat: 1 },
  "768": { pk: 1184, sk: 2400, ct: 1088, cat: 3 },
  "1024": { pk: 1568, sk: 3168, ct: 1568, cat: 5 },
};

export default function MlKemPlayground({ t, c }: ToolProps) {
  const [level, setLevel] = useState<Level>("768");
  const [enc, setEnc] = useState<Enc>("base64");
  const [pk, setPk] = useState("");
  const [sk, setSk] = useState("");
  const [ct, setCt] = useState("");
  const [ss1, setSs1] = useState("");
  const [ss2, setSs2] = useState("");
  const [err, setErr] = useState("");
  const [ms, setMs] = useState<Record<string, number>>({});

  const recode = (s: string, to: Enc) => encode(decodeBytes(s), to);
  function switchEnc(to: Enc) {
    setPk(recode(pk, to));
    setSk(recode(sk, to));
    setCt(recode(ct, to));
    setSs1(recode(ss1, to));
    setSs2(recode(ss2, to));
    setEnc(to);
  }
  function reset(l: Level) {
    setLevel(l);
    setPk("");
    setSk("");
    setCt("");
    setSs1("");
    setSs2("");
    setErr("");
  }
  const time = async <T,>(k: string, f: () => T | Promise<T>) => {
    const t0 = performance.now();
    const r = await f();
    setMs((m) => ({ ...m, [k]: performance.now() - t0 }));
    return r;
  };

  async function keygen() {
    setErr("");
    const k = await kem(level);
    const r = await time("keygen", () => k.keygen());
    setPk(encode(r.publicKey, enc));
    setSk(encode(r.secretKey, enc));
    setCt("");
    setSs1("");
    setSs2("");
  }
  async function encapsulate() {
    setErr("");
    const p = decodeBytes(pk);
    if (!p || p.length !== SIZES[level].pk) return setErr(fmt(t.badPk, { n: SIZES[level].pk, got: p?.length ?? 0 }));
    try {
      const k = await kem(level);
      const r = await time("enc", () => k.encapsulate(p));
      setCt(encode(r.cipherText, enc));
      setSs1(encode(r.sharedSecret, enc));
      setSs2("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }
  async function decapsulate() {
    setErr("");
    const s = decodeBytes(sk);
    const cbytes = decodeBytes(ct);
    if (!s || s.length !== SIZES[level].sk) return setErr(fmt(t.badSk, { n: SIZES[level].sk, got: s?.length ?? 0 }));
    if (!cbytes || cbytes.length !== SIZES[level].ct) return setErr(fmt(t.badCt, { n: SIZES[level].ct, got: cbytes?.length ?? 0 }));
    try {
      const k = await kem(level);
      const r = await time("dec", () => k.decapsulate(cbytes, s));
      setSs2(encode(r, enc));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }
  function tamper() {
    const b = decodeBytes(ct);
    if (!b) return;
    b[Math.floor(Math.random() * b.length)] ^= 1 << Math.floor(Math.random() * 8);
    setCt(encode(b, enc));
    setSs2("");
  }

  const sz = SIZES[level];
  const both = ss1 && ss2;
  const same = both && decodeBytes(ss1)?.join() === decodeBytes(ss2)?.join();
  const tm = (k: string) => (ms[k] !== undefined ? ` (${ms[k].toFixed(1)} ms)` : "");
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.level} showLabel value={level} onChange={reset} options={[{ value: "512", label: "ML-KEM-512" }, { value: "768", label: "ML-KEM-768" }, { value: "1024", label: "ML-KEM-1024" }]} />
        <Segmented label={t.encoding} showLabel value={enc} onChange={switchEnc} options={[{ value: "base64", label: "Base64" }, { value: "hex", label: "Hex" }]} />
      </Controls>
      <p className="text-sm text-text-secondary">{fmt(t.levelInfo, { cat: sz.cat, pk: sz.pk, sk: sz.sk, ct: sz.ct })}</p>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-text-primary">{t.step1}</h2>
          <Button onClick={keygen}>{t.keygen}{tm("keygen")}</Button>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <BytesField id="kem-pk" label={t.pk} value={pk} onChange={setPk} c={c} rows={4} filename={`ml-kem-${level}.pub.${enc === "hex" ? "hex" : "b64"}`} sizeLabel={pk ? fmt(t.bytes, { n: decodeBytes(pk)?.length ?? 0 }) : undefined} />
          <BytesField id="kem-sk" label={t.sk} value={sk} onChange={setSk} c={c} rows={4} sizeLabel={sk ? fmt(t.bytes, { n: decodeBytes(sk)?.length ?? 0 }) : undefined} />
        </div>
      </Panel>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-text-primary">{t.step2}</h2>
          <Button onClick={encapsulate} disabled={!pk.trim()}>{t.encapsulate}{tm("enc")}</Button>
        </div>
        <p className="text-sm text-text-secondary">{t.step2Hint}</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <BytesField id="kem-ct" label={t.ct} value={ct} onChange={setCt} c={c} rows={4} sizeLabel={ct ? fmt(t.bytes, { n: decodeBytes(ct)?.length ?? 0 }) : undefined} />
          <BytesField id="kem-ss1" label={t.ssSender} value={ss1} c={c} readOnly rows={2} />
        </div>
      </Panel>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-text-primary">{t.step3}</h2>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={tamper} disabled={!ct.trim()}>
              {t.tamper}
            </Button>
            <Button onClick={decapsulate} disabled={!ct.trim() || !sk.trim()}>{t.decapsulate}{tm("dec")}</Button>
          </div>
        </div>
        <BytesField id="kem-ss2" label={t.ssReceiver} value={ss2} c={c} readOnly rows={2} />
        {both && (same ? <Badge variant="success" className="text-sm">{t.match}</Badge> : <Badge variant="error" className="text-sm">{t.noMatch}</Badge>)}
      </Panel>
      <ErrorText msg={err} />
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
