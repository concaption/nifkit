"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Check, ErrorText, FileDrop, fmt, type ToolProps } from "./kit";
import { FileCard } from "./_pdf-2/file";
import { pptxToHtml } from "./_pdf-2/pptx";
import { Progress, printHtml } from "./_pdf-2/ui";
import { samplePptx } from "./_pdf/sample";
import { paperName, round } from "./_pdf-2/util";

type Result = Awaited<ReturnType<typeof pptxToHtml>>;

export default function PptxToPdf({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [hidden, setHidden] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const urls = useRef<string[]>([]);
  const revoke = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
  };
  useEffect(() => revoke, []);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setBusy(true);
    setErr("");
    (async () => {
      if (!/\.pptx$/i.test(file.name) && file.type !== "application/vnd.openxmlformats-officedocument.presentationml.presentation") throw new Error("type");
      const r = await pptxToHtml(await file.arrayBuffer(), { hidden });
      if (!live) return r.urls.forEach((u) => URL.revokeObjectURL(u));
      revoke();
      urls.current = r.urls;
      setRes(r);
    })()
      .catch((e) => live && setErr(e instanceof Error && e.message === "type" ? t.onlyPptx : t.failed))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [file, hidden, t]);

  // Fit slides to the preview's width (minus the 16px body padding on each side).
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(712);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setBoxW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setBoxW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [res]);
  const zoom = res ? Math.min(1, Math.max(0.2, (Math.min(boxW, 840) - 40) / (res.w * (96 / 72)))) : 1;
  // Zoom is applied to the loaded preview document, so resizing never reloads the iframe.
  const frame = useRef<HTMLIFrameElement>(null);
  const applyZoom = () => frame.current?.contentDocument?.body?.style.setProperty("--z", String(round(zoom, 3)));
  useEffect(applyZoom);
  return (
    <div className="space-y-4">
      {!file ? (
        <FileDrop c={c} accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" onFiles={(f) => setFile(f[0])} hint={t.hint} sample={async () => [await samplePptx()]} />
      ) : (
        <FileCard
          c={c}
          name={file.name}
          size={file.size}
          onChange={() => {
            setFile(null);
            setRes(null);
            revoke();
          }}
        />
      )}
      <Progress text={busy ? c.processing : ""} />
      <ErrorText msg={err} />
      {res && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" size="lg" className="gap-1.5" onClick={() => printHtml(res.html)}>
              <Print size={16} aria-hidden="true" />
              {t.print}
            </Button>
            {(res.total !== res.slides || hidden) && <Check label={t.includeHidden} v={hidden} set={setHidden} />}
            <span className="text-sm text-text-secondary">{t.printHint}</span>
            <span className="ms-auto text-sm tabular-nums text-text-secondary">
              {[
                `${t.slides}: ${res.slides}`,
                `${round(res.w / 72, 2)} × ${round(res.h / 72, 2)} in${(() => {
                  const r = paperName(res.w, res.h) || (Math.abs(res.w / res.h - 16 / 9) < 0.02 ? "16:9" : Math.abs(res.w / res.h - 4 / 3) < 0.02 ? "4:3" : "");
                  return r ? ` (${r})` : "";
                })()}`,
                res.skipped ? `${t.skipped}: ${res.skipped}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <div ref={box}>
            <iframe ref={frame} title={t.preview} srcDoc={res.html} sandbox="allow-same-origin" onLoad={applyZoom} className="h-[28rem] w-full rounded-xl border border-border bg-white sm:h-[40rem]" />
          </div>
          <p className="text-xs text-text-tertiary">
            {t.limits}
            {res.skipped > 0 && ` ${fmt(t.skippedNote, { n: res.skipped })}`}
          </p>
        </>
      )}
    </div>
  );
}
