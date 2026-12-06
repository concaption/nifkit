"use client";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, ImagePlus, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { ColorField, ErrorText, Panel, PresetCards, Presets, download, usePresets, type ToolProps } from "./kit";

type Ecc = "L" | "M" | "Q" | "H";

/** WCAG relative luminance of a #rrggbb colour. */
function lum(hex: string) {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}

const KEY = "nifkit:qr";

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

/** Draws the logo in the middle of the QR PNG on a padded square in the background colour (about 22% of the width). */
async function withLogoPng(qr: string, logo: string, bg: string | null) {
  const [q, l] = await Promise.all([loadImg(qr), loadImg(logo)]);
  const cv = document.createElement("canvas");
  cv.width = q.width;
  cv.height = q.height;
  const x = cv.getContext("2d")!;
  x.drawImage(q, 0, 0);
  const box = Math.round(q.width * 0.22);
  const pad = Math.round(box * 0.12);
  const o = Math.round((q.width - box) / 2);
  x.fillStyle = bg ?? "#ffffff";
  x.beginPath();
  x.roundRect(o - pad, o - pad, box + pad * 2, box + pad * 2, pad);
  x.fill();
  const r = Math.min(box / l.width, box / l.height);
  const w = l.width * r,
    h = l.height * r;
  x.drawImage(l, o + (box - w) / 2, o + (box - h) / 2, w, h);
  return cv.toDataURL("image/png");
}

/** Same logo placement inside the SVG (viewBox is in modules). */
function withLogoSvg(svg: string, logo: string, bg: string | null) {
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!m) return svg;
  const W = +m[1];
  const box = W * 0.22,
    pad = box * 0.12,
    o = (W - box) / 2;
  const add = `<rect x="${o - pad}" y="${o - pad}" width="${box + pad * 2}" height="${box + pad * 2}" rx="${pad}" fill="${bg ?? "#ffffff"}"/><image href="${logo}" x="${o}" y="${o}" width="${box}" height="${box}" preserveAspectRatio="xMidYMid meet"/>`;
  return svg.replace(/<\/svg>\s*$/, `${add}</svg>`);
}

/** Text that is clearly a bare domain, email or phone number, and the URI form scanners act on. */
function suggestScheme(s: string): { kind: "https" | "mailto" | "tel"; value: string } | null {
  const v = s.trim();
  if (!v || /^[a-z][a-z0-9+.-]*:/i.test(v)) return null;
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v)) return { kind: "mailto", value: `mailto:${v}` };
  if (/^\+?[\d\s().-]{7,}$/.test(v) && (v.match(/\d/g) ?? []).length >= 7) return { kind: "tel", value: `tel:${v.replace(/[\s().-]/g, "")}` };
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(v)) return { kind: "https", value: `https://${v}` };
  return null;
}

