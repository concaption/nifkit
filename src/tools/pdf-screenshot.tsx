"use client";
import { useEffect, useState } from "react";
import { Copy, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, ErrorText, baseName, download, fmt, type ToolProps } from "./kit";
import { canvasBlob, renderPage } from "./_pdf/core";
import { OverlayPage, OverlayShell, oid, type Geom, type Obj } from "./_pdf/overlay";
import { usePdfjs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

export default function PdfScreenshot({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const [page, setPage] = useState(0);
  const [region, setRegion] = useState<Obj | null>(null);
  const [scale, setScale] = useState("3");
  const [transparent, setTransparent] = useState(false);
  const [shot, setShot] = useState<{ blob: Blob; url: string; w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.url)), [shot]);
  useEffect(() => setRegion(null), [page, pdf.version]);

  const create = (g: Geom): Obj | null => (g.w > 4 && g.h > 4 ? { id: oid(), page, kind: "rect", role: "box", x: g.x, y: g.y, w: g.w, h: g.h, stroke: "#2563eb", width: 1, fill: "#2563eb", opacity: 0.15 } : null);

  const capture = async () => {
    if (!doc) return;
    setBusy(true);
    setErr("");
    try {
      const s = +scale;
      const full = await renderPage(doc, page + 1, s, { background: transparent ? "rgba(0,0,0,0)" : "#fff" });
      const r = region ?? { x: 0, y: 0, w: full.width / s, h: full.height / s };
      const out = document.createElement("canvas");
      out.width = Math.max(1, Math.round(r.w * s));
      out.height = Math.max(1, Math.round(r.h * s));
      out.getContext("2d")!.drawImage(full, Math.round(r.x * s), Math.round(r.y * s), out.width, out.height, 0, 0, out.width, out.height);
      full.width = full.height = 0;
      const blob = await canvasBlob(out, "image/png");
      setShot({ blob, url: URL.createObjectURL(blob), w: out.width, h: out.height });
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  const copy = async () => {
    if (!shot) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": shot.blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setErr(t.copyFailed);
    }
  };
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {doc && pdf.ready && (
        <>
          <OverlayShell
            page={page}
            setPage={setPage}
            total={pdf.pages}
            t={t}
            selected={null}
            onDelete={() => setRegion(null)}
            onDeselect={() => setRegion(null)}
            side={
              <div className="panel space-y-3">
                <p className="text-sm text-text-secondary">{region ? fmt(t.regionSize, { w: Math.round(region.w * +scale), h: Math.round(region.h * +scale) }) : t.hint}</p>
                <Select label={t.resolution} value={scale} onChange={setScale} options={["1", "2", "3", "4", "6"].map((v) => ({ value: v, label: `${+v * 72} DPI (${v}x)` }))} />
                <Check label={t.transparent} v={transparent} set={setTransparent} />
                <div className="flex flex-wrap gap-2">
                  <Button variant={shot ? "secondary" : "primary"} isLoading={busy} onClick={capture}>
                    {region ? t.captureRegion : t.captureFull}
                  </Button>
                  {region && (
                    <Button variant="ghost" onClick={() => setRegion(null)}>
                      {c.clear}
                    </Button>
                  )}
                </div>
                {shot && (
                  <div className="space-y-3 border-t border-border pt-3" aria-live="polite">
                    <div className="grid max-h-64 place-items-center overflow-auto rounded-xl bg-surface-section p-2">
                      <img src={shot.url} alt="" className="max-w-full border border-border shadow-card" />
                    </div>
                    <p className="text-xs text-text-secondary tabular-nums" dir="ltr">
                      {shot.w} x {shot.h} px
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button className="gap-1.5" onClick={() => download(shot.blob, `${baseName(pdf.file!.name)}-p${page + 1}.png`)}>
                        <Download size={15} aria-hidden="true" />
                        {c.download}
                      </Button>
                      <Button variant="secondary" className="gap-1.5" onClick={copy}>
                        <Copy size={15} aria-hidden="true" />
                        {copied ? c.copied : c.copy}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            }
          >
            <OverlayPage doc={doc} page={page} objs={region ? [region] : []} selected={region?.id ?? null} onSelect={() => undefined} onChange={(_, p) => setRegion((r) => (r ? { ...r, ...p } : r))} onAdd={setRegion} mode="drag" create={create} preview={{ fill: "#2563eb", color: "#2563eb", opacity: 0.2 }} />
          </OverlayShell>
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
