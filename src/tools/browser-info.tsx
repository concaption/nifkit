"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { CopyButton, DownloadButton, Stat, Stats, type ToolProps } from "./kit";
import { parseUA } from "./_developer/ua";
import { KV } from "./_developer/ui";

type Row = [string, string];

const mq = (q: string) => typeof matchMedia !== "undefined" && matchMedia(q).matches;

function gpu(): string {
  try {
    const cv = document.createElement("canvas");
    const gl = (cv.getContext("webgl") ?? cv.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return "";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  } catch {
    return "";
  }
}

function imageSupport(src: string) {
  return new Promise<boolean>((res) => {
    const img = new Image();
    img.onload = () => res(img.width > 0);
    img.onerror = () => res(false);
    img.src = src;
  });
}

function features(): [string, boolean][] {
  const n = navigator as unknown as Record<string, unknown>;
  const w = window as unknown as Record<string, unknown>;
  const css = (s: string) => typeof CSS !== "undefined" && CSS.supports(s);
  const cv = document.createElement("canvas");
  return [
    ["WebAssembly", typeof WebAssembly === "object"],
    ["WebGL", !!cv.getContext("webgl")],
    ["WebGL 2", !!document.createElement("canvas").getContext("webgl2")],
    ["WebGPU", "gpu" in n],
    ["Web Workers", typeof Worker !== "undefined"],
    ["Service Workers", "serviceWorker" in n],
    ["SharedArrayBuffer", typeof SharedArrayBuffer !== "undefined"],
    ["Cross-origin isolated", !!w.crossOriginIsolated],
    ["OffscreenCanvas", typeof OffscreenCanvas !== "undefined"],
    ["IndexedDB", "indexedDB" in w],
    ["Cache API", "caches" in w],
    ["Clipboard API", !!navigator.clipboard],
    ["Web Share", "share" in n],
    ["Notifications", "Notification" in w],
    ["Geolocation", "geolocation" in n],
    ["WebRTC", "RTCPeerConnection" in w],
    ["MediaRecorder", "MediaRecorder" in w],
    ["Web Audio", "AudioContext" in w],
    ["Speech synthesis", "speechSynthesis" in w],
    ["Speech recognition", "SpeechRecognition" in w || "webkitSpeechRecognition" in w],
    ["WebXR", "xr" in n],
    ["Web Bluetooth", "bluetooth" in n],
    ["WebUSB", "usb" in n],
    ["Web Serial", "serial" in n],
    ["WebHID", "hid" in n],
    ["File System Access", "showOpenFilePicker" in w],
    ["Payment Request", "PaymentRequest" in w],
    ["Vibration", "vibrate" in n],
    ["Pointer Events", "PointerEvent" in w],
    ["View Transitions", "startViewTransition" in document],
    ["CSS :has()", css("selector(:has(a))")],
    ["CSS container queries", css("container-type: inline-size")],
    ["CSS subgrid", css("grid-template-columns: subgrid")],
    ["CSS nesting", css("selector(&)")],
    ["CSS anchor positioning", css("anchor-name: --a")],
    ["CSS color-mix()", css("color: color-mix(in srgb, red, blue)")],
    ["Display P3 colours", mq("(color-gamut: p3)")],
  ];
}

function codecs(): [string, boolean][] {
  const v = document.createElement("video");
  const a = document.createElement("audio");
  const can = (el: HTMLMediaElement, t: string) => el.canPlayType(t) !== "";
  return [
    ["H.264 (MP4)", can(v, 'video/mp4; codecs="avc1.42E01E"')],
    ["HEVC / H.265", can(v, 'video/mp4; codecs="hvc1.1.6.L93.B0"')],
    ["VP9 (WebM)", can(v, 'video/webm; codecs="vp9"')],
    ["AV1", can(v, 'video/mp4; codecs="av01.0.05M.08"')],
    ["AAC", can(a, 'audio/mp4; codecs="mp4a.40.2"')],
    ["MP3", can(a, "audio/mpeg")],
    ["Opus", can(a, 'audio/ogg; codecs="opus"') || can(a, 'audio/webm; codecs="opus"')],
    ["FLAC", can(a, "audio/flac")],
  ];
}

export default function BrowserInfo({ t, c }: ToolProps) {
  const [vp, setVp] = useState<[number, number]>([0, 0]);
  const [data, setData] = useState<{ browser: Row[]; screen: Row[]; hardware: Row[]; feats: [string, boolean][]; codecs: [string, boolean][]; images: [string, boolean][] } | null>(null);

  useEffect(() => {
    const onR = () => setVp([innerWidth, innerHeight]);
    onR();
    addEventListener("resize", onR);
    const ua = parseUA(navigator.userAgent);
    const n = navigator as unknown as { deviceMemory?: number; connection?: { effectiveType?: string; downlink?: number; saveData?: boolean }; doNotTrack?: string | null; pdfViewerEnabled?: boolean };
    const yes = (b: boolean) => (b ? t.yes : t.no);
    const browser: Row[] = [
      [t.browser, `${ua.browser} ${ua.browserVersion}`.trim() || "-"],
      [t.engine, `${ua.engine} ${ua.engineVersion}`.trim() || "-"],
      [t.os, `${ua.os} ${ua.osVersion}`.trim() || "-"],
      [t.languages, (navigator.languages ?? [navigator.language]).join(", ")],
      [t.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone],
      [t.locale, Intl.DateTimeFormat().resolvedOptions().locale],
      [t.cookies, yes(navigator.cookieEnabled)],
      [t.dnt, n.doNotTrack === "1" ? t.yes : t.no],
      [t.online, yes(navigator.onLine)],
      [t.pdfViewer, n.pdfViewerEnabled === undefined ? "-" : yes(n.pdfViewerEnabled)],
      [t.connection, n.connection ? `${n.connection.effectiveType ?? ""}${n.connection.downlink ? ` · ${n.connection.downlink} Mbps` : ""}${n.connection.saveData ? ` · ${t.saveData}` : ""}` : "-"],
      [t.userAgent, navigator.userAgent],
    ];
    const screenRows: Row[] = [
      [t.screen, `${screen.width} × ${screen.height}`],
      [t.available, `${screen.availWidth} × ${screen.availHeight}`],
      [t.pixelRatio, String(devicePixelRatio)],
      [t.physical, `${Math.round(screen.width * devicePixelRatio)} × ${Math.round(screen.height * devicePixelRatio)}`],
      [t.colorDepth, `${screen.colorDepth}-bit`],
      [t.orientation, screen.orientation?.type ?? "-"],
      [t.colorScheme, mq("(prefers-color-scheme: dark)") ? t.dark : t.light],
      [t.reducedMotion, yes(mq("(prefers-reduced-motion: reduce)"))],
      [t.contrast, mq("(prefers-contrast: more)") ? t.more : t.normal],
      [t.hdr, yes(mq("(dynamic-range: high)"))],
      [t.pointer, mq("(pointer: coarse)") ? t.touch : mq("(pointer: fine)") ? t.mouse : "-"],
    ];
    const hardware: Row[] = [
      [t.cores, String(navigator.hardwareConcurrency ?? "-")],
      [t.memory, n.deviceMemory ? `${n.deviceMemory} GB+` : "-"],
      [t.touchPoints, String(navigator.maxTouchPoints ?? 0)],
      [t.gpu, gpu() || "-"],
      [t.cpu, ua.cpu || "-"],
    ];
    Promise.all([
      imageSupport("data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=="),
      imageSupport("data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A="),
    ]).then(([webp, avif]) =>
      setData({ browser, screen: screenRows, hardware, feats: features(), codecs: codecs(), images: [["WebP", webp], ["AVIF", avif]] }),
    );
    return () => removeEventListener("resize", onR);
  }, [t]);

  if (!data) return <div className="h-64 animate-pulse rounded-2xl border border-border bg-surface-section" aria-busy="true" />;
  const all = [...data.feats, ...data.codecs, ...data.images];
  const report = [
    `# ${t.sectionBrowser}`,
    ...data.browser.map(([k, v]) => `${k}: ${v}`),
    `\n# ${t.sectionScreen}`,
    `${t.viewport}: ${vp[0]} × ${vp[1]}`,
    ...data.screen.map(([k, v]) => `${k}: ${v}`),
    `\n# ${t.sectionHardware}`,
    ...data.hardware.map(([k, v]) => `${k}: ${v}`),
    `\n# ${t.sectionFeatures}`,
    ...all.map(([k, v]) => `${k}: ${v ? t.yes : t.no}`),
  ].join("\n");

  return (
    <div className="space-y-4">
      <Stats>
        <Stat label={t.viewport} value={<span dir="ltr">{`${vp[0]} × ${vp[1]}`}</span>} />
        <Stat label={t.screen} value={<span dir="ltr">{`${screen.width} × ${screen.height}`}</span>} />
        <Stat label={t.pixelRatio} value={devicePixelRatio} />
        <Stat label={t.supported} value={`${all.filter(([, v]) => v).length} / ${all.length}`} />
      </Stats>
      <div className="flex flex-wrap justify-end gap-2">
        <DownloadButton data={report} filename="browser-info.txt" c={c} />
        <CopyButton text={report} c={c} variant="primary" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={t.sectionBrowser}>
          <KV rows={data.browser} mono={false} />
        </Section>
        <div className="space-y-4">
          <Section title={t.sectionScreen}>
            <KV rows={[[t.viewport, `${vp[0]} × ${vp[1]}`], ...data.screen]} mono={false} />
          </Section>
          <Section title={t.sectionHardware}>
            <KV rows={data.hardware} mono={false} />
          </Section>
        </div>
      </div>
      <Section title={t.sectionFeatures}>
        <Flags list={data.feats} t={t} />
      </Section>
      <Section title={t.sectionMedia}>
        <Flags list={[...data.codecs, ...data.images]} t={t} />
      </Section>
      <p className="text-xs text-text-tertiary">{t.roundedNote}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel space-y-3">
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      {children}
    </section>
  );
}

function Flags({ list, t }: { list: [string, boolean][]; t: Record<string, string> }) {
  return (
    <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
      {list.map(([k, v]) => (
        <li key={k} className="flex items-center justify-between gap-2 border-b border-border py-1.5 text-sm">
          <span className="text-text-primary" dir="ltr">
            {k}
          </span>
          <Badge variant={v ? "success" : "default"}>{v ? t.yes : t.no}</Badge>
        </li>
      ))}
    </ul>
  );
}
