"use client";
// QR preview with PNG/SVG download for the link and event builders. qrcode is loaded on first render.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Download } from "@/components/icons";
import { Panel, download } from "../kit";

type QrLib = typeof import("qrcode");
let lib: Promise<QrLib> | null = null;
const loadQr = () => (lib ??= import("qrcode").then((m) => (m as unknown as { default?: QrLib }).default ?? m));

export function useQr(payload: string, fg = "#000000", ecc: "L" | "M" | "Q" | "H" = "M") {
  const [png, setPng] = useState("");
  const [svg, setSvg] = useState("");
  const [tooLong, setTooLong] = useState(false);
  useEffect(() => {
    let live = true;
    if (!payload) {
      setPng("");
      setSvg("");
      return;
    }
    const o = { width: 1024, margin: 2, errorCorrectionLevel: ecc, color: { dark: fg, light: "#ffffff" } };
    loadQr()
      .then(async (Q) => {
        const [p, s] = await Promise.all([Q.toDataURL(payload, o), Q.toString(payload, { ...o, type: "svg" })]);
        if (!live) return;
        setPng(p);
        setSvg(s);
        setTooLong(false);
      })
      .catch(() => {
        if (!live) return;
        setPng("");
        setSvg("");
        setTooLong(true);
      });
    return () => {
      live = false;
    };
  }, [payload, fg, ecc]);
  return { png, svg, tooLong };
}

/** QR card: the code, a caption and PNG/SVG downloads. */
export function QrCard({ payload, file, alt, caption, tooLongMsg, fg = "#000000", onFg, colorLabel }: { payload: string; file: string; alt: string; caption?: string; tooLongMsg: string; fg?: string; onFg?: (v: string) => void; colorLabel?: string }) {
  const { png, svg, tooLong } = useQr(payload, fg);
  return (
    <Panel className="flex flex-col items-center gap-3">
      <div className="aspect-square w-full max-w-64">
        {png ? <img src={png} alt={alt} className="h-full w-full rounded-lg" /> : <div className="grid h-full w-full place-items-center rounded-lg bg-surface-section p-4 text-center text-sm text-text-tertiary">{tooLong ? tooLongMsg : ""}</div>}
      </div>
      {caption && (
        <p className="w-full truncate text-center text-xs text-text-tertiary" dir="ltr" title={caption}>
          {caption}
        </p>
      )}
      {onFg && colorLabel && (
        <label className="inline-flex items-center gap-2 text-sm text-text-primary">
          <input type="color" className="color-input w-12" value={fg} onChange={(e) => onFg(e.target.value)} aria-label={colorLabel} />
          {colorLabel}
        </label>
      )}
      <div className="grid w-full grid-cols-2 gap-2">
        <Button size="sm" variant="primary" className="gap-1" disabled={!png} onClick={() => fetch(png).then((r) => r.blob()).then((b) => download(b, `${file}.png`))}>
          <Download size={15} aria-hidden="true" />
          PNG
        </Button>
        <Button size="sm" variant="secondary" className="gap-1" disabled={!svg} onClick={() => download(svg, `${file}.svg`, "image/svg+xml")}>
          <Download size={15} aria-hidden="true" />
          SVG
        </Button>
      </div>
    </Panel>
  );
}
