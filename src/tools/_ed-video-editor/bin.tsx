"use client";
// Media bin: imported files with a thumbnail, duration and size. Drag onto the timeline, or tap + to add.
import { useRef } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt, formatBytes } from "../kit";
import { Layers, Music, Plus, Trash2, Upload, Video, Image as ImageIcon, Warning } from "./icons-map";
import { MEDIA_ACCEPT, type Runtime } from "./media";
import type { MediaMeta, Project } from "./model";
import { fmtTc } from "./state";
import { MEDIA_MIME } from "./timeline";

type T = Record<string, string>;

export function MediaBin({
  t,
  p,
  rt,
  busy,
  onFiles,
  onAdd,
  onOverlay,
  onRemove,
  onRelink,
}: {
  t: T;
  p: Project;
  rt: Map<string, Runtime>;
  busy: number;
  onFiles: (f: File[]) => void;
  onAdd: (m: MediaMeta) => void;
  onOverlay: (m: MediaMeta) => void;
  onRemove: (m: MediaMeta) => void;
  onRelink: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const missing = p.media.filter((m) => !rt.has(m.id));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">{fmt(t.mediaCount, { n: p.media.length })}</h3>
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => input.current?.click()}>
          <Upload size={14} aria-hidden="true" />
          {t.import}
        </Button>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={MEDIA_ACCEPT}
          onChange={(e) => {
            onFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>
      {missing.length > 0 && (
        <div className="m-2 space-y-2 rounded-xl border border-semantic-warning/40 bg-semantic-warning/10 p-2.5 text-xs text-text-primary">
          <p className="flex items-start gap-1.5">
            <Warning size={14} aria-hidden="true" className="mt-px shrink-0 text-semantic-warning" />
            {fmt(t.relinkNeeded, { n: missing.length })}
          </p>
          <Button size="sm" variant="secondary" onClick={onRelink}>
            {t.relink}
          </Button>
        </div>
      )}
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2" aria-label={t.mediaBin}>
        {busy > 0 && <li className="px-2 py-1 text-xs text-text-tertiary">{fmt(t.importing, { n: busy })}</li>}
        {p.media.length === 0 && busy === 0 && (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="flex w-full flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-border px-3 py-6 text-center text-xs text-text-tertiary transition-colors hover:border-brand-primary/50 hover:text-text-secondary"
            >
              <Upload size={18} aria-hidden="true" />
              {t.binEmpty}
            </button>
          </li>
        )}
        {p.media.map((m) => {
          const r = rt.get(m.id);
          const thumb = r?.thumbs[0]?.[1];
          const Icon = m.kind === "audio" ? Music : m.kind === "image" ? ImageIcon : Video;
          return (
            <li
              key={m.id}
              draggable={!!r}
              onDragStart={(e) => {
                e.dataTransfer.setData(MEDIA_MIME, m.id);
                e.dataTransfer.effectAllowed = "copy";
              }}
              className={cn("group flex items-center gap-2 rounded-xl border border-transparent p-1.5 transition-colors hover:border-border hover:bg-surface-section", r ? "cursor-grab" : "opacity-70")}
            >
              <div className="relative grid h-10 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-section text-text-tertiary">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {thumb ? <img src={thumb} alt="" draggable={false} className="h-full w-full object-cover" /> : <Icon size={18} aria-hidden="true" />}
                {m.kind !== "image" && <span className="absolute bottom-0 end-0 rounded-ss bg-black/65 px-1 font-mono text-[9px] text-white">{fmtTc(m.duration)}</span>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-text-primary" dir="auto" title={m.name}>
                  {m.name}
                </p>
                <p className="truncate text-[11px] text-text-tertiary" dir="ltr">
                  {r ? [m.width ? `${m.width}×${m.height}` : "", formatBytes(m.size)].filter(Boolean).join(" · ") : t.missingFile}
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                {r && (
                  <IconButton size="sm" label={m.kind === "audio" ? t.addToAudio : t.addToMain} onClick={() => onAdd(m)}>
                    <Plus size={14} aria-hidden="true" />
                  </IconButton>
                )}
                {r && m.kind !== "audio" && (
                  <IconButton size="sm" label={t.addAsOverlay} onClick={() => onOverlay(m)}>
                    <Layers size={14} aria-hidden="true" />
                  </IconButton>
                )}
                <IconButton size="sm" variant="danger" label={t.removeMedia} onClick={() => onRemove(m)}>
                  <Trash2 size={14} aria-hidden="true" />
                </IconButton>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-border px-3 py-2 text-[11px] text-text-tertiary">{t.binHint}</p>
    </div>
  );
}
