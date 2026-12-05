"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Maximize, RotateCw, ZoomIn, ZoomOut } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { fmt, type ToolProps } from "./kit";
import { normRot, type PdfjsDoc } from "./_pdf/core";
import { usePdfjs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { findOnPage, type Match } from "./_pdf/text";
import { pdfjs } from "./pdf";

const TEXT_LAYER_CSS = `.tk-tl{position:absolute;inset:0;overflow:clip;line-height:1;text-align:initial;-webkit-text-size-adjust:none;text-size-adjust:none;forced-color-adjust:none;transform-origin:0 0;z-index:1}
.tk-tl :is(span,br){color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0% 0%}
.tk-tl span.markedContent{top:0;height:0}
.tk-tl ::selection{background:rgb(0 90 255 / .28)}
.tk-tl br::selection{background:transparent}
.tk-tl .endOfContent{display:block;position:absolute;inset:100% 0 0;z-index:0;cursor:default;user-select:none}`;

type Size = { w: number; h: number };

function PageView({ doc, n, size, scale, rot, matches, active, onVisible, root }: { root: HTMLElement | null; doc: PdfjsDoc; n: number; size: Size; scale: number; rot: number; matches: Match[]; active: number; onVisible: (n: number, ratio: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const swap = rot % 180 !== 0;
  const w = (swap ? size.h : size.w) * scale,
    h = (swap ? size.w : size.h) * scale;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        setVisible(e.isIntersecting);
        onVisible(n, e.intersectionRatio);
      },
      { root, rootMargin: "600px 0px", threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [n, onVisible, root]);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    let task: { cancel(): void; promise: Promise<unknown> } | null = null;
    let tl: { cancel(): void } | null = null;
    (async () => {
      const page = await doc.getPage(n);
      if (!live) return;
      const vp = page.getViewport({ scale, rotation: normRot(page.rotate + rot) });
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
      const cv = canvas.current!;
      cv.width = Math.floor(vp.width * dpr);
      cv.height = Math.floor(vp.height * dpr);
      const ctx = cv.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, cv.width, cv.height);
      task = page.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      try {
        await task.promise;
      } catch {
        return;
      }
      if (!live || !layer.current) return;
      const lib = await pdfjs();
      layer.current.replaceChildren();
      const t = new lib.TextLayer({ textContentSource: page.streamTextContent(), container: layer.current, viewport: vp });
      tl = t;
      await t.render().catch(() => undefined);
    })();
    return () => {
      live = false;
      task?.cancel();
      tl?.cancel();
    };
  }, [visible, doc, n, scale, rot]);

  return (
    <div ref={box} data-page={n} className="relative mx-auto bg-white shadow-card" style={{ width: w, height: h, ["--scale-factor" as string]: scale }}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <div ref={layer} className="tk-tl" />
      {matches.map((m, k) =>
        m.rects.map((r, j) => {
          // Rects are in page-view points; apply the extra view rotation.
          const base = rotateRect(r, rot, size.w, size.h);
          return <span key={`${k}-${j}`} className={cn("pointer-events-none absolute z-[2] rounded-[2px] mix-blend-multiply", m === matches[active] ? "bg-orange-400/70" : "bg-yellow-300/60")} style={{ left: base.x * scale, top: base.y * scale, width: base.w * scale, height: base.h * scale }} />;
        }),
      )}
    </div>
  );
}

/** Rotate a rect inside a W x H frame clockwise by rot degrees. */
function rotateRect(r: { x: number; y: number; w: number; h: number }, rot: number, W: number, H: number) {
  if (rot === 90) return { x: H - r.y - r.h, y: r.x, w: r.h, h: r.w };
  if (rot === 180) return { x: W - r.x - r.w, y: H - r.y - r.h, w: r.w, h: r.h };
  if (rot === 270) return { x: r.y, y: W - r.x - r.w, w: r.h, h: r.w };
  return r;
}

