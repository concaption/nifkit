"use client";
// Two views of the same booklet: folded (the cover opened flat, then every inside spread) and the printed sheets.
// Both draw the real sheet from `sheetLayout`, the same measurements the PDF is built with: paper shape, margins,
// centre gap and fold marks. Thumbnails are rendered with pdf.js when first shown and kept for the life of the file.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { Segmented, fmt } from "../kit";
import { BACK_ART, BLANK, FOLD_MARK, FRONT_ART, sheetLayout } from "./booklet";
import { MM } from "./util";
import { openPdfjs, renderPageWidth } from "../_pdf/core";

type T = Record<string, string>;
type Doc = Awaited<ReturnType<typeof openPdfjs>>;
type Pair = [number, number];

/** Lazy page thumbnails (`need`: the zero-based pages on screen) and the size of page 1 in points. */
function useThumbs(bytes: Uint8Array | null, need: number[]) {
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [doc, setDoc] = useState<Doc | null>(null);
  const [first, setFirst] = useState({ w: 595, h: 842 });
  const asked = useRef(new Set<number>());
  useEffect(() => {
    setThumbs({});
    setDoc(null);
    asked.current = new Set();
    if (!bytes) return;
    let off = false;
    let opened: Doc | null = null;
    openPdfjs(bytes)
      .then(async (d) => {
        opened = d;
        if (off) return void d.destroy();
        const v = (await d.getPage(1)).getViewport({ scale: 1 });
        if (off) return;
        setFirst({ w: v.width, h: v.height });
        setDoc(d);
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
      renderPageWidth(doc, p + 1, 640)
        .then((cv) => setThumbs((m) => ({ ...m, [p]: cv.toDataURL("image/jpeg", 0.85) })))
        .catch(() => {});
    }
  }, [doc, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { thumbs, first };
}

export const slotName = (t: T, p: number) => (p === FRONT_ART ? t.frontImage : p === BACK_ART ? t.backImage : p === BLANK ? t.blank : fmt(t.pageN, { n: p + 1 }));
const short = (p: number) => (p >= 0 ? p + 1 : p === BLANK ? "–" : "▣");
const pct = (v: number) => `${v * 100}%`;

export type BookletLook = {
  /** null = two of the first page side by side. */
  paper: { w: number; h: number } | null;
  /** mm */
  margin: number;
  /** mm */
  gutter: number;
  marks: boolean;
  /** Cover images fill their page (else shown whole). */
  fill: boolean;
  /** Sheets per stack; 0 = one stack. */
  perStack: number;
  /** The first sheet is saved as its own PDF. */
  split: boolean;
};

export function BookletPreview({ t, bytes, spreads, sides, rtl, art, look }: { t: T; bytes: Uint8Array | null; spreads: Pair[]; sides: Pair[]; rtl: boolean; art: Record<number, string | null>; look: BookletLook }) {
  const [view, setView] = useState<"folded" | "sheets">("folded");
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const folded = view === "folded";
  const list = folded ? spreads : sides;
  const i = Math.min(at, Math.max(0, list.length - 1));
  useEffect(() => setAt(0), [bytes, view]);
  useEffect(() => {
    // Keep the chosen chip in sight without moving the page.
    const box = strip.current;
    const el = box?.children[i] as HTMLElement | undefined;
    if (box && el) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [i, view]);
  const pair = list[i] ?? [BLANK, BLANK];
  // The next one is rendered ahead so turning the page is instant.
  const { thumbs, first } = useThumbs(bytes, [...pair, ...(list[i + 1] ?? [])]);
  const { W, H, boxes } = useMemo(() => sheetLayout(look.paper, first, look.margin * MM, look.gutter * MM), [look.paper, first, look.margin, look.gutter]);

  const name = (p: number) => slotName(t, p);
  // Only the folded booklet reads right to left; printed sheets always go first to last.
  const flip = folded && rtl;
  const go = (d: number) => setAt(Math.max(0, Math.min(list.length - 1, i + d)));
  const left = flip ? 1 : -1;
  const can = (d: number) => i + d >= 0 && i + d < list.length;
  const role = (side: 0 | 1) => (!folded || i > 0 ? null : (side === 0) !== rtl ? t.backCover : t.frontCover);
  const sheet = Math.floor(i / 2);
  const stacks = look.perStack > 0 ? Math.ceil(sides.length / 2 / look.perStack) : 1;
  const where = folded
    ? i === 0
      ? t.coverFlat
      : fmt(t.spreadN, { n: i, total: spreads.length - 1 })
    : [fmt(i % 2 ? t.sheetBack : t.sheetFront, { n: sheet + 1, total: sides.length / 2 }), stacks > 1 && fmt(t.stackN, { n: Math.floor(sheet / look.perStack) + 1, total: stacks }), look.split && (sheet === 0 ? t.inCoverPdf : t.inInsidePdf)].filter(Boolean).join(" · ");
  const mm = (v: number) => Math.round(v / MM);

  return (
    <section className="flex h-full w-full min-w-0 flex-col gap-2 sm:gap-3" aria-label={t.previewTitle}>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <Segmented
          size="sm"
          label={t.previewTitle}
          value={view}
          onChange={setView}
          options={[
            { value: "folded", label: t.preview },
            { value: "sheets", label: t.viewSheets },
          ]}
        />
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size]">
        {/* Physical left and right: the booklet itself is not mirrored by the site language. */}
        <div dir="ltr" data-sheet className="relative bg-white shadow-card" style={{ width: `min(100cqw, calc(100cqh * ${W / H}))`, aspectRatio: `${W} / ${H}` } as CSSProperties}>
          {pair.map((p, side) => {
            const b = boxes[side];
            const box: CSSProperties = { left: pct((b.x - (side ? W / 2 : 0)) / (W / 2)), top: pct(b.y / H), width: pct(b.w / (W / 2)), height: pct(b.h / H) };
            const d = side ? -left : left;
            return (
              <figure key={side} onClick={() => go(d)} className={cn("absolute inset-y-0 w-1/2 overflow-hidden", side ? "left-1/2" : "left-0", can(d) && "cursor-pointer")}>
                {p >= 0 && thumbs[p] ? (
                  // Pages sit against the fold, like in the PDF.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbs[p]} alt={name(p)} data-page={p + 1} className="absolute object-contain" style={{ ...box, objectPosition: side ? "0% 50%" : "100% 50%" }} />
                ) : art[p] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={art[p]!} alt={name(p)} className={cn("absolute", look.fill ? "object-cover" : "object-contain")} style={box} />
                ) : (
                  <div className={cn("absolute grid place-items-center text-sm text-neutral-500", p === BLANK && "bg-[repeating-linear-gradient(135deg,transparent_0_10px,rgb(0_0_0/0.035)_10px_20px)]")} style={box}>
                    {name(p)}
                  </div>
                )}
                {folded && <span aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 w-[7%] from-black/15 to-transparent", side ? "left-0 bg-gradient-to-r" : "right-0 bg-gradient-to-l")} />}
              </figure>
            );
          })}
          <span aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 left-1/2 border-l", folded ? "border-black/15" : "border-dashed border-black/20")} />
          {look.marks &&
            ["top-0", "bottom-0"].map((e) => <span key={e} aria-hidden="true" data-mark className={cn("pointer-events-none absolute left-1/2 w-px -translate-x-1/2 bg-neutral-600", e)} style={{ height: pct(FOLD_MARK / H) }} />)}
        </div>
      </div>
      <div dir="ltr" className="flex text-center text-xs text-text-secondary">
        {pair.map((p, side) => (
          <span key={side} dir="auto" className="flex-1">
            {role(side as 0 | 1) ? `${role(side as 0 | 1)}: ${name(p)}` : name(p)}
          </span>
        ))}
      </div>
      <div className="flex items-center justify-center gap-2" dir="ltr">
        <IconButton label={flip ? t.goNext : t.goPrev} variant="secondary" onClick={() => go(left)} disabled={!can(left)}>
          <ChevronLeft />
        </IconButton>
        <span dir="auto" className="min-w-0 flex-1 text-center text-sm text-text-primary sm:flex-none sm:px-2" aria-live="polite">
          {where}
        </span>
        <IconButton label={flip ? t.goPrev : t.goNext} variant="secondary" onClick={() => go(-left)} disabled={!can(-left)}>
          <ChevronRight />
        </IconButton>
      </div>
      {list.length > 1 && list.length <= 200 && (
        <div ref={strip} dir={flip ? "rtl" : "ltr"} className="relative flex shrink-0 gap-1.5 overflow-x-auto pb-1 max-md:hidden">
          {list.map(([a, b], k) => (
            <button
              key={k}
              type="button"
              onClick={() => setAt(k)}
              aria-pressed={k === i}
              aria-label={`${name(a)}, ${name(b)}`}
              className={cn("min-h-8 shrink-0 rounded-lg border px-2 text-xs tabular-nums first:ms-auto last:me-auto focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10", k === i ? "border-brand-primary bg-brand-primary-light font-semibold text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover")}
            >
              <span dir="ltr">
                {short(a)} | {short(b)}
              </span>
            </button>
          ))}
        </div>
      )}
      <p className="text-center text-xs text-text-tertiary max-md:hidden">{fmt(t.sizeInfo, { sw: mm(W), sh: mm(H), pw: mm(W / 2), ph: mm(H) })}</p>
    </section>
  );
}
