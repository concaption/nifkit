"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Check, Controls, CopyButton, ErrorText, Field, Panel, Segmented, download, fmt, type ToolProps } from "../kit";
import { complete, ean13Bits, ean8Bits, svgToPng, toSvg, type Encoded } from "./barcode";

type Kind = "ean13" | "ean8" | "upca";

function encode(kind: Kind, raw: string) {
  const len = kind === "ean8" ? 8 : kind === "upca" ? 12 : 13;
  const v = complete(raw, len);
  if (!v.ok) return { v, enc: null as Encoded | null, len };
  const bits = kind === "ean8" ? ean8Bits(v.full) : ean13Bits(kind === "upca" ? "0" + v.full : v.full);
  return { v, enc: { bits, digits: v.full, kind } as Encoded, len };
}

/** Shared UI for the EAN-13/EAN-8 and UPC-A generators. */
export default function BarcodeTool({ t, c, kinds, initial }: ToolProps & { kinds: Kind[]; initial: string }) {
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const [code, setCode] = useState(initial);
  const [module, setModule] = useState(3);
  const [height, setHeight] = useState(90);
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState("#ffffff");
  const [text, setText] = useState(true);
  const [bulk, setBulk] = useState("");
  const [busy, setBusy] = useState(false);
  const opts = { module, height: height * (module / 3), fg, bg, text, quiet: 11 };
  const { v, enc, len } = encode(kind, code);
  const svg = useMemo(() => (enc ? toSvg(enc, opts) : ""), [enc?.digits, enc?.kind, module, height, fg, bg, text]); // eslint-disable-line react-hooks/exhaustive-deps
  const err = !v.ok ? (v.reason === "digits" ? t.errDigits : v.reason === "length" ? fmt(t.errLength, { a: len - 1, b: len }) : fmt(t.errCheck, { d: v.expected ?? "" })) : null;
  const name = enc ? `${kind}-${enc.digits}` : kind;

  const bulkLines = bulk.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const bulkResults = bulkLines.map((l) => ({ l, ...encode(kind, l) }));
  const bulkOk = bulkResults.filter((r) => r.enc);

  return (
    <div className="space-y-4">
      <Controls>
        {kinds.length > 1 && (
          <Field label={t.type}>
            <Segmented size="field" value={kind} onChange={setKind} label={t.type} options={kinds.map((k) => ({ value: k, label: k === "ean13" ? "EAN-13" : k === "ean8" ? "EAN-8" : "UPC-A" }))} />
          </Field>
        )}
        <div className="w-full sm:w-80">
          <Input label={fmt(t.code, { a: len - 1, b: len })} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" dir="ltr" className="font-mono" maxLength={len + 4} />
        </div>
      </Controls>
      <ErrorText msg={err} />
      <Panel className="space-y-4">
        <div className="flex min-h-40 items-center justify-center overflow-auto rounded-xl border border-border bg-surface-section p-4">
          {svg ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt={enc?.digits} className="max-w-full" /> : <span className="text-sm text-text-tertiary">{t.empty}</span>}
        </div>
        {enc && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="me-auto font-mono text-sm text-text-secondary" dir="ltr">
              {enc.digits}
              {kind === "upca" && <span className="ms-3 text-text-tertiary">EAN-13: 0{enc.digits}</span>}
            </span>
            <CopyButton text={enc.digits} c={c} />
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(svg, `${name}.svg`, "image/svg+xml")}>
              <Download size={15} aria-hidden="true" />
              SVG
            </Button>
            <Button size="sm" variant="primary" className="gap-1.5" onClick={async () => download(await svgToPng(svg, 2), `${name}.png`)}>
              <Download size={15} aria-hidden="true" />
              PNG
            </Button>
          </div>
        )}
      </Panel>
      <Controls>
        <div className="min-w-40 flex-1">
          <Slider label={t.barWidth} value={module} onChange={setModule} min={1} max={8} showValue formatValue={(x) => `${x}px`} thumbLabel={t.barWidth} />
        </div>
        <div className="min-w-40 flex-1">
          <Slider label={t.height} value={height} onChange={setHeight} min={30} max={200} step={5} showValue thumbLabel={t.height} />
        </div>
        <label>
          <span className="label">{t.color}</span>
          <input type="color" className="color-input w-16" value={fg} onChange={(e) => setFg(e.target.value)} aria-label={t.color} />
        </label>
        <label>
          <span className="label">{t.background}</span>
          <input type="color" className="color-input w-16" value={bg} onChange={(e) => setBg(e.target.value)} aria-label={t.background} />
        </label>
        <Check label={t.showText} v={text} set={setText} />
      </Controls>
      <Panel className="space-y-3">
        <Field label={t.bulk} hint={t.bulkHint}>
          <textarea className="code-field min-h-32" dir="ltr" value={bulk} onChange={(e) => setBulk(e.target.value)} aria-label={t.bulk} spellCheck={false} />
        </Field>
        {bulkLines.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="me-auto text-sm text-text-secondary">{fmt(t.bulkCount, { ok: bulkOk.length, bad: bulkResults.length - bulkOk.length })}</span>
            <Button
              size="sm"
              variant="primary"
              isLoading={busy}
              disabled={!bulkOk.length}
              className="gap-1.5"
              onClick={async () => {
                setBusy(true);
                try {
                  const { default: JSZip } = await import("jszip");
                  const zip = new JSZip();
                  for (const r of bulkOk) zip.file(`${kind}-${r.enc!.digits}.svg`, toSvg(r.enc!, opts));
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
        {bulkResults.some((r) => !r.enc) && (
          <ErrorText
            variant="panel"
            msg={
              <ul className="space-y-1">
                {bulkResults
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
    </div>
  );
}
