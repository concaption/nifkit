"use client";
// The folded booklet, two pages at a time: the cover opened flat first, then every inside spread. Thumbnails are
// rendered with pdf.js only when their spread is shown, and kept for the life of the file.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { BACK_ART, BLANK, FRONT_ART } from "./booklet";
import { openPdfjs, renderPageWidth } from "../_pdf/core";

type T = Record<string, string>;
type Doc = Awaited<ReturnType<typeof openPdfjs>>;

/** Lazy page thumbnails: `need` lists the zero-based pages on screen. */
function useThumbs(bytes: Uint8Array | null, need: number[]) {
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [doc, setDoc] = useState<Doc | null>(null);
  const asked = useRef(new Set<number>());
  useEffect(() => {
    setThumbs({});
    setDoc(null);
    asked.current = new Set();
    if (!bytes) return;
    let off = false;
    let opened: Doc | null = null;
    openPdfjs(bytes)
      .then((d) => {
        opened = d;
        if (off) d.destroy();
        else setDoc(d);
      })
      .catch(() => {});
    return () => {
      off = true;
      opened?.destroy();
    };
  }, [bytes]);
  const key = need.join(",");
  useEffect(() => {
    if (!doc) return;
    for (const p of need) {
      if (p < 0 || asked.current.has(p)) continue;
      asked.current.add(p);
      renderPageWidth(doc, p + 1, 480)
        .then((cv) => setThumbs((m) => ({ ...m, [p]: cv.toDataURL("image/jpeg", 0.85) })))
        .catch(() => {});
    }
  }, [doc, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return thumbs;
}

export const slotName = (t: T, p: number) => (p === FRONT_ART ? t.frontImage : p === BACK_ART ? t.backImage : p === BLANK ? t.blank : fmt(t.pageN, { n: p + 1 }));
const short = (p: number) => (p >= 0 ? p + 1 : p === BLANK ? "–" : "▣");

export function BookletPreview({ t, bytes, spreads, rtl, art, fill }: { t: T; bytes: Uint8Array | null; spreads: [number, number][]; rtl: boolean; art: Record<number, string | null>; fill: boolean }) {
  const [at, setAt] = useState(0);
  const i = Math.min(at, Math.max(0, spreads.length - 1));
  useEffect(() => setAt(0), [bytes]);
  const [l, r] = spreads[i] ?? [-1, -1];
  // The next spread is rendered ahead so turning the page is instant.
  const thumbs = useThumbs(bytes, [l, r, ...(spreads[i + 1] ?? [])]);
  const name = (p: number) => slotName(t, p);
  const go = (d: number) => setAt(Math.max(0, Math.min(spreads.length - 1, i + d)));
  const role = (side: 0 | 1) => (i > 0 ? null : (side === 0) !== rtl ? t.backCover : t.frontCover);

  return (
    <section className="panel space-y-3" aria-label={t.preview}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium text-text-primary">{t.preview}</h3>
        <span className="text-sm text-text-secondary" aria-live="polite">
          {i === 0 ? t.coverFlat : fmt(t.spreadN, { n: i, total: spreads.length - 1 })}
        </span>
        {/* Physical left and right: the booklet itself is not mirrored by the site language. */}
        <div className="ms-auto flex gap-1" dir="ltr">
          <IconButton label={rtl ? t.nextSpread : t.prevSpread} variant="secondary" onClick={() => go(rtl ? 1 : -1)} disabled={rtl ? i >= spreads.length - 1 : i === 0}>
            <ChevronLeft />
          </IconButton>
          <IconButton label={rtl ? t.prevSpread : t.nextSpread} variant="secondary" onClick={() => go(rtl ? -1 : 1)} disabled={rtl ? i === 0 : i >= spreads.length - 1}>
            <ChevronRight />
          </IconButton>
        </div>
      </div>
      <div className="rounded-xl bg-surface-section p-3 sm:p-6">
        <div dir="ltr" className="mx-auto flex w-full max-w-2xl items-stretch shadow-card">
          {([l, r] as const).map((p, side) => (
            <figure key={side} className={cn("relative flex min-w-0 flex-1 items-center justify-center bg-white", side === 0 ? "rounded-s-md border-e border-black/15" : "rounded-e-md")}>
              {p >= 0 && thumbs[p] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbs[p]} alt={name(p)} className="block h-auto w-full" />
              ) : art[p] ? (
                <div className="relative aspect-[1/1.414] w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={art[p]!} alt={name(p)} className={cn("absolute inset-0 h-full w-full", fill ? "object-cover" : "object-contain")} />
                </div>
              ) : (
                <div className={cn("grid aspect-[1/1.414] w-full place-items-center text-sm text-neutral-500", p < 0 && "bg-[repeating-linear-gradient(135deg,transparent_0_10px,rgb(0_0_0/0.035)_10px_20px)]")}>{name(p)}</div>
              )}
              {/* A soft shadow into the fold. */}
              <span aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 w-6 from-black/15 to-transparent", side === 0 ? "end-0 bg-gradient-to-l" : "start-0 bg-gradient-to-r")} />
            </figure>
          ))}
        </div>
        <div dir="ltr" className="mx-auto mt-2 flex max-w-2xl text-center text-xs text-text-secondary">
          {([l, r] as const).map((p, side) => (
            <span key={side} dir="auto" className="flex-1">
              {role(side as 0 | 1) ? `${role(side as 0 | 1)}: ${name(p)}` : name(p)}
            </span>
          ))}
        </div>
      </div>
      {spreads.length <= 60 && (
        <div dir={rtl ? "rtl" : "ltr"} className="flex flex-wrap gap-1.5">
          {spreads.map(([a, b], k) => (
            <button
              key={k}
              type="button"
              onClick={() => setAt(k)}
              aria-pressed={k === i}
              aria-label={`${name(a)}, ${name(b)}`}
              className={cn("min-h-8 rounded-lg border px-2 text-xs tabular-nums focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10", k === i ? "border-brand-primary bg-brand-primary-light font-semibold text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover")}
            >
              <span dir="ltr">
                {short(a)} | {short(b)}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
