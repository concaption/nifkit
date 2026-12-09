"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Controls, ErrorText, FileDrop, Segmented, baseName, type ToolProps, useResultCard } from "./kit";
import { loadPdfLib, pdfBlob } from "./_pdf/core";
import { addImagePage } from "./_pdf/images";
import { sampleImages } from "./_pdf/sample";
import { move } from "./_pdf/pages";

type Img = { id: number; f: File; url: string; w?: number; h?: number };
const PAPER: Record<string, [number, number]> = { a4: [595, 842], letter: [612, 792], legal: [612, 1008], a5: [420, 595] };
let ids = 0;

export default function ImagesToPdf({ t, c }: ToolProps) {
  const [files, setFiles] = useState<Img[]>([]);
  const res = useResultCard(c, [files]);
  const [size, setSize] = useState("a4");
  const [orient, setOrient] = useState<"auto" | "portrait" | "landscape">("auto");
  const [margin, setMargin] = useState("24");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const live = useRef(files);
  live.current = files;
  useEffect(() => () => live.current.forEach((x) => URL.revokeObjectURL(x.url)), []);

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument } = await loadPdfLib();
      const doc = await PDFDocument.create();
      for (const { f } of files) await addImagePage(doc, f, size, +margin, orient);
      res.show(pdfBlob(await doc.save()), `${files.length === 1 ? baseName(files[0].f.name) : "images"}.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  const pageOf = (x: Img): { pw: number; ph: number } => {
    const iw = x.w ?? 4,
      ih = x.h ?? 3;
    if (size === "fit") return { pw: iw, ph: ih };
    const [a, b] = PAPER[size];
    const land = orient === "landscape" || (orient === "auto" && iw > ih);
    return land ? { pw: b, ph: a } : { pw: a, ph: b };
  };
  const removeAt = (i: number) => {
    URL.revokeObjectURL(files[i].url);
    setFiles(files.filter((_, j) => j !== i));
  };
  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple compact={files.length > 0} accept="image/jpeg,image/png,image/webp,image/gif" sample={files.length ? undefined : () => sampleImages(3)} onFiles={(f) => setFiles([...files, ...f.filter((x) => x.type.startsWith("image/")).map((x) => ({ id: ++ids, f: x, url: URL.createObjectURL(x) }))])} />
      {files.length > 0 && (
        <Controls>
          <Segmented showLabel label={t.pageSize} value={size} onChange={setSize} options={[{ value: "a4", label: "A4" }, { value: "letter", label: "Letter" }, { value: "legal", label: "Legal" }, { value: "a5", label: "A5" }, { value: "fit", label: t.fitImage }]} />
          {size !== "fit" && <Segmented showLabel label={t.orientation} value={orient} onChange={setOrient} options={[{ value: "auto", label: t.auto }, { value: "portrait", label: t.portrait }, { value: "landscape", label: t.landscape }]} />}
          <Segmented showLabel label={t.margin} value={margin} onChange={setMargin} options={[{ value: "0", label: t.none }, { value: "24", label: t.small }, { value: "48", label: t.large }]} />
        </Controls>
      )}
      {files.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {files.map((x, i) => (
            <li key={x.id} className="overflow-hidden rounded-xl border border-border bg-surface-card shadow-xs">
              <div className="grid aspect-[3/4] place-items-center overflow-hidden bg-surface-section p-3">
                {(() => {
                  const { pw, ph } = pageOf(x);
                  const pad = size === "fit" ? 0 : (+margin / pw) * 100;
                  return (
                    <div className={pw > ph ? "w-full" : "h-full"} style={{ aspectRatio: `${pw} / ${ph}` }}>
                      <div className="grid h-full w-full place-items-center bg-white shadow-card ring-1 ring-black/5" style={{ padding: `${pad}%` }}>
                        <img
                          src={x.url}
                          alt=""
                          className="max-h-full max-w-full object-contain"
                          onLoad={(e) => {
                            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                            if (x.w !== w || x.h !== h) setFiles((fs) => fs.map((y) => (y.id === x.id ? { ...y, w, h } : y)));
                          }}
                        />
                      </div>
                    </div>
                  );
                })()}
              </div>
              <div className="flex items-center justify-between gap-1 border-t border-border px-2 py-1">
                <span className="text-xs tabular-nums text-text-secondary">{i + 1}</span>
                <span className="flex">
                  <IconButton label={c.moveUp} size="sm" className="rtl:rotate-180" disabled={i === 0} onClick={() => setFiles(move(files, i, i - 1))}>
                    <ArrowLeft aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.moveDown} size="sm" className="rtl:rotate-180" disabled={i === files.length - 1} onClick={() => setFiles(move(files, i, i + 1))}>
                    <ArrowRight aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.remove} size="sm" variant="danger" onClick={() => removeAt(i)}>
                    <X aria-hidden="true" />
                  </IconButton>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => (files.forEach((x) => URL.revokeObjectURL(x.url)), setFiles([]))}>
            {c.clear}
          </Button>
          <Button size="lg" className="gap-1.5" isLoading={busy} onClick={run}>
            <Download size={16} aria-hidden="true" />
            {t.create}
          </Button>
        </div>
      )}
      <ErrorText msg={err} />
      {res.card}
    </div>
  );
}
