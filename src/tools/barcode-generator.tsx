"use client";
import { useMemo, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, CopyButton, ErrorText, Field, Panel, PresetCards, Presets, download, fmt, usePresets, type ToolProps } from "./kit";
import { code128, code39, complete, ean13Bits, ean8Bits, svgToPng, toSvg, type Encoded } from "./_business/barcode";

type Kind = "code128" | "ean13" | "upca" | "ean8" | "code39";
const LABEL: Record<Kind, string> = { code128: "Code 128", ean13: "EAN-13", upca: "UPC-A", ean8: "EAN-8", code39: "Code 39" };
const SAMPLE: Record<Kind, string> = { code128: "TK-2026-00042", ean13: "590123412345", upca: "03600029145", ean8: "9638507", code39: "CODE39" };

type Out = { enc: Encoded; err?: undefined } | { enc?: undefined; err: string };

function encode(kind: Kind, raw: string, check39: boolean, t: Record<string, string>): Out {
  if (!raw) return { err: "" };
  if (kind === "code128") {
    const r = code128(raw);
    return r.ok ? { enc: { bits: r.bits, digits: raw, kind } } : { err: fmt(t.errChar, { ch: [...raw][r.at] ?? "", n: r.at + 1 }) };
  }
  if (kind === "code39") {
    const r = code39(raw, check39);
    return r.ok ? { enc: { bits: r.bits, digits: r.full, kind } } : { err: fmt(t.errChar39, { ch: raw[r.at], n: r.at + 1 }) };
  }
  const len = kind === "ean8" ? 8 : kind === "upca" ? 12 : 13;
  const v = complete(raw, len);
  if (!v.ok) return { err: v.reason === "digits" ? t.errDigits : v.reason === "length" ? fmt(t.errLength, { a: len - 1, b: len }) : fmt(t.errCheck, { d: v.expected ?? "" }) };
  const bits = kind === "ean8" ? ean8Bits(v.full) : ean13Bits(kind === "upca" ? "0" + v.full : v.full);
  return { enc: { bits, digits: v.full, kind } };
}

