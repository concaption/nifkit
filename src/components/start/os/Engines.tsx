"use client";
// Search engine glyphs (simple original letter marks, nothing loaded from the network) and the small menu in the
// Start search box that switches the engine. The choice is the same global setting as Customize > Web search engine.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "@/components/icons";
import { ENGINES, setStart, type Engine } from "@/lib/start";
import { cn } from "@/lib/utils";

/** Shape, colour and letter per engine. Distinct shapes so they differ without colour too. */
const MARK: Record<Engine, { fill: string; letter: string; shape: "circle" | "square" | "shield" | "drop" }> = {
  duckduckgo: { fill: "#de5833", letter: "D", shape: "circle" },
  google: { fill: "#3b78e7", letter: "G", shape: "circle" },
  bing: { fill: "#0f8a8a", letter: "b", shape: "square" },
  brave: { fill: "#f05a24", letter: "B", shape: "shield" },
  startpage: { fill: "#5a5fe6", letter: "S", shape: "drop" },
};

export function EngineGlyph({ engine, size = 20 }: { engine: Engine; size?: number }) {
  const m = MARK[engine] ?? MARK.duckduckgo;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="shrink-0">
      {m.shape === "circle" && <circle cx="12" cy="12" r="11" fill={m.fill} />}
      {m.shape === "square" && <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill={m.fill} />}
      {m.shape === "shield" && <path d="M12 1.5 21 4.5v6.8c0 5.4-3.7 9.6-9 11.2-5.3-1.6-9-5.8-9-11.2V4.5z" fill={m.fill} />}
      {m.shape === "drop" && <path d="M12 1.5c5.8 0 10.5 4.7 10.5 10.5S17.8 22.5 12 22.5H1.5V12C1.5 6.2 6.2 1.5 12 1.5z" fill={m.fill} />}
      <text x="12" y="16.6" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" fontFamily="system-ui, sans-serif">
        {m.letter}
      </text>
    </svg>
  );
}

export default function EngineMenu({ engine, label, title }: { engine: Engine; label: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const name = ENGINES.find((e) => e.id === engine)?.name ?? ENGINES[0].name;
  useEffect(() => {
    if (!open) return;
    setHi(Math.max(0, ENGINES.findIndex((e) => e.id === engine)));
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.focus();
  }, [open, hi]);
  const close = () => {
    setOpen(false);
    btn.current?.focus();
  };
  const pick = (e: Engine) => {
    setStart({ engine: e });
    close();
  };
  const onKey = (e: KeyboardEvent) => {
    const n = ENGINES.length;
    if (e.key === "ArrowDown") (e.preventDefault(), setHi((h) => (h + 1) % n));
    else if (e.key === "ArrowUp") (e.preventDefault(), setHi((h) => (h - 1 + n) % n));
    else if (e.key === "Home") (e.preventDefault(), setHi(0));
    else if (e.key === "End") (e.preventDefault(), setHi(n - 1));
    else if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), close());
    else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div className="relative -ms-1.5 flex shrink-0">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label.replace("{engine}", name)}
        title={label.replace("{engine}", name)}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) (e.preventDefault(), setOpen(true));
        }}
        className="flex h-9 items-center gap-0.5 rounded-xl ps-1.5 pe-1 text-text-tertiary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none aria-expanded:bg-surface-section touch:h-11 touch:ps-2.5"
      >
        <EngineGlyph engine={engine} />
        <ChevronDown size={13} aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div ref={menu} id={id} role="menu" aria-label={title} onKeyDown={onKey} className="animate-pop-in absolute start-0 top-full z-40 mt-2 w-56 rounded-2xl border border-border bg-surface-card p-1.5 shadow-2xl">
          <p className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-text-tertiary">{title}</p>
          {ENGINES.map((e, i) => (
            <button
              key={e.id}
              type="button"
              role="menuitemradio"
              aria-checked={e.id === engine}
              data-i={i}
              tabIndex={hi === i ? 0 : -1}
              onClick={() => pick(e.id)}
              onMouseMove={() => setHi(i)}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-[13.5px] text-text-primary outline-none hover:bg-surface-section focus:bg-surface-section touch:py-3"
            >
              <EngineGlyph engine={e.id} size={18} />
              <span className="min-w-0 flex-1 truncate">{e.name}</span>
              {e.id === engine && <Check size={15} aria-hidden="true" className="text-brand-primary" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
