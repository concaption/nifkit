"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Check, Controls, CopyButton, ErrorText, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, H, Mono } from "./_eng-computer/ui";
import { hammingDecode, hammingEncode, isPow2 } from "./_eng-computer/hamming";
import { cn } from "@/lib/utils";

const clean = (s: string) => s.replace(/[\s_]/g, "");

/** A row of bit cells with position and role labels. Clickable when `onFlip` is set. */
function Cells({ word, label, order, onFlip, mark, t }: { word: number[]; label: string[]; order: number[]; onFlip?: (pos: number) => void; mark?: number | null; t: Record<string, string> }) {
  return (
    <div className="flex flex-wrap gap-1.5" dir="ltr">
      {order.map((pos) => {
        const parity = pos === 0 || isPow2(pos);
        const inner = (
          <>
            <span className="text-[10px] text-text-tertiary">{pos}</span>
            <span className="font-mono text-lg font-semibold leading-6">{word[pos]}</span>
            <span className={cn("text-[10px] font-medium", parity ? "text-brand-primary" : "text-text-secondary")}>{label[pos]}</span>
          </>
        );
        const cls = cn("flex w-11 flex-col items-center rounded-lg border py-1", parity ? "border-brand-primary/40 bg-brand-primary-light" : "border-border bg-surface-card", mark === pos && "ring-2 ring-semantic-error");
        return onFlip ? (
          <button key={pos} type="button" className={cn(cls, "cursor-pointer hover:border-border-hover")} onClick={() => onFlip(pos)} aria-label={fmt(t.flipBit, { pos, v: word[pos] })}>
            {inner}
          </button>
        ) : (
          <div key={pos} className={cls}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}

export default function HammingCodeCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"encode" | "decode">("encode");
  const [data, setData] = useState("1011");
  const [recv, setRecv] = useState("0110111");
  const [odd, setOdd] = useState(false);
  const [secded, setSecded] = useState(false);
  const [leftFirst, setLeftFirst] = useState(true);

  // Text <-> position arrays. Position 1 is the leftmost character unless reversed; the SECDED bit comes before position 1.
  const toWord = (s: string, withP0: boolean) => {
    const b = clean(s).split("").map(Number);
    const ordered = leftFirst ? b : b.slice().reverse();
    return withP0 ? ordered : [0, ...ordered];
  };
  const fromWord = (w: number[], withP0: boolean) => {
    const body = withP0 ? w : w.slice(1);
    return (leftFirst ? body : body.slice().reverse()).join("");
  };

  const enc = useMemo(() => {
    const s = clean(data);
    if (!/^[01]+$/.test(s) || s.length > 57) return null;
    return hammingEncode(s.split("").map(Number), odd, secded);
  }, [data, odd, secded]);

  const dec = useMemo(() => {
    const s = clean(recv);
    if (!/^[01]+$/.test(s) || s.length < (secded ? 4 : 3) || s.length > 64) return null;
    return hammingDecode(toWord(s, secded), odd, secded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recv, odd, secded, leftFirst]);

  const order = (n: number, withP0: boolean) => {
    const pos = Array.from({ length: n }, (_, i) => i + 1);
    const o = leftFirst ? pos : pos.reverse();
    return withP0 ? (leftFirst ? [0, ...o] : [...o, 0]) : o;
  };

  const codeword = enc ? fromWord(enc.word, secded) : "";
  const flip = (pos: number) => {
    if (!dec) return;
    const w = toWord(clean(recv), secded).slice();
    w[pos] ^= 1;
    setRecv(fromWord(w, secded));
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.mode} showLabel value={mode} options={[{ value: "encode", label: t.encode }, { value: "decode", label: t.decode }]} onChange={setMode} />
        <Segmented label={t.parity} showLabel value={odd ? "odd" : "even"} options={[{ value: "even", label: t.even }, { value: "odd", label: t.odd }]} onChange={(v) => setOdd(v === "odd")} />
        <Check label={t.secded} v={secded} set={setSecded} />
        <Check label={t.leftFirst} v={leftFirst} set={setLeftFirst} />
      </Controls>

      {mode === "encode" && (
        <>
          <Panel className="space-y-3">
            <Field label={t.dataBits} hint={t.dataHint}>
              <Input value={data} dir="ltr" className="font-mono" aria-label={t.dataBits} onChange={(e) => setData(e.target.value)} />
            </Field>
            {!enc && <ErrorText msg={t.errBits} />}
          </Panel>
          {enc && (
            <Panel className="space-y-4">
              <Stats>
                <Stat label={t.code} value={<span dir="ltr">({enc.n + (secded ? 1 : 0)}, {enc.m})</span>} />
                <Stat label={t.parityBits} value={enc.r + (secded ? 1 : 0)} />
                <Stat label={t.rate} value={(enc.m / (enc.n + (secded ? 1 : 0))).toFixed(3)} />
                <Stat label={t.capability} value={secded ? t.secdedShort : t.secShort} />
              </Stats>
              <div>
                <H end={<CopyButton text={codeword} c={c} />}>{t.codeword}</H>
                <Cells word={enc.word} label={enc.label} order={order(enc.n, secded)} t={t} />
                <p className="mt-2"><Mono className="text-base">{codeword}</Mono></p>
              </div>
              <div>
                <p className="label">{t.parityCalc}</p>
                <DataTable
                  head={[t.parityBit, t.checks, t.bitsCol, t.onesCount, t.value]}
                  rows={[
                    ...enc.checks.map((k) => [`p${k.p}`, k.positions.join(", "), k.positions.map((p) => enc.word[p]).join(" "), k.ones, <b key="v">{k.value}</b>]),
                    ...(secded ? [["p0", t.allBits, enc.word.slice(1).join(""), enc.word.slice(1).reduce((a, b) => a + b, 0), <b key="v">{enc.word[0]}</b>]] : []),
                  ]}
                />
                <p className="mt-2 text-xs text-text-tertiary">{odd ? t.oddRule : t.evenRule}</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => { const w = enc.word.slice(); w[Math.min(3, enc.n)] ^= 1; setRecv(fromWord(w, secded)); setMode("decode"); }}>
                {t.tryDecode}
              </Button>
            </Panel>
          )}
        </>
      )}

      {mode === "decode" && (
        <>
          <Panel className="space-y-3">
            <Field label={t.received} hint={secded ? t.receivedHintSecded : t.receivedHint}>
              <Input value={recv} dir="ltr" className="font-mono" aria-label={t.received} onChange={(e) => setRecv(e.target.value)} />
            </Field>
            {!dec && <ErrorText msg={t.errRecv} />}
          </Panel>
          {dec && (
            <Panel className="space-y-4">
              <div>
                <p className="label">{t.clickToFlip}</p>
                <Cells word={toWord(clean(recv), secded)} label={dec.label} order={order(dec.n, secded)} onFlip={flip} mark={dec.errorPos} t={t} />
              </div>
              <Stats>
                <Stat label={t.syndrome} value={<span dir="ltr">{dec.syndrome} ({dec.syndrome.toString(2).padStart(dec.r, "0")})</span>} />
                <Stat label={t.status} live value={<span className={dec.status === "ok" ? "text-semantic-success" : dec.status === "double" || dec.status === "invalid" ? "text-semantic-error" : "text-semantic-warning"}>{t["st_" + dec.status]}</span>} />
                <Stat label={t.errorAt} value={dec.errorPos === null ? "-" : dec.errorPos === 0 ? "p0" : `${dec.errorPos} (${dec.label[dec.errorPos]})`} />
                <Stat label={t.dataOut} value={<span dir="ltr" className="font-mono">{dec.status === "double" || dec.status === "invalid" ? "?" : dec.data.join("")}</span>} />
              </Stats>
              <div>
                <p className="label">{t.syndromeCalc}</p>
                <DataTable
                  head={[t.check, t.positions, t.bitsCol, t.onesCount, t.result]}
                  rows={[
                    ...dec.checks.map((k) => [`p${k.p}`, k.positions.join(", "), k.positions.map((p) => toWord(clean(recv), secded)[p]).join(" "), k.ones, k.fail ? <b key="f" className="text-semantic-error">{t.fail} (+{k.p})</b> : t.pass]),
                    ...(dec.overallFail !== null ? [[t.overall, t.allBits, "", "", dec.overallFail ? <b key="f" className="text-semantic-error">{t.fail}</b> : t.pass]] : []),
                  ]}
                />
              </div>
              {(dec.status === "corrected" || dec.status === "corrected-p0") && (
                <div>
                  <H end={<CopyButton text={fromWord(dec.corrected, secded)} c={c} />}>{t.correctedWord}</H>
                  <Mono className="text-base">{fromWord(dec.corrected, secded)}</Mono>
                </div>
              )}
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