export default function BarcodeGenerator({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Kind>("code128");
  const [code, setCode] = useState(SAMPLE.code128);
  const [check39, setCheck39] = useState(false);
  const [module, setModule] = useState(2);
  const [height, setHeight] = useState(80);
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState("#ffffff");
  const [text, setText] = useState(true);
  const [bulk, setBulk] = useState("");
  const [busy, setBusy] = useState(false);
  // Switching type keeps what the user typed when it is valid for the new type, else loads that type's sample.
  const pickKind = (v: Kind) => {
    setKind(v);
    setCode((prev) => (prev && encode(v, prev, check39, t).enc ? prev : SAMPLE[v]));
  };
  const presets = usePresets(
    [
      { id: "retail", label: t.pRetail, hint: t.pRetailHint, values: { kind: "ean13" } },
      { id: "us-retail", label: t.pUs, hint: t.pUsHint, values: { kind: "upca" } },
      { id: "shipping", label: t.pShipping, hint: t.pShippingHint, values: { kind: "code128" } },
      { id: "inventory", label: t.pInventory, hint: t.pInventoryHint, values: { kind: "code39" } },
      { id: "small-pack", label: t.pSmall, hint: t.pSmallHint, values: { kind: "ean8" } },
    ],
    { kind: [kind, pickKind] },
  );

  const opts = { module, height: height * (module / 2), fg, bg, text, quiet: 10 };
  const out = encode(kind, code, check39, t);
  const svg = useMemo(() => (out.enc ? toSvg(out.enc, opts) : ""), [out.enc?.bits, out.enc?.digits, module, height, fg, bg, text]); // eslint-disable-line react-hooks/exhaustive-deps
  const safeName = (s: string) => s.replace(/[^\w.-]+/g, "_").slice(0, 60) || "barcode";
  const name = out.enc ? `${kind}-${safeName(out.enc.digits)}` : kind;

  const lines = bulk.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const results = lines.map((l) => ({ l, ...encode(kind, l, check39, t) }));
  const good = results.filter((r) => r.enc);

  return (
    <div className="space-y-4">
      <Controls>
        <Presets ctl={presets} c={c} className="basis-full" />
        <div className="w-full sm:w-44">
          <Select
            label={t.type}
            value={kind}
            onChange={(v) => pickKind(v as Kind)}
            options={(Object.keys(LABEL) as Kind[]).map((k) => ({ value: k, label: LABEL[k] }))}
          />
        </div>
        <div className="min-w-0 flex-1 sm:min-w-64">
          <Input label={t["hint_" + kind]} value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} />
        </div>
        {kind === "code39" && <Check label={t.check39} v={check39} set={setCheck39} />}
      </Controls>
      <Controls>
        <div className="min-w-40 flex-1">
          <Slider label={t.barWidth} value={module} onChange={setModule} min={1} max={6} showValue formatValue={(x) => `${x}px`} thumbLabel={t.barWidth} />
        </div>
        <div className="min-w-40 flex-1">
          <Slider label={t.height} value={height} onChange={setHeight} min={30} max={200} step={5} showValue thumbLabel={t.height} />
        </div>
        <Field label={t.color} htmlFor="bc-fg">
          <input id="bc-fg" type="color" className="color-input w-16" value={fg} onChange={(e) => setFg(e.target.value)} />
        </Field>
        <Field label={t.background} htmlFor="bc-bg">
          <input id="bc-bg" type="color" className="color-input w-16" value={bg} onChange={(e) => setBg(e.target.value)} />
        </Field>
        <Check label={t.showText} v={text} set={setText} />
      </Controls>
      <ErrorText msg={out.err || null} />
      <Panel className="space-y-4">
        <div className="flex min-h-40 items-center justify-center overflow-auto rounded-xl border border-border bg-surface-section p-4">
          {svg ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt={out.enc?.digits} className="max-w-full" /> : <span className="text-sm text-text-tertiary">{t.empty}</span>}
        </div>
        {out.enc && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="me-auto break-all font-mono text-sm text-text-secondary" dir="ltr">
              {out.enc.digits}
            </span>
            <CopyButton text={out.enc.digits} c={c} />
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(svg, `${name}.svg`, "image/svg+xml")}>
              <Download size={15} aria-hidden="true" />
              SVG
            </Button>
            <Button size="sm" className="gap-1.5" onClick={async () => download(await svgToPng(svg, 2), `${name}.png`)}>
              <Download size={15} aria-hidden="true" />
              PNG
            </Button>
          </div>
        )}
      </Panel>
      <Panel className="space-y-3">
        <Field label={t.bulk} hint={t.bulkHint}>
          <textarea className="code-field min-h-32" dir="ltr" placeholder={[SAMPLE[kind], SAMPLE[kind].replace(/\d(?=\D*$)/, (d) => String((+d + 1) % 10))].join("\n")} value={bulk} onChange={(e) => setBulk(e.target.value)} aria-label={t.bulk} spellCheck={false} />
        </Field>
        {lines.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="me-auto text-sm text-text-secondary">{fmt(t.bulkCount, { ok: good.length, bad: results.length - good.length })}</span>
            <Button
              size="sm"
              isLoading={busy}
              disabled={!good.length}
              className="gap-1.5"
              onClick={async () => {
                setBusy(true);
                try {
                  const { default: JSZip } = await import("jszip");
                  const zip = new JSZip();
                  const used = new Set<string>();
                  for (const r of good) {
                    let f = `${kind}-${safeName(r.enc!.digits)}`;
                    for (let k = 2; used.has(f); k++) f = `${kind}-${safeName(r.enc!.digits)}-${k}`;
                    used.add(f);
                    zip.file(`${f}.svg`, toSvg(r.enc!, opts));
                  }
                  download(await zip.generateAsync({ type: "blob" }), `${kind}-barcodes.zip`);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Download size={15} aria-hidden="true" />
              {c.downloadAll}
            </Button>
          </div>
        )}
        {results.some((r) => !r.enc) && (
          <ErrorText
            variant="panel"
            msg={
              <ul className="space-y-1">
                {results
                  .filter((r) => !r.enc)
                  .slice(0, 20)
                  .map((r, i) => (
                    <li key={i} dir="ltr" className="font-mono">
                      {r.l}
                    </li>
                  ))}
              </ul>
            }
          />
        )}
      </Panel>
      <PresetCards ctl={presets} c={c} className="pt-4" />
    </div>
  );
}
