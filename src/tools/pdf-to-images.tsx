"use client";
import { useEffect, useRef, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, FileDrop, MoreOptions, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { parseRanges, pdfjs } from "./pdf";
import { EXT, encode, fitSize, makeCanvas, zipBlobs } from "./_image/img";
import { FormatPicker } from "./_image/ui";

type Page = { n: number; blob: Blob; url: string; w: number; h: number };

export default function PdfToImages({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [total, setTotal] = useState(0);
  const [password, setPassword] = useState("");
  const [needPw, setNeedPw] = useState(false);
  const [dpi, setDpi] = useState("150");
  const [custom, setCustom] = useState<number | null>(220);
  const [range, setRange] = useState("");
  const [type, setType] = useState("image/png");
  const [quality, setQuality] = useState(90);
  const [transparent, setTransparent] = useState(false);
  const [pages, setPages] = useState<Page[]>([]);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [capped, setCapped] = useState(false);
  const cancel = useRef(false);

  const urls = useRef<string[]>([]);
  const revoke = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
  };
  useEffect(() => revoke, []);

  const open = async (f: File, pw = "") => {
    const lib = await pdfjs();
    return lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), password: pw || undefined }).promise;
  };

  const pick = async (f: File) => {
    setFile(f);
    revoke();
    setPages([]);
    setErr("");
    setNeedPw(false);
    setTotal(0);
    try {
      const doc = await open(f);
      setTotal(doc.numPages);
      doc.destroy();
    } catch (e) {
      if ((e as { name?: string })?.name === "PasswordException") setNeedPw(true);
      else setErr(t.badPdf);
    }
  };

  const run = async () => {
    if (!file) return;
    setErr("");
    revoke();
    setPages([]);
    setCapped(false);
    cancel.current = false;
    try {
      const doc = await open(file, password);
      setNeedPw(false);
      setTotal(doc.numPages);
      let list: number[];
      try {
        list = range.trim() ? parseRanges(range, doc.numPages) : Array.from({ length: doc.numPages }, (_, i) => i);
      } catch (e) {
        setErr(fmt(t.badRange, { part: e instanceof Error ? e.message : "" }));
        return;
      }
      const scale = (dpi === "custom" ? custom ?? 150 : +dpi) / 72;
      const out: Page[] = [];
      for (let k = 0; k < list.length; k++) {
        if (cancel.current) break;
        setProgress(`${k + 1} / ${list.length}`);
        const page = await doc.getPage(list[k] + 1);
        const vp0 = page.getViewport({ scale });
        // Keep each page inside the browser's canvas limit.
        const fit = fitSize(Math.floor(vp0.width), Math.floor(vp0.height));
        if (fit.s < 1) setCapped(true);
        const vp = page.getViewport({ scale: scale * fit.s });
        const cv = makeCanvas(Math.floor(vp.width), Math.floor(vp.height));
        const g = cv.getContext("2d")!;
        if (!(transparent && type === "image/png")) {
          g.fillStyle = "#ffffff";
          g.fillRect(0, 0, cv.width, cv.height);
        }
        await page.render({ canvasContext: g, viewport: vp, background: transparent && type === "image/png" ? "rgba(0,0,0,0)" : undefined }).promise;
        const blob = await encode(cv, type, quality / 100);
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        out.push({ n: list[k] + 1, blob, url, w: cv.width, h: cv.height });
        setPages([...out]);
        page.cleanup();
      }
      doc.destroy();
    } catch (e) {
      if ((e as { name?: string })?.name === "PasswordException") {
        setNeedPw(true);
        setErr(password ? t.wrongPassword : "");
      } else setErr(e instanceof Error && e.message === "unsupported" ? t.unsupported : t.badPdf);
    }
    setProgress("");
  };

  const ext = EXT[type];
  const name = (p: Page) => `${baseName(file?.name ?? "page")}-${String(p.n).padStart(3, "0")}.${ext}`;
  const totalSize = pages.reduce((a, p) => a + p.blob.size, 0);

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept="application/pdf,.pdf" onFiles={(f) => f[0] && pick(f[0])} compact={!!file} sample={file ? undefined : async () => [await (await import("./_pdf/sample")).samplePdf({ pages: 3, photo: true })]} hint={file ? `${file.name} · ${formatBytes(file.size)}${total ? ` · ${fmt(t.pageCount, { n: total })}` : ""}` : undefined} />
      {file && (
        <>
          <Controls>
            <Select
              label={t.resolution}
              value={dpi}
              onChange={setDpi}
              containerClassName="w-44"
              options={[...["72", "96", "150", "200", "300", "600"].map((d) => ({ value: d, label: `${d} DPI` })), { value: "custom", label: t.custom }]}
            />
            {dpi === "custom" && <NumberField label="DPI" value={custom} onChange={setCustom} min={36} max={1200} className="w-32" />}
            <FormatPicker t={t} type={type} setType={setType} quality={quality} setQuality={setQuality} />
            {needPw && (
              <div className="w-full sm:w-56">
                <Input label={t.password} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
              </div>
            )}
            {progress ? (
              <Button variant="secondary" onClick={() => (cancel.current = true)}>
                {t.stop}
              </Button>
            ) : (
              <Button variant={pages.length ? "secondary" : "primary"} onClick={run} disabled={needPw && !password}>
                {t.convert}
              </Button>
            )}
            <MoreOptions c={c} className="basis-full">
              <div className="w-full sm:w-56">
                <Input label={t.pages} value={range} onChange={(e) => setRange(e.target.value)} placeholder={t.allPages} dir="ltr" />
              </div>
              {type === "image/png" && <Check label={t.transparent} v={transparent} set={setTransparent} />}
            </MoreOptions>
          </Controls>
          {needPw && !err && <p className="text-sm text-text-secondary">{t.needPassword}</p>}
          {progress && (
            <p className="text-sm text-text-secondary tabular-nums" aria-live="polite">
              {c.processing} {progress}
            </p>
          )}
          {capped && <p className="text-xs text-semantic-warning">{t.capped}</p>}
          <ErrorText msg={err} />
          {pages.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-text-secondary tabular-nums">
                  {fmt(t.pageCount, { n: pages.length })} · {formatBytes(totalSize)}
                </span>
                <Button variant="primary" className="gap-1.5" disabled={!!progress} onClick={async () => download(await zipBlobs(pages.map((p) => ({ name: name(p), blob: p.blob }))), `${baseName(file.name)}-images.zip`)}>
                  <Download size={16} aria-hidden="true" />
                  {t.downloadZip}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {pages.map((p) => (
                  <button key={p.n} type="button" onClick={() => download(p.blob, name(p))} className="group overflow-hidden rounded-xl border border-border bg-surface-card text-start shadow-xs hover:border-brand-primary">
                    <img src={p.url} alt="" className="aspect-[3/4] w-full bg-surface-section object-contain" />
                    <span className="block px-2 py-1 text-xs text-text-secondary group-hover:text-brand-primary tabular-nums">
                      {p.n} · {p.w}×{p.h} · {formatBytes(p.blob.size)}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
