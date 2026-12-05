"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Camera, ExternalLink, Sparkles, StopCircle } from "@/components/icons";
import { CopyButton, ErrorText, FileDrop, Panel, Segmented, fmt, formatBytes, type ToolProps } from "./kit";
import { decodeCanvas, decodeFile, type Hit } from "./_utilities-2/qrdecode";

type Result = Hit & { source: string; at: number };

function describe(text: string, t: Record<string, string>): { kind: string; link?: string; extra?: string } {
  if (/^https?:\/\//i.test(text)) return { kind: t.kindUrl, link: text };
  if (/^WIFI:/i.test(text)) {
    const get = (k: string) => text.match(new RegExp(`[:;]${k}:((?:\\\\.|[^;])*)`))?.[1]?.replace(/\\(.)/g, "$1") ?? "";
    return { kind: t.kindWifi, extra: fmt(t.wifiInfo, { ssid: get("S"), pass: get("P") || "-", sec: get("T") || "-" }) };
  }
  if (/^mailto:/i.test(text)) return { kind: t.kindEmail, link: text };
  if (/^tel:/i.test(text)) return { kind: t.kindPhone, link: text };
  if (/^BEGIN:VCARD/i.test(text)) return { kind: t.kindContact };
  if (/^BEGIN:VEVENT|^BEGIN:VCALENDAR/i.test(text)) return { kind: t.kindEvent };
  return { kind: t.kindText };
}

export default function QrScanner({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"image" | "camera">("image");
  const [results, setResults] = useState<Result[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const last = useRef("");

  const add = useCallback((hits: Hit[], source: string) => {
    setResults((r) => [...hits.map((h) => ({ ...h, source, at: Date.now() })), ...r].slice(0, 50));
  }, []);

  const scanFiles = async (files: File[]) => {
    setErr(null);
    setBusy(true);
    try {
      for (const f of files) {
        try {
          const hits = await decodeFile(f);
          if (hits.length) add(hits, `${f.name || t.pasted} (${formatBytes(f.size)})`);
          else setErr(fmt(t.notFound, { name: f.name || t.pasted }));
        } catch {
          setErr(fmt(t.badImage, { name: f.name || t.pasted }));
        }
      }
    } finally {
      setBusy(false);
    }
  };

  // Builds a QR code on a canvas and scans it, so a first-time visitor sees what a result looks like.
  const trySample = async () => {
    setErr(null);
    setBusy(true);
    try {
      const QRCode = (await import("qrcode")).default;
      const cv = document.createElement("canvas");
      await QRCode.toCanvas(cv, "https://example.com/menu", { margin: 4, width: 360 });
      add(await decodeCanvas(cv), t.sample);
    } catch {
      setErr(t.sampleFailed);
    } finally {
      setBusy(false);
    }
  };

  // Paste an image (e.g. a screenshot) anywhere on the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (files.length) void scanFiles(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    setLive(false);
  }, []);

  const start = async () => {
    setErr(null);
    if (!navigator.mediaDevices?.getUserMedia) return setErr(t.noCamera);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      stream.current = s;
      last.current = "";
      setLive(true);
    } catch {
      setErr(t.cameraDenied);
    }
  };

  useEffect(() => {
    if (!live || !video.current || !stream.current) return;
    const v = video.current;
    v.srcObject = stream.current;
    void v.play().catch(() => {});
    const cv = document.createElement("canvas");
    let alive = true;
    let timer = 0;
    const tick = async () => {
      if (!alive) return;
      if (v.readyState >= 2 && v.videoWidth) {
        const s = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight));
        cv.width = Math.round(v.videoWidth * s);
        cv.height = Math.round(v.videoHeight * s);
        cv.getContext("2d", { willReadFrequently: true })!.drawImage(v, 0, 0, cv.width, cv.height);
        const hits = await decodeCanvas(cv, false);
        const fresh = hits.filter((h) => h.text !== last.current);
        if (fresh.length) {
          last.current = fresh[0].text;
          add(fresh, t.camera);
          navigator.vibrate?.(60);
        }
      }
      if (alive) timer = window.setTimeout(tick, 250);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [live, add, t.camera]);

  useEffect(() => stop, [stop]);
  useEffect(() => {
    if (mode === "image") stop();
  }, [mode, stop]);

  return (
    <div className="space-y-4">
      <Segmented
        value={mode}
        onChange={setMode}
        label={t.source}
        options={[
          { value: "image", label: t.fromImage },
          { value: "camera", label: t.fromCamera },
        ]}
      />
      {mode === "image" ? (
        <>
          <FileDrop accept="image/*" multiple onFiles={scanFiles} c={c} hint={t.dropHint} />
          <div className="flex min-h-9 flex-wrap items-center gap-3">
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={trySample} disabled={busy}>
              <Sparkles size={15} aria-hidden="true" />
              {t.trySample}
            </Button>
            {busy && <p className="text-sm text-text-secondary" aria-live="polite">{c.processing}</p>}
          </div>
        </>
      ) : (
        <Panel className="space-y-3">
          <div className="relative mx-auto aspect-[4/3] w-full max-w-xl overflow-hidden rounded-xl bg-surface-section">
            {live ? (
              <>
                <video ref={video} className="h-full w-full object-cover" playsInline muted aria-label={t.camera} />
                <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgb(0_0_0/0.25)]" />
              </>
            ) : (
              <div className="grid h-full place-items-center p-6 text-center text-sm text-text-tertiary">{t.cameraIdle}</div>
            )}
          </div>
          <div className="flex justify-center">
            {live ? (
              <Button variant="secondary" className="gap-1.5" onClick={stop}>
                <StopCircle size={16} aria-hidden="true" />
                {t.stop}
              </Button>
            ) : (
              <Button variant="primary" className="gap-1.5" onClick={start}>
                <Camera size={16} aria-hidden="true" />
                {t.start}
              </Button>
            )}
          </div>
        </Panel>
      )}
      <ErrorText msg={err} />
      {results.length > 0 && (
        <div className="space-y-3" aria-live="polite">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-text-primary">{fmt(t.found, { n: results.length })}</p>
            <Button size="sm" variant="ghost" onClick={() => setResults([])}>
              {c.clear}
            </Button>
          </div>
          {results.map((r, i) => {
            const d = describe(r.text, t);
            return (
              <Panel key={r.at + "-" + i} className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-text-tertiary">
                  <span className="rounded-full bg-brand-primary-light px-2 py-0.5 text-brand-primary">{d.kind}</span>
                  <span className="truncate">{r.source}</span>
                </div>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all font-mono text-[13px] text-text-primary" dir="auto">
                  {r.text}
                </pre>
                {d.extra && <p className="text-sm text-text-secondary">{d.extra}</p>}
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={r.text} c={c} />
                  {d.link && (
                    <a href={d.link} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-card px-3 py-1.5 text-sm text-text-primary shadow-xs hover:border-border-hover">
                      <ExternalLink size={15} aria-hidden="true" />
                      {t.open}
                    </a>
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
