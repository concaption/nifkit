"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, CopyButton, ErrorText, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { H, Mono } from "./_eng-computer/ui";
import { PRESETS, crc, hexOf, longDivision, maskW, messageBits, parseGenerator, polyText, type DivStep } from "./_eng-computer/crc";

const MAX_STEP_BITS = 256;

function parseHexBig(s: string): bigint | null {
  const x = s.trim().replace(/^0x/i, "").replace(/[\s_]/g, "");
  if (!/^[0-9a-f]+$/i.test(x) || x.length > 16) return null;
  return BigInt("0x" + x);
}

function parseHexBytes(s: string): Uint8Array | null {
  const x = s.replace(/0x/gi, "").replace(/[\s,:_-]/g, "");
  if (x.length % 2 || !/^[0-9a-f]*$/i.test(x)) return null;
  const out = new Uint8Array(x.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(x.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Long division as stacked monospace lines. */
type StepG = DivStep & { gen: string };

function Division({ start, steps, t }: { start: string; steps: StepG[]; t: Record<string, string> }) {
  const lines = [];
  lines.push(<div key="s">{start}</div>);
  steps.forEach((s, k) => {
    lines.push(
      <div key={k + "g"} className="text-brand-primary">
        {" ".repeat(s.pos)}
        <span>{s.gen}</span>
        <span className="ms-3 text-xs text-text-tertiary">{fmt(t.xorAt, { p: s.pos })}</span>
      </div>,
    );
    lines.push(
      <div key={k + "r"} className="border-t border-dashed border-border">
        {s.after}
      </div>,
    );
  });
  return (
    <div className="max-h-[28rem] overflow-auto rounded-xl bg-surface-section px-3 py-2 font-mono text-[13px] leading-5 whitespace-pre text-text-primary" dir="ltr">
      {lines}
    </div>
  );
}

export default function CrcCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"param" | "book">("param");
  const [preset, setPreset] = useState("CRC-16/CCITT-FALSE");
  const p0 = PRESETS.find((p) => p.name === "CRC-16/CCITT-FALSE")!;
  const [width, setWidth] = useState(p0.width);
  const [poly, setPoly] = useState(hexOf(p0.poly, 16));
  const [init, setInit] = useState(hexOf(p0.init, 16));
  const [xorout, setXorout] = useState(hexOf(p0.xorout, 16));
  const [refin, setRefin] = useState(false);
  const [refout, setRefout] = useState(false);
  const [data, setData] = useState("123456789");
  const [dataFmt, setDataFmt] = useState<"text" | "hex">("text");
  const [showSteps, setShowSteps] = useState(true);
  // textbook mode
  const [msg, setMsg] = useState("11010011101100");
  const [gen, setGen] = useState("1011");
  const [bookMode, setBookMode] = useState<"gen" | "check">("gen");

  const choose = (name: string) => {
    setPreset(name);
    const p = PRESETS.find((x) => x.name === name);
    if (!p) return;
    setWidth(p.width);
    setPoly(hexOf(p.poly, p.width));
    setInit(hexOf(p.init, p.width));
    setXorout(hexOf(p.xorout, p.width));
    setRefin(p.refin);
    setRefout(p.refout);
  };
  const custom = () => setPreset("custom");

  const param = useMemo(() => {
    const P = parseHexBig(poly), I = parseHexBig(init), X = parseHexBig(xorout);
    if (P === null || I === null || X === null) return { err: t.errHex };
    const m = maskW(width);
    if (P > m || I > m || X > m) return { err: fmt(t.errWide, { w: width }) };
    if (!(P & 1n)) return { err: t.errPolyOdd };
    const bytes = dataFmt === "text" ? new TextEncoder().encode(data) : parseHexBytes(data);
    if (!bytes) return { err: t.errBytes };
    const params = { width, poly: P, init: I, refin, refout, xorout: X };
    const r = crc(bytes, params);
    const check = crc(new TextEncoder().encode("123456789"), params).value;
    let div: { start: string; steps: StepG[] } | null = null;
    const bits = messageBits(bytes, refin);
    if (bits.length <= MAX_STEP_BITS) {
      const aug = [...bits, ...Array(width).fill(0)];
      for (let i = 0; i < width; i++) aug[i] ^= Number((I >> BigInt(width - 1 - i)) & 1n);
      const g = [1, ...Array.from({ length: width }, (_, i) => Number((P >> BigInt(width - 1 - i)) & 1n))];
      const d = longDivision(aug, g);
      div = { start: aug.join(""), steps: d.steps.map((s) => ({ ...s, gen: g.join("") })) };
    }
    return { r, check, bytes, div, params };
  }, [poly, init, xorout, width, refin, refout, data, dataFmt, t]);

  const book = useMemo(() => {
    const m = msg.replace(/\s/g, "");
    const g = parseGenerator(gen);
    if (!/^[01]+$/.test(m)) return { err: t.errMsgBits };
    if (!g) return { err: t.errGen };
    if (m.length > 512) return { err: t.errLong };
    const w = g.length - 1;
    const bits = m.split("").map(Number);
    const work = bookMode === "gen" ? [...bits, ...Array(w).fill(0)] : bits;
    if (work.length <= w) return { err: t.errShort };
    const d = longDivision(work, g);
    return { w, g, d, start: work.join(""), steps: d.steps.map((s) => ({ ...s, gen: g.join("") })), codeword: m + d.remainder.join("") };
  }, [msg, gen, bookMode, t]);

  const presetOk = PRESETS.find((p) => p.name === preset);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.mode} showLabel value={mode} options={[{ value: "param", label: t.modeParam }, { value: "book", label: t.modeBook }]} onChange={setMode} />
      </Controls>

      {mode === "param" && (
        <>
          <Panel className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <Select label={t.preset} size="sm" searchable value={preset} onChange={choose} options={[...PRESETS.map((p) => ({ value: p.name, label: p.name })), { value: "custom", label: t.custom }]} containerClassName="w-56" />
              <div className="w-32">
                <NumberField label={t.width} value={width} min={1} max={64} onChange={(v) => { setWidth(v ?? 8); custom(); }} />
              </div>
              <Field label={t.poly} className="w-44"><Input value={poly} dir="ltr" className="font-mono" aria-label={t.poly} onChange={(e) => { setPoly(e.target.value); custom(); }} /></Field>
              <Field label={t.init} className="w-44"><Input value={init} dir="ltr" className="font-mono" aria-label={t.init} onChange={(e) => { setInit(e.target.value); custom(); }} /></Field>
              <Field label={t.xorout} className="w-44"><Input value={xorout} dir="ltr" className="font-mono" aria-label={t.xorout} onChange={(e) => { setXorout(e.target.value); custom(); }} /></Field>
            </div>
            <div className="flex flex-wrap gap-4">
              <Check label={t.refin} v={refin} set={(b) => { setRefin(b); custom(); }} />
              <Check label={t.refout} v={refout} set={(b) => { setRefout(b); custom(); }} />
            </div>
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-medium text-text-primary" htmlFor="crc-data">{t.data}</label>
                <Segmented label={t.dataFormat} value={dataFmt} options={[{ value: "text", label: t.text }, { value: "hex", label: t.hexBytes }]} onChange={setDataFmt} />
              </div>
              <textarea id="crc-data" className="code-field min-h-24" value={data} onChange={(e) => setData(e.target.value)} spellCheck={false} dir={dataFmt === "hex" ? "ltr" : "auto"} />
            </div>
            {"err" in param && <ErrorText msg={param.err} />}
          </Panel>
          {!("err" in param) && param.r && (
            <>
              <Panel className="space-y-4">
                <Stats>
                  <Stat live label={t.crc} value={<span dir="ltr" className="font-mono">{hexOf(param.r.value, width)}</span>} />
                  <Stat label={t.decimal} value={<span dir="ltr">{param.r.value.toString()}</span>} />
                  <Stat label={t.bytes} value={param.bytes.length} />
                  <Stat label={t.checkValue} value={<span dir="ltr" className="font-mono">{hexOf(param.check, width)}</span>} hint={presetOk ? (param.check === presetOk.check ? t.checkOk : t.checkBad) : t.checkHint} />
                </Stats>
                <div className="flex flex-wrap items-center gap-2">
                  <Mono>{param.r.value.toString(2).padStart(width, "0")}</Mono>
                  <CopyButton text={hexOf(param.r.value, width)} c={c} />
                </div>
                <p className="text-xs text-text-tertiary" dir="ltr">
                  {fmt(t.polyFull, { p: polyText([1, ...Array.from({ length: width }, (_, i) => Number((param.params.poly >> BigInt(width - 1 - i)) & 1n))]) })}
                </p>
              </Panel>
              <Panel className="space-y-3">
                <H end={<Check label={t.showSteps} v={showSteps} set={setShowSteps} />}>{t.steps}</H>
                <ol className="list-decimal space-y-1 ps-5 text-sm text-text-secondary">
                  <li>{refin ? t.s1ref : t.s1}</li>
                  <li>{fmt(t.s2, { w: width })}</li>
                  <li>{fmt(t.s3, { init: hexOf(param.params.init, width) })}</li>
                  <li>{t.s4}</li>
                  <li>{fmt(t.s5, { raw: hexOf(param.r.raw, width) })}</li>
                  <li>{refout ? fmt(t.s6ref, { v: hexOf(param.r.value ^ param.params.xorout, width) }) : t.s6}</li>
                  <li>{fmt(t.s7, { x: hexOf(param.params.xorout, width), v: hexOf(param.r.value, width) })}</li>
                </ol>
                {showSteps && (param.div ? <Division start={param.div.start} steps={param.div.steps} t={t} /> : <p className="text-sm text-text-tertiary">{fmt(t.tooLongSteps, { n: MAX_STEP_BITS })}</p>)}
              </Panel>
            </>
          )}
        </>
      )}

      {mode === "book" && (
        <>
          <Panel className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <Segmented label={t.task} showLabel value={bookMode} options={[{ value: "gen", label: t.generate }, { value: "check", label: t.verify }]} onChange={setBookMode} />
              <Field label={bookMode === "gen" ? t.message : t.receivedWord} className="min-w-52 flex-1">
                <Input value={msg} dir="ltr" className="font-mono" aria-label={t.message} onChange={(e) => setMsg(e.target.value)} />
              </Field>
              <Field label={t.generator} hint={t.genHint} className="min-w-52 flex-1">
                <Input value={gen} dir="ltr" className="font-mono" aria-label={t.generator} onChange={(e) => setGen(e.target.value)} />
              </Field>
            </div>
            {"err" in book && <ErrorText msg={book.err} />}
          </Panel>
          {!("err" in book) && book.d && (
            <Panel className="space-y-4">
              <Stats>
                <Stat label={t.genPoly} value={<span dir="ltr" className="text-base">{polyText(book.g)}</span>} />
                <Stat label={t.degree} value={book.w} />
                <Stat live label={t.remainder} value={<span dir="ltr" className="font-mono">{book.d.remainder.join("")}</span>} />
                {bookMode === "gen" ? (
                  <Stat label={t.transmitted} value={<span dir="ltr" className="font-mono text-base break-all">{book.codeword}</span>} />
                ) : (
                  <Stat label={t.verdict} value={book.d.remainder.every((b) => !b) ? <span className="text-semantic-success">{t.noError}</span> : <span className="text-semantic-error">{t.errorDetected}</span>} />
                )}
              </Stats>
              {bookMode === "gen" && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-text-secondary">{t.transmitted}:</span>
                  <Mono>{msg.replace(/\s/g, "")}<span className="text-brand-primary">{book.d.remainder.join("")}</span></Mono>
                  <CopyButton text={book.codeword} c={c} />
                </div>
              )}
              <div>
                <p className="label">{bookMode === "gen" ? fmt(t.augNote, { w: book.w }) : t.checkNote}</p>
                <Division start={book.start} steps={book.steps} t={t} />
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
