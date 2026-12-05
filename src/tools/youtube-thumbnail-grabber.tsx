"use client";
import { useState } from "react";
import { Download, ExternalLink } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Check, CopyButton, ErrorText, Panel, PaneHeader, Segmented, download, fmt, type ToolProps } from "./kit";
import { parseYouTube } from "./_social-2/yt";

const SIZES = [
  { key: "maxresdefault", w: 1280, h: 720 },
  { key: "sddefault", w: 640, h: 480 },
  { key: "hqdefault", w: 480, h: 360 },
  { key: "mqdefault", w: 320, h: 180 },
  { key: "default", w: 120, h: 90 },
] as const;
const FRAMES = ["1", "2", "3"] as const;

const src = (id: string, key: string, webp: boolean) => (webp ? `https://i.ytimg.com/vi_webp/${id}/${key}.webp` : `https://img.youtube.com/vi/${id}/${key}.jpg`);

export default function YoutubeThumbnailGrabber({ t, c }: ToolProps) {
  const [input, setInput] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [bad, setBad] = useState<string[]>([]);
  const [webp, setWebp] = useState(false);
  const [frames, setFrames] = useState(false);
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  function go() {
    const lines = input.split(/[\s,]+/).filter(Boolean);
    const ok: string[] = [];
    const no: string[] = [];
    for (const l of lines) {
      const r = parseYouTube(l);
      if (r?.id) {
        if (!ok.includes(r.id)) ok.push(r.id);
      } else no.push(l);
    }
    setIds(ok.slice(0, 20));
    setBad(no);
    setMissing(new Set());
    setErr(ok.length ? "" : t.noVideo);
  }

  const mark = (u: string) => setMissing((m) => new Set(m).add(u));

  async function save(u: string, name: string) {
    setErr("");
    setBusy(u);
    try {
      const r = await fetch(u, { mode: "cors" });
      if (!r.ok) throw new Error(String(r.status));
      download(await r.blob(), name);
    } catch {
      // The image server may refuse cross-origin downloads: open it so the user can save it from the tab.
      window.open(u, "_blank", "noopener");
      setErr(t.openedTab);
    } finally {
      setBusy("");
    }
  }

  async function saveAll(id: string) {
    setErr("");
    setBusy(id);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const ext = webp ? "webp" : "jpg";
      for (const s of SIZES) {
        const u = src(id, s.key, webp);
        if (missing.has(u)) continue;
        const r = await fetch(u, { mode: "cors" });
        if (r.ok) zip.file(`${id}-${s.key}.${ext}`, await r.blob());
      }
      download(await zip.generateAsync({ type: "blob" }), `${id}-thumbnails.zip`);
    } catch {
      setErr(t.zipFailed);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div>
          <label className="label" htmlFor="ytg-in">
            {t.urls}
          </label>
          <textarea
            id="ytg-in"
            className="field min-h-20 resize-y font-mono text-[13px]"
            dir="ltr"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && go()}
            placeholder="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            spellCheck={false}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Button onClick={go} disabled={!input.trim()}>
            {t.get}
          </Button>
          <Segmented label={t.format} value={webp ? "webp" : "jpg"} onChange={(v) => (setWebp(v === "webp"), setMissing(new Set()))} options={[{ value: "jpg", label: "JPG" }, { value: "webp", label: "WebP" }]} />
          <Check label={t.frames} v={frames} set={setFrames} />
        </div>
        <p className="text-xs text-text-tertiary">{t.webNote}</p>
        {bad.length > 0 && <p className="text-xs text-semantic-warning">{fmt(t.skipped, { list: bad.slice(0, 5).join(", ") })}</p>}
        <ErrorText msg={err} />
      </Panel>

      {ids.map((id) => (
        <Panel key={id} className="space-y-3">
          <PaneHeader label={<span className="font-mono" dir="ltr">{id}</span>}>
            <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-brand-primary hover:bg-brand-primary-light">
              <ExternalLink size={14} aria-hidden="true" />
              {t.watch}
            </a>
            <Button size="sm" variant="secondary" className="gap-1.5" isLoading={busy === id} onClick={() => saveAll(id)}>
              <Download size={15} aria-hidden="true" />
              {c.downloadAll}
            </Button>
          </PaneHeader>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...SIZES.map((s) => ({ key: s.key as string, label: `${t[s.key]} · ${s.w}x${s.h}` })), ...(frames ? FRAMES.map((f) => ({ key: f as string, label: fmt(t.frame, { n: f }) })) : [])].map((s) => {
              const u = src(id, s.key, webp);
              const gone = missing.has(u);
              const name = `${id}-${s.key}.${webp ? "webp" : "jpg"}`;
              return (
                <figure key={s.key} className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface-section">
                  <div className="grid aspect-video place-items-center overflow-hidden bg-surface-page">
                    {gone ? (
                      <span className="px-3 text-center text-xs text-text-tertiary">{t.notAvailable}</span>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={u}
                        alt={s.label}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain"
                        onError={() => mark(u)}
                        // A missing size comes back as YouTube's 120x90 grey placeholder.
                        onLoad={(e) => s.key !== "default" && e.currentTarget.naturalWidth === 120 && mark(u)}
                      />
                    )}
                  </div>
                  <figcaption className="flex flex-wrap items-center justify-between gap-2 p-2">
                    <span className="text-[13px] font-medium text-text-primary">{s.label}</span>
                    {!gone && (
                      <span className="flex gap-1">
                        <CopyButton text={u} c={c} variant="ghost" />
                        <Button size="sm" variant="secondary" isLoading={busy === u} onClick={() => save(u, name)} aria-label={`${c.download} ${s.label}`}>
                          <Download size={15} aria-hidden="true" />
                        </Button>
                      </span>
                    )}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </Panel>
      ))}
    </div>
  );
}