export default function QrCodeGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState("https://example.com");
  const [size, setSize] = useState("512");
  const [margin, setMargin] = useState(2);
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState<string | null>("#ffffff");
  const [logo, setLogo] = useState("");
  const [loc, setLoc] = useState("en");
  const fileRef = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);
  const [ecc, setEcc] = useState<Ecc>("M");
  const [png, setPng] = useState("");
  const [svg, setSvg] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  // Style settings come back on the next visit (not the content).
  useEffect(() => {
    setLoc(location.pathname.split("/")[1] || "en");
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || "{}");
      if (["256", "512", "1024", "2048"].includes(d.size)) setSize(d.size);
      if (typeof d.margin === "number") setMargin(d.margin);
      if (/^#[0-9a-f]{6}$/i.test(d.fg)) setFg(d.fg);
      if (d.bg === null || /^#[0-9a-f]{6}$/i.test(d.bg)) setBg(d.bg);
      if (["L", "M", "Q", "H"].includes(d.ecc)) setEcc(d.ecc);
    } catch {}
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ size, margin, fg, bg, ecc }));
    } catch {}
  }, [size, margin, fg, bg, ecc]);
  // After the saved-style effect, so a ?preset= link wins over the last visit's style.
  const presets = usePresets(
    [
      { id: "screen", label: t.pScreen, hint: t.pScreenHint, values: { size: "512", margin: 2, ecc: "M" } },
      { id: "card", label: t.pCard, hint: t.pCardHint, values: { size: "1024", margin: 2, ecc: "Q" } },
      { id: "print", label: t.pPrint, hint: t.pPrintHint, values: { size: "2048", margin: 4, ecc: "Q" } },
      { id: "outdoor", label: t.pOutdoor, hint: t.pOutdoorHint, values: { size: "2048", margin: 4, ecc: "H" } },
    ],
    { size: [size, setSize], margin: [margin, setMargin], ecc: [ecc, setEcc] },
  );

  const pickLogo = (f?: File) => {
    if (!f || !f.type.startsWith("image/")) return;
    const r = new FileReader();
    r.onload = () => setLogo(String(r.result));
    r.readAsDataURL(f);
  };
  // A logo covers modules, so it always uses the strongest error correction.
  const level: Ecc = logo ? "H" : ecc;

  useEffect(() => {
    if (!text) {
      setPng("");
      setSvg("");
      setErr("");
      return;
    }
    let live = true;
    const o = { width: +size, margin, errorCorrectionLevel: level, color: { dark: fg, light: bg ?? "#ffffff00" } };
    Promise.all([QRCode.toDataURL(text, o), QRCode.toString(text, { ...o, type: "svg" })])
      .then(async ([p, s]) => {
        if (logo) {
          p = await withLogoPng(p, logo, bg);
          s = withLogoSvg(s, logo, bg);
        }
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
  }, [text, size, margin, fg, bg, level, logo, t.tooLong]);

  const [l1, l2] = [lum(fg), lum(bg ?? "#ffffff")];
  const fix = suggestScheme(text);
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
      <Panel className="space-y-3 lg:col-start-1">
        <Presets ctl={presets} c={c} />
        <div>
        <Textarea label={t.content} className="min-h-24 resize-y text-sm" dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} />
        <p className="mt-1 text-xs text-text-tertiary">{`${[...text].length} ${t.chars}`}</p>
        {fix && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-text-secondary">
            {t[`fix_${fix.kind}`]}
            <Button type="button" size="sm" variant="secondary" onClick={() => setText(fix.value)}>
              <span dir="ltr">{fix.value.length > 32 ? fix.value.slice(0, 31) + "…" : fix.value}</span>
            </Button>
          </p>
        )}
        <ErrorText msg={err} />
        <p className="mt-3 text-[13px] text-text-secondary">
          {t.otherKinds}{" "}
          {(
            [
              ["wifi-qr", t.kindWifi],
              ["vcard-qr", t.kindContact],
              ["event-qr-generator", t.kindEvent],
            ] as const
          ).map(([slug, label], i) => (
            <span key={slug}>
              {i > 0 && " · "}
              <a className="font-medium text-brand-primary underline-offset-2 hover:underline" href={`/${loc}/${slug}/`}>
                {label}
              </a>
            </span>
          ))}
        </p>
        </div>
      </Panel>
      <Panel className="flex flex-col items-center gap-3 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {png ? (
          <img src={png} alt={t.previewAlt} className="aspect-square w-full max-w-72 rounded-lg border border-border bg-[repeating-conic-gradient(#e4e4e7_0_25%,#fff_0_50%)] bg-[length:16px_16px]" />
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
            value={level}
            disabled={!!logo}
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
        <div className="grid gap-4 sm:grid-cols-2">
          <ColorField label={t.foreground} value={fg} onChange={setFg} />
          <ColorField label={t.background} value={bg} onChange={setBg} allowNone noneLabel={t.transparent} />
        </div>
        <div>
          <p className="label">{t.logo}</p>
          <div className="flex flex-wrap items-center gap-2">
            {logo && <img src={logo} alt="" className="size-10 rounded-md border border-border object-contain" />}
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={15} aria-hidden="true" />
              {logo ? t.changeLogo : t.addLogo}
            </Button>
            {logo && (
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setLogo("")}>
                <X size={15} aria-hidden="true" />
                {t.removeLogo}
              </Button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                pickLogo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          <p className="mt-1 text-xs text-text-tertiary">{t.logoHint}</p>
        </div>
        {lowContrast && <p className="text-sm text-semantic-warning">{t.lowContrast}</p>}
      </Panel>
      <PresetCards ctl={presets} c={c} className="lg:col-start-1" />
    </div>
  );
}
