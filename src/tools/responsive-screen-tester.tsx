"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { ExternalLink, RefreshCw, RotateCw } from "@/components/icons";
import { Check, Controls, ErrorText, Field, Segmented, fmt, type ToolProps } from "./kit";
import { Sl } from "./_frontend/ui";

type Dev = { id: string; name: string; w: number; h: number; kind: "phone" | "tablet" | "desktop" };
const DEVICES: Dev[] = [
  { id: "se", name: "iPhone SE", w: 375, h: 667, kind: "phone" },
  { id: "ip15", name: "iPhone 15", w: 393, h: 852, kind: "phone" },
  { id: "ip15pm", name: "iPhone 15 Pro Max", w: 430, h: 932, kind: "phone" },
  { id: "pixel", name: "Pixel 8", w: 412, h: 915, kind: "phone" },
  { id: "s24", name: "Galaxy S24", w: 360, h: 780, kind: "phone" },
  { id: "fold", name: "Galaxy Z Fold (folded)", w: 344, h: 882, kind: "phone" },
  { id: "mini", name: "iPad mini", w: 768, h: 1024, kind: "tablet" },
  { id: "air", name: "iPad Air", w: 820, h: 1180, kind: "tablet" },
  { id: "pro", name: "iPad Pro 12.9", w: 1024, h: 1366, kind: "tablet" },
  { id: "laptop", name: "Laptop", w: 1366, h: 768, kind: "desktop" },
  { id: "mbp", name: "MacBook Pro 14", w: 1512, h: 982, kind: "desktop" },
  { id: "fhd", name: "Desktop 1080p", w: 1920, h: 1080, kind: "desktop" },
];

function normalize(u: string) {
  const s = u.trim();
  if (!s) return "";
  const withProto = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : (/^(localhost|127\.|\d+\.\d+\.\d+\.\d+)/.test(s) ? "http://" : "https://") + s;
  try {
    const url = new URL(withProto);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

export default function ResponsiveScreenTester({ t }: ToolProps) {
  const [input, setInput] = useState("https://example.com");
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<string[]>(["ip15", "mini", "laptop"]);
  const [custom, setCustom] = useState(false);
  const [cw, setCw] = useState(1280);
  const [ch, setCh] = useState(800);
  const [land, setLand] = useState(false);
  const [zoom, setZoom] = useState(0.5);
  const [filter, setFilter] = useState<"all" | Dev["kind"]>("all");
  const [nonce, setNonce] = useState(0);
  const err = input && !normalize(input) ? t.badUrl : null;

  const shown: Dev[] = [...DEVICES.filter((d) => picked.includes(d.id)), ...(custom ? [{ id: "custom", name: t.custom, w: cw, h: ch, kind: "desktop" as const }] : [])];
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);

  return (
    <div className="space-y-4">
      <form
        className="panel flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const u = normalize(input);
          if (u) (setUrl(u), setNonce((n) => n + 1));
        }}
      >
        <Field label={t.url} className="min-w-0 flex-1 basis-64">
          <input className="field" dir="ltr" type="text" inputMode="url" value={input} onChange={(e) => setInput(e.target.value)} placeholder="https://your-site.com" aria-label={t.url} spellCheck={false} />
        </Field>
        <Button type="submit" variant="primary" disabled={!normalize(input)}>
          {t.load}
        </Button>
        {url && (
          <>
            <Button type="button" variant="secondary" className="gap-1.5" onClick={() => setNonce((n) => n + 1)}>
              <RefreshCw size={15} aria-hidden="true" />
              {t.reload}
            </Button>
            <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-brand-primary hover:bg-brand-primary-light">
              <ExternalLink size={15} aria-hidden="true" />
              {t.openTab}
            </a>
          </>
        )}
      </form>
      <ErrorText msg={err} />
      <Controls>
        <div className="min-w-0 basis-full space-y-2">
          <Segmented label={t.filter} value={filter} onChange={setFilter} options={[{ value: "all", label: t.all }, { value: "phone", label: t.phones }, { value: "tablet", label: t.tablets }, { value: "desktop", label: t.desktops }]} />
          <div className="flex flex-wrap gap-1.5">
            {DEVICES.filter((d) => filter === "all" || d.kind === filter).map((d) => (
              <button key={d.id} type="button" aria-pressed={picked.includes(d.id)} onClick={() => toggle(d.id)} className={`rounded-lg border px-2.5 py-1 text-[13px] transition-colors focus-visible:shadow-focus focus-visible:outline-none ${picked.includes(d.id) ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border text-text-secondary hover:border-border-hover"}`}>
                {d.name} <span className="font-mono text-[11px] opacity-70" dir="ltr">{d.w}x{d.h}</span>
              </button>
            ))}
          </div>
        </div>
        <Check label={t.custom} v={custom} set={setCustom} />
        {custom && (
          <>
            <NumberField label={t.width} value={cw} min={200} max={3840} suffix="px" onChange={(v) => v && setCw(v)} className="w-32" />
            <NumberField label={t.height} value={ch} min={200} max={3000} suffix="px" onChange={(v) => v && setCh(v)} className="w-32" />
          </>
        )}
        <Button variant="secondary" className="gap-1.5" onClick={() => setLand(!land)} aria-pressed={land}>
          <RotateCw size={15} aria-hidden="true" />
          {land ? t.landscape : t.portrait}
        </Button>
        <div className="w-56">
          <Sl label={t.zoom} v={zoom} set={setZoom} min={0.2} max={1} step={0.05} unit="x" />
        </div>
      </Controls>
      <p className="text-xs text-text-tertiary">{t.frameNote}</p>
      {!url ? (
        <div className="grid min-h-48 place-items-center rounded-2xl border border-dashed border-border text-sm text-text-tertiary">{t.empty}</div>
      ) : (
        <div className="flex flex-wrap items-start gap-6 overflow-x-auto pb-2">
          {shown.map((d) => {
            const rot = land && d.kind !== "desktop";
            const w = rot ? d.h : d.w;
            const h = rot ? d.w : d.h;
            return (
              <figure key={d.id} className="shrink-0 space-y-2">
                <figcaption className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-text-primary">{d.name}</span>
                  <span className="font-mono text-xs text-text-tertiary" dir="ltr">
                    {w} x {h}
                  </span>
                </figcaption>
                <div dir="ltr" className="overflow-hidden rounded-xl border-4 border-text-primary/80 bg-white shadow-card" style={{ width: w * zoom + 8, height: h * zoom + 8 }}>
                  <iframe
                    key={`${nonce}-${w}`}
                    src={url}
                    title={fmt(t.frameTitle, { device: d.name })}
                    width={w}
                    height={h}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
                    className="origin-top-left border-0"
                    style={{ transform: `scale(${zoom})`, width: w, height: h }}
                  />
                </div>
              </figure>
            );
          })}
        </div>
      )}
    </div>
  );
}
