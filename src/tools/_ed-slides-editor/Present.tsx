"use client";
// Full screen slideshow with transitions, keyboard/click navigation and an optional presenter view
// (current slide, next slide, notes, timer).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { fmt } from "../kit";
import type { Deck } from "./model";
import { SlideView } from "./SlideView";

const KEYFRAMES = `
@keyframes sle-fade{from{opacity:0}to{opacity:1}}
@keyframes sle-push{from{transform:translateY(100%)}to{transform:none}}
@keyframes sle-push-back{from{transform:translateY(-100%)}to{transform:none}}
@keyframes sle-push-out{from{transform:none}to{transform:translateY(-100%)}}
@keyframes sle-push-out-back{from{transform:none}to{transform:translateY(100%)}}
@keyframes sle-wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes sle-zoom{from{transform:scale(.55);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion: reduce){.sle-anim{animation:none!important}}
`;

function useSize(el: React.RefObject<HTMLDivElement | null>) {
  const [s, setS] = useState({ w: 800, h: 450 });
  useEffect(() => {
    const e = el.current;
    if (!e) return;
    const m = () => setS({ w: e.clientWidth, h: e.clientHeight });
    m();
    const ro = new ResizeObserver(m);
    ro.observe(e);
    return () => ro.disconnect();
  }, [el]);
  return s;
}