export default function PdfViewer({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const [sizes, setSizes] = useState<Size[]>([]);
  const [zoom, setZoom] = useState("fit");
  const [rot, setRot] = useState(0);
  const [width, setWidth] = useState(800);
  const [current, setCurrent] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Match[]>([]);
  const [active, setActive] = useState(0);
  const [searching, setSearching] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const ratios = useRef(new Map<number, number>());

  useEffect(() => {
    if (!doc) return setSizes([]);
    let live = true;
    (async () => {
      const out: Size[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const p = await doc.getPage(i);
        const vp = p.getViewport({ scale: 1 });
        out.push({ w: vp.width, h: vp.height });
      }
      if (live) setSizes(out);
    })();
    return () => {
      live = false;
    };
  }, [doc]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [sizes.length]);

  const maxW = Math.max(1, ...sizes.map((s) => (rot % 180 ? s.h : s.w)));
  const scale = zoom === "fit" ? Math.max(0.1, (width - 32) / maxW) : +zoom / 100;
  const pct = Math.round(scale * 100);

  const onVisible = useRef((n: number, ratio: number) => {
    ratios.current.set(n, ratio);
    let best = 1,
      bestR = -1;
    ratios.current.forEach((r, k) => {
      if (r > bestR || (r === bestR && k < best)) (best = k), (bestR = r);
    });
    setCurrent(best);
    setPageInput(String(best));
  }).current;

  const goTo = (n: number, smooth = true) => {
    const el = scroller.current?.querySelector(`[data-page="${n}"]`) as HTMLElement | null;
    if (el && scroller.current) scroller.current.scrollTo({ top: el.offsetTop - 16, behavior: smooth ? "smooth" : "auto" });
  };

  useEffect(() => {
    if (!doc || !query.trim()) return setMatches([]);
    let live = true;
    const id = setTimeout(async () => {
      setSearching(true);
      const out: Match[] = [];
      for (let i = 1; i <= doc.numPages && live; i++) out.push(...(await findOnPage(doc, i, query.trim())));
      if (live) {
        setMatches(out);
        setActive(0);
        setSearching(false);
        if (out[0]) goTo(out[0].page);
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [doc, query]);

  const step = (d: number) => {
    if (!matches.length) return;
    const k = (active + d + matches.length) % matches.length;
    setActive(k);
    goTo(matches[k].page);
  };
  const zoomBy = (f: number) => setZoom(String(Math.max(25, Math.min(400, Math.round((pct * f) / 5) * 5))));

  return (
    <div className="space-y-4">
      <style>{TEXT_LAYER_CSS}</style>
      <PdfInput pdf={pdf} t={t} c={c} />
      {doc && sizes.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
            <div className="flex items-center gap-1">
              <IconButton label={t.prevPage} size="sm" disabled={current <= 1} onClick={() => goTo(current - 1)}>
                <ChevronUp aria-hidden="true" />
              </IconButton>
              <input
                className="field h-8 w-14 px-2 py-1 text-center text-sm tabular-nums"
                aria-label={t.pageNumber}
                inputMode="numeric"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && +pageInput >= 1 && +pageInput <= sizes.length && goTo(+pageInput, false)}
                onBlur={() => setPageInput(String(current))}
              />
              <span className="text-sm text-text-secondary tabular-nums">/ {sizes.length}</span>
              <IconButton label={t.nextPage} size="sm" disabled={current >= sizes.length} onClick={() => goTo(current + 1)}>
                <ChevronDown aria-hidden="true" />
              </IconButton>
            </div>
            <span className="mx-1 hidden h-6 w-px bg-border sm:block" />
            <div className="flex items-center gap-1">
              <IconButton label={t.zoomOut} size="sm" onClick={() => zoomBy(1 / 1.25)}>
                <ZoomOut aria-hidden="true" />
              </IconButton>
              <Select
                size="sm"
                value={zoom === "fit" ? "fit" : String(pct)}
                onChange={setZoom}
                containerClassName="w-32"
                options={[{ value: "fit", label: t.fitWidth }, ...[50, 75, 100, 125, 150, 200, 300, 400].map((z) => ({ value: String(z), label: `${z}%` })), ...(zoom !== "fit" && ![50, 75, 100, 125, 150, 200, 300, 400].includes(pct) ? [{ value: String(pct), label: `${pct}%` }] : [])]}
              />
              <IconButton label={t.zoomIn} size="sm" onClick={() => zoomBy(1.25)}>
                <ZoomIn aria-hidden="true" />
              </IconButton>
              <IconButton label={t.fitWidth} size="sm" onClick={() => setZoom("fit")}>
                <Maximize aria-hidden="true" />
              </IconButton>
              <IconButton label={t.rotateView} size="sm" onClick={() => setRot((r) => (r + 90) % 360)}>
                <RotateCw aria-hidden="true" />
              </IconButton>
            </div>
            <div className="flex min-w-56 flex-1 items-center gap-1">
              <div className="min-w-0 flex-1" onKeyDown={(e) => e.key === "Enter" && step(e.shiftKey ? -1 : 1)}>
                <SearchInput size="sm" value={query} onChange={setQuery} placeholder={t.search} ariaLabel={t.search} />
              </div>
              <span className="whitespace-nowrap text-xs text-text-secondary tabular-nums">{query.trim() ? (searching ? c.processing : matches.length ? fmt(t.matchOf, { i: active + 1, n: matches.length }) : t.noMatches) : ""}</span>
              <IconButton label={t.prevMatch} size="sm" disabled={!matches.length} onClick={() => step(-1)}>
                <ChevronUp aria-hidden="true" />
              </IconButton>
              <IconButton label={t.nextMatch} size="sm" disabled={!matches.length} onClick={() => step(1)}>
                <ChevronDown aria-hidden="true" />
              </IconButton>
            </div>
          </div>
          <div ref={scroller} className="relative h-[75vh] min-h-96 space-y-4 overflow-auto bg-surface-section p-4">
            {sizes.map((s, i) => (
              <PageView key={i} doc={doc} n={i + 1} size={s} scale={scale} rot={rot} matches={matches.filter((m) => m.page === i + 1)} active={matches[active]?.page === i + 1 ? matches.filter((m) => m.page === i + 1).indexOf(matches[active]) : -1} onVisible={onVisible} root={scroller.current} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
