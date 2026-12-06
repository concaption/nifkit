"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Check, Controls, ErrorText, fmt, formatBytes, Panel, PaneHeader, Segmented, type ToolProps, useRecordFiles } from "./kit";
import { BytesField, decodeBytes, encode, type Enc } from "./_security-2/bytes";

type Level = "44" | "65" | "87";
const dsa = async (l: Level) => {
  const m = await import("@noble/post-quantum/ml-dsa.js");
  return l === "44" ? m.ml_dsa44 : l === "65" ? m.ml_dsa65 : m.ml_dsa87;
};
const SIZES: Record<Level, { pk: number; sk: number; sig: number; cat: number }> = {
  "44": { pk: 1312, sk: 2560, sig: 2420, cat: 2 },
  "65": { pk: 1952, sk: 4032, sig: 3309, cat: 3 },
  "87": { pk: 2592, sk: 4896, sig: 4627, cat: 5 },
};

export default function MlDsaSigner({ t, c }: ToolProps) {
  const [level, setLevel] = useState<Level>("65");
  const [enc, setEnc] = useState<Enc>("base64");
  const [pk, setPk] = useState("");
  const [sk, setSk] = useState("");
  const [msg, setMsg] = useState("");
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const record = useRecordFiles({ restore: (fs) => void fs[0].arrayBuffer().then((b) => setFile({ name: fs[0].name, bytes: new Uint8Array(b) })) });
  const [ctx, setCtx] = useState("");
  const [det, setDet] = useState(false);
  const [sig, setSig] = useState("");
  const [valid, setValid] = useState<boolean | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  const message = () => file?.bytes ?? new TextEncoder().encode(msg);
  const opts = () => (ctx ? { context: new TextEncoder().encode(ctx) } : {});

  function switchEnc(to: Enc) {
    const r = (s: string) => encode(decodeBytes(s), to);
    setPk(r(pk));
    setSk(r(sk));
    setSig(r(sig));
    setEnc(to);
  }
  async function run(kind: string, f: () => Promise<void>) {
    setErr("");
    setBusy(kind);
    try {
      await f();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }
  const keygen = () =>
    run("keygen", async () => {
      const k = await dsa(level);
      const r = k.keygen();
      setPk(encode(r.publicKey, enc));
      setSk(encode(r.secretKey, enc));
      setSig("");
      setValid(null);
    });
  const sign = () =>
    run("sign", async () => {
      const s = decodeBytes(sk);
      if (!s || s.length !== SIZES[level].sk) throw new Error(fmt(t.badSk, { n: SIZES[level].sk, got: s?.length ?? 0 }));
      if (ctx.length > 255) throw new Error(t.ctxLong);
      const k = await dsa(level);
      const out = k.sign(message(), s, { ...opts(), ...(det ? { extraEntropy: false as const } : {}) });
      setSig(encode(out, enc));
      setValid(null);
    });
  const verify = () =>
    run("verify", async () => {
      const p = decodeBytes(pk);
      const g = decodeBytes(sig);
      if (!p || p.length !== SIZES[level].pk) throw new Error(fmt(t.badPk, { n: SIZES[level].pk, got: p?.length ?? 0 }));
      if (!g) throw new Error(t.noSig);
      const k = await dsa(level);
      setValid(g.length === SIZES[level].sig && k.verify(g, message(), p, opts()));
    });

  const sz = SIZES[level];
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.level}
          showLabel
          value={level}
          onChange={(l) => {
            setLevel(l);
            setPk("");
            setSk("");
            setSig("");
            setValid(null);
          }}
          options={[{ value: "44", label: "ML-DSA-44" }, { value: "65", label: "ML-DSA-65" }, { value: "87", label: "ML-DSA-87" }]}
        />
        <Segmented label={t.encoding} showLabel value={enc} onChange={switchEnc} options={[{ value: "base64", label: "Base64" }, { value: "hex", label: "Hex" }]} />
        <Button onClick={keygen} isLoading={busy === "keygen"}>
          {t.keygen}
        </Button>
      </Controls>
      <p className="text-sm text-text-secondary">{fmt(t.levelInfo, { cat: sz.cat, pk: sz.pk, sk: sz.sk, sig: sz.sig })}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <BytesField id="dsa-pk" label={t.pk} value={pk} onChange={(v) => { setPk(v); setValid(null); }} c={c} rows={4} filename={`ml-dsa-${level}.pub.${enc === "hex" ? "hex" : "b64"}`} />
        <BytesField id="dsa-sk" label={t.sk} value={sk} onChange={setSk} c={c} rows={4} />
      </div>
      <Panel className="space-y-3">
        <PaneHeader label={t.message} htmlFor="dsa-msg">
          <label className="inline-flex cursor-pointer items-center rounded-lg px-2 py-1 text-[13px] font-medium text-brand-primary hover:bg-brand-primary-light">
            {t.signFile}
            <input
              type="file"
              hidden
              onChange={async (e) => {
                const f = record(e.target.files)[0];
                if (f) setFile({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
                setValid(null);
                e.target.value = "";
              }}
            />
          </label>
        </PaneHeader>
        {file ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-section px-3 py-2 text-sm">
            <span dir="auto" className="truncate text-text-primary">
              {file.name} ({formatBytes(file.bytes.length)})
            </span>
            <Button size="sm" variant="ghost" onClick={() => setFile(null)}>
              {c.remove}
            </Button>
          </div>
        ) : (
          <textarea id="dsa-msg" className="field min-h-24 resize-y" dir="auto" value={msg} onChange={(e) => { setMsg(e.target.value); setValid(null); }} placeholder={t.messagePh} />
        )}
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-64">
            <Input label={t.ctx} value={ctx} onChange={(e) => { setCtx(e.target.value); setValid(null); }} placeholder={t.ctxPh} dir="ltr" />
          </div>
          <Check label={t.det} v={det} set={setDet} />
          <Button onClick={sign} isLoading={busy === "sign"} disabled={!sk.trim()}>
            {t.sign}
          </Button>
        </div>
      </Panel>
      <BytesField id="dsa-sig" label={t.sig} value={sig} onChange={(v) => { setSig(v); setValid(null); }} c={c} rows={5} filename={`signature.ml-dsa-${level}.${enc === "hex" ? "hex" : "b64"}`} sizeLabel={sig ? fmt(t.bytes, { n: decodeBytes(sig)?.length ?? 0 }) : undefined} />
      <Controls>
        <Button onClick={verify} isLoading={busy === "verify"} disabled={!pk.trim() || !sig.trim()}>
          {t.verify}
        </Button>
        {valid === true && <Badge variant="success" className="text-sm">{t.valid}</Badge>}
        {valid === false && <Badge variant="error" className="text-sm">{t.invalid}</Badge>}
      </Controls>
      <ErrorText msg={err} />
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