function Fit({ deck, idx, prev, dir, animate }: { deck: Deck; idx: number; prev: number | null; dir: 1 | -1; animate: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(box);
  const s = Math.min(w / deck.w, h / deck.h) || 0.1;
  const slide = deck.slides[idx];
  const tr = slide?.transition ?? { type: "none", dur: 0.5 };
  const anim = animate && prev != null && tr.type !== "none";
  const inName = tr.type === "push" ? (dir > 0 ? "sle-push" : "sle-push-back") : `sle-${tr.type}`;
  const layer = (i: number, extra?: React.CSSProperties, cls?: string) => (
    <div className={cls} style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", ...extra }}>
      <div style={{ width: deck.w * s, height: deck.h * s, overflow: "hidden", position: "relative" }}>
        <div style={{ transform: `scale(${s})`, transformOrigin: "0 0", position: "absolute", left: 0, top: 0 }}>
          <SlideView slide={deck.slides[i]} deck={deck} />
        </div>
      </div>
    </div>
  );
  return (
    <div ref={box} className="relative h-full w-full overflow-hidden">
      {anim && prev != null ? layer(prev, tr.type === "push" ? { animation: `${dir > 0 ? "sle-push-out" : "sle-push-out-back"} ${tr.dur}s ease both` } : undefined, "sle-anim") : null}
      {slide ? <div key={`${idx}-${prev}`} className="absolute inset-0">{layer(idx, anim ? { animation: `${inName} ${tr.dur}s ease both` } : undefined, "sle-anim")}</div> : null}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

export function Present({ deck, start, presenter, onExit, t }: { deck: Deck; start: number; presenter: boolean; onExit: (last: number) => void; t: Record<string, string> }) {
  const root = useRef<HTMLDivElement>(null);
  const order = useMemo(() => deck.slides.map((s, i) => (s.hidden && i !== start ? -1 : i)).filter((i) => i >= 0), [deck, start]);
  const [pos, setPos] = useState(() => Math.max(0, order.indexOf(start)));
  const [prev, setPrev] = useState<number | null>(null);
  const [dir, setDir] = useState<1 | -1>(1);
  const [blank, setBlank] = useState<"" | "black" | "white">("");
  const [ended, setEnded] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(true);
  const [typed, setTyped] = useState("");
  const [chrome, setChrome] = useState(true);
  const idx = order[pos] ?? 0;
  const posRef = useRef(pos);
  posRef.current = pos;

  const go = useCallback(
    (n: number) => {
      const cur = posRef.current;
      if (n >= order.length) {
        setEnded(true);
        return;
      }
      setEnded(false);
      const nn = Math.max(0, n);
      if (nn === cur) return;
      setDir(nn > cur ? 1 : -1);
      setPrev(order[cur]);
      setPos(nn);
    },
    [order],
  );
  const exit = useCallback(() => onExit(order[posRef.current] ?? start), [onExit, order, start]);

  useEffect(() => {
    const el = root.current;
    try {
      if (el && !document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
    } catch {
      /* fullscreen not allowed */
    }
    const onFs = () => {
      if (!document.fullscreenElement) exit();
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      try {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    let tm: ReturnType<typeof setTimeout>;
    const show = () => {
      setChrome(true);
      clearTimeout(tm);
      tm = setTimeout(() => setChrome(false), 2200);
    };
    show();
    window.addEventListener("pointermove", show);
    return () => {
      window.removeEventListener("pointermove", show);
      clearTimeout(tm);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      e.stopPropagation();
      if (/^\d$/.test(k)) {
        setTyped((s) => (s + k).slice(-3));
        return;
      }
      if (k === "Enter" && typed) {
        go(Number(typed) - 1);
        setTyped("");
        e.preventDefault();
        return;
      }
      setTyped("");
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"].includes(k)) {
        e.preventDefault();
        if (blank) setBlank("");
        else go(posRef.current + 1);
      } else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"].includes(k)) {
        e.preventDefault();
        if (ended) setEnded(false);
        else go(posRef.current - 1);
      } else if (k === "Home") go(0);
      else if (k === "End") go(order.length - 1);
      else if (k === "Escape") exit();
      else if (k === "b" || k === "B" || k === ".") setBlank((b) => (b === "black" ? "" : "black"));
      else if (k === "w" || k === "W" || k === ",") setBlank((b) => (b === "white" ? "" : "white"));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [go, exit, blank, ended, order.length, typed]);

  const mainView = (
    <div
      className="relative h-full w-full select-none"
      onClick={() => (blank ? setBlank("") : go(posRef.current + 1))}
      onContextMenu={(e) => {
        e.preventDefault();
        go(posRef.current - 1);
      }}
    >
      {ended ? (
        <div className="flex h-full items-center justify-center text-sm text-white/70">{t.presentEnd}</div>
      ) : (
        <Fit deck={deck} idx={idx} prev={prev} dir={dir} animate />
      )}
      {blank ? <div className="absolute inset-0" style={{ background: blank }} /> : null}
    </div>
  );

  const nextIdx = order[pos + 1];
  return (
    <div ref={root} className="fixed inset-0 z-[70] bg-black text-white" role="dialog" aria-modal="true" aria-label={t.present}>
      <style>{KEYFRAMES}</style>
      {presenter ? (
        <div className="grid h-full grid-rows-[1fr_auto] gap-3 p-3 lg:grid-cols-[1fr_minmax(260px,32%)] lg:grid-rows-1">
          <div className="min-h-0">{mainView}</div>
          <div className="flex min-h-0 flex-col gap-3 overflow-auto rounded-xl bg-white/5 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-white/70" aria-live="polite">
                {fmt(t.slideOf, { n: pos + 1, total: order.length })}
              </span>
              <div className="flex items-center gap-1">
                <span className="font-mono text-2xl tabular-nums" dir="ltr">
                  {pad(Math.floor(elapsed / 60))}:{pad(elapsed % 60)}
                </span>
                <IconButton label={running ? t.pauseTimer : t.resumeTimer} onClick={() => setRunning((r) => !r)} className="text-white hover:bg-white/10">
                  {running ? <Pause size={16} /> : <Play size={16} />}
                </IconButton>
                <IconButton label={t.resetTimer} onClick={() => setElapsed(0)} className="text-white hover:bg-white/10">
                  <RotateCcw size={16} />
                </IconButton>
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs uppercase tracking-wide text-white/50">{t.nextSlide}</div>
              <div className="aspect-video w-full overflow-hidden rounded-lg bg-white/10">{nextIdx != null ? <Fit deck={deck} idx={nextIdx} prev={null} dir={1} animate={false} /> : <div className="flex h-full items-center justify-center text-xs text-white/50">{t.presentEnd}</div>}</div>
            </div>
            <div className="min-h-0 flex-1">
              <div className="mb-1 text-xs uppercase tracking-wide text-white/50">{t.notes}</div>
              <div className="whitespace-pre-wrap text-base leading-relaxed" dir="auto">
                {deck.slides[idx]?.notes || <span className="text-white/40">{t.noNotes}</span>}
              </div>
            </div>
            <div className="flex gap-2">
              <IconButton label={t.prevSlide} onClick={() => go(pos - 1)} className="text-white hover:bg-white/10">
                <ChevronLeft size={18} />
              </IconButton>
              <IconButton label={t.nextSlide} onClick={() => go(pos + 1)} className="text-white hover:bg-white/10">
                <ChevronRight size={18} />
              </IconButton>
              <IconButton label={t.exitPresent} onClick={exit} className="ms-auto text-white hover:bg-white/10">
                <X size={18} />
              </IconButton>
            </div>
          </div>
        </div>
      ) : (
        <>
          {mainView}
          <div className={`absolute bottom-3 end-3 flex items-center gap-1 rounded-xl bg-black/60 p-1 transition-opacity ${chrome ? "opacity-100" : "pointer-events-none opacity-0"}`}>
            <IconButton label={t.prevSlide} onClick={() => go(pos - 1)} className="text-white hover:bg-white/10">
              <ChevronLeft size={18} />
            </IconButton>
            <span className="px-1 text-xs tabular-nums text-white/80" dir="ltr">
              {pos + 1} / {order.length}
            </span>
            <IconButton label={t.nextSlide} onClick={() => go(pos + 1)} className="text-white hover:bg-white/10">
              <ChevronRight size={18} />
            </IconButton>
            <IconButton label={t.exitPresent} onClick={exit} className="text-white hover:bg-white/10">
              <X size={18} />
            </IconButton>
          </div>
        </>
      )}
    </div>
  );
}
