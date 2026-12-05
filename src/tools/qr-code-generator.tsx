"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { ErrorText, Field, Panel, download, type ToolProps } from "./kit";

type Ecc = "L" | "M" | "Q" | "H";

/** WCAG relative luminance of a #rrggbb colour. */
function lum(hex: string) {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}

export default function QrCodeGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState("https://example.com");
  const [size, setSize] = useState("512");
  const [margin, setMargin] = useState(2);
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState("#ffffff");
  const [ecc, setEcc] = useState<Ecc>("M");
  const [png, setPng] = useState("");
  const [svg, setSvg] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!text) {
      setPng("");
      setSvg("");
      setErr("");
      return;
    }
    let live = true;
    const o = { width: +size, margin, errorCorrectionLevel: ecc, color: { dark: fg, light: bg } };
    Promise.all([QRCode.toDataURL(text, o), QRCode.toString(text, { ...o, type: "svg" })])
      .then(([p, s]) => {
        if (!live) return;
        setPng(p);
        setSvg(s);
        setErr("");
      })
      .catch(() => {
        if (!live) return;
        setPng("");
        setSvg("");
        setErr(t.tooLong);
      });
    return () => {
      live = false;
    };
  }, [text, size, margin, fg, bg, ecc, t.tooLong]);

  const [l1, l2] = [lum(fg), lum(bg)];
  const lowContrast = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) < 3 || l1 > l2;
  const pngBlob = () => fetch(png).then((r) => r.blob());
  const copyPng = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob() })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setErr(t.copyFailed);
    }
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
      <Panel className="lg:col-start-1">
        <Textarea label={t.content} className="min-h-24 resize-y text-sm" dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} />
        <p className="mt-1 text-xs text-text-tertiary">{`${[...text].length} ${t.chars}`}</p>
        <ErrorText msg={err} />
      </Panel>
      <Panel className="flex flex-col items-center gap-3 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {png ? (
          <img src={png} alt={t.previewAlt} className="aspect-square w-full max-w-72 rounded-lg border border-border" />
        ) : (
          <div className="aspect-square w-full max-w-72 rounded-lg bg-surface-section" />
        )}
        <div className="grid w-full grid-cols-2 gap-2">
          <Button type="button" className="gap-1.5" disabled={!png} onClick={() => pngBlob().then((b) => download(b, "qr-code.png"))}>
            <Download size={15} aria-hidden="true" />
            PNG
          </Button>
          <Button type="button" variant="secondary" className="gap-1.5" disabled={!svg} onClick={() => download(svg, "qr-code.svg", "image/svg+xml")}>
            <Download size={15} aria-hidden="true" />
            SVG
          </Button>
        </div>
        <Button type="button" variant="ghost" size="sm" className="w-full gap-1.5" disabled={!png} onClick={copyPng}>
          <Copy size={15} aria-hidden="true" />
          {copied ? c.copied : t.copyImage}
        </Button>
      </Panel>
      <Panel className="space-y-4 lg:col-start-1">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select className="py-2.5 text-sm"
            label={t.size}
            value={size}
            onChange={setSize}
            options={[256, 512, 1024, 2048].map((s) => ({ value: String(s), label: `${s} × ${s} px` }))}
          />
          <Select className="py-2.5 text-sm"
            label={t.errorCorrection}
            value={ecc}
            onChange={(v) => setEcc(v as Ecc)}
            options={[
              { value: "L", label: `L - 7% (${t.eccL})` },
              { value: "M", label: `M - 15% (${t.eccM})` },
              { value: "Q", label: `Q - 25% (${t.eccQ})` },
              { value: "H", label: `H - 30% (${t.eccH})` },
            ]}
          />
        </div>
        <Slider label={t.margin} min={0} max={10} step={1} value={margin} onChange={setMargin} showValue thumbLabel={t.margin} />
        <div className="grid grid-cols-2 gap-4">
          <Field label={t.foreground} htmlFor="qr-fg">
            <input id="qr-fg" type="color" className="color-input w-full" value={fg} onChange={(e) => setFg(e.target.value)} />
          </Field>
          <Field label={t.background} htmlFor="qr-bg">
            <input id="qr-bg" type="color" className="color-input w-full" value={bg} onChange={(e) => setBg(e.target.value)} />
          </Field>
        </div>
        {lowContrast && <p className="text-sm text-semantic-warning">{t.lowContrast}</p>}
      </Panel>
    </div>
  );
}
