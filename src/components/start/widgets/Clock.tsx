"use client";
// Greeting + clock in three styles: digital, analog (SVG) and flip (CSS cards).
import { intlLocale } from "@/lib/i18n";
import { useLayoutEffect, useRef } from "react";
import { dtf, useNow } from "@/lib/start-time";
import type { StartPrefs } from "@/lib/start";
import type { ClockStyle } from "@/lib/focus/modes";
import { cn } from "@/lib/utils";
import type { Ui } from "./common";

/** s = compact, m = default, xl = the hero of a sparse layout (Minimal, Relax, Night). */
export type ClockSize = "s" | "m" | "xl";
type P = { locale: string; ui: Ui; name: string; hour: StartPrefs["clock"]; onImage: boolean; compact: boolean; style: ClockStyle; still: boolean; size?: ClockSize; align?: "center" | "start" };

export default function Greeting({ locale, ui, name, hour, onImage, compact, style, still, size: sizeProp, align = "center" }: P) {
  const size: ClockSize = sizeProp ?? (compact ? "s" : "m");
  // Only the analog face shows seconds; the other styles change once a minute, so they render once a minute.
  // Paused while the tab is hidden and re-synced on return (src/lib/start-time.ts).
  const now = useNow(style === "analog" && !still ? 1000 : 60_000);
  const h = now.getHours();
  const base = h < 5 ? ui.startGoodNight : h < 12 ? ui.startGoodMorning : h < 18 ? ui.startGoodAfternoon : ui.startGoodEvening;
  const greet = name.trim() ? ui.startGreetName.replace("{greeting}", base).replace("{name}", name.trim()) : base;
  const h12 = hour === "auto" ? undefined : hour === "12";
  const time = dtf(intlLocale(locale), { hour: "numeric", minute: "2-digit", ...(h12 === undefined ? {} : { hour12: h12 }) }).format(now);
  const date = dtf(intlLocale(locale), { weekday: "long", month: "long", day: "numeric" }).format(now);
  return (
    <div className={cn(align === "start" ? "text-start" : "text-center", onImage ? "text-white [text-shadow:0_1px_12px_rgb(0_0_0/0.35)]" : "text-text-primary")}>
      <p className={cn("text-[15px] font-medium", onImage ? "text-white/85" : "text-text-secondary")} dir="auto">
        {greet}
      </p>
      {style === "analog" ? (
        <Analog now={now} size={size === "s" ? 150 : size === "xl" ? 280 : 200} seconds={!still} label={time} start={align === "start"} />
      ) : style === "flip" ? (
        <Flip now={now} locale={locale} h12={h12} size={size} still={still} label={time} start={align === "start"} />
      ) : (
        <p
          className={cn(
            "mt-1 font-semibold tabular-nums tracking-tight [unicode-bidi:plaintext]",
            size === "s" ? "text-[44px] leading-[52px]" : size === "xl" ? "text-[72px] leading-[80px] @xl:text-[112px] @xl:leading-[116px] @xl:tracking-[-0.03em]" : "text-[64px] leading-[72px] @xl:text-[80px] @xl:leading-[88px]",
          )}
          aria-live="off"
          data-start-time=""
        >
          {time}
        </p>
      )}
      <p className={cn("mt-1 text-[14px]", onImage ? "text-white/80" : "text-text-secondary")}>{date}</p>
    </div>
  );
}

function Analog({ now, size, seconds, label, start }: { now: Date; size: number; seconds: boolean; label: string; start?: boolean }) {
  const s = now.getSeconds();
  const m = now.getMinutes() + s / 60;
  const h = (now.getHours() % 12) + m / 60;
  const hand = (deg: number, len: number, w: number, cls: string) => (
    <line x1="50" y1="50" x2="50" y2={50 - len} strokeWidth={w} strokeLinecap="round" className={cls} transform={`rotate(${deg} 50 50)`} />
  );
  return (
    <div className={cn("mt-3 flex", start ? "justify-start" : "justify-center")}>
      <svg viewBox="0 0 100 100" width={size} height={size} className="max-w-[70vw]" role="img" aria-label={label} style={{ filter: "drop-shadow(0 1px 2px rgb(0 0 0 / 0.08))" }}>
        <circle cx="50" cy="50" r="48" className="fill-surface-card/90 stroke-border" strokeWidth="1" />
        {Array.from({ length: 60 }, (_, i) => (
          <line
            key={i}
            x1="50"
            y1={i % 5 ? 5.5 : 5}
            x2="50"
            y2={i % 5 ? 7.5 : 11}
            strokeWidth={i % 5 ? 0.6 : 1.6}
            strokeLinecap="round"
            className={i % 5 ? "stroke-text-tertiary/60" : "stroke-text-secondary"}
            transform={`rotate(${i * 6} 50 50)`}
          />
        ))}
        {hand(h * 30, 24, 3.2, "stroke-text-primary")}
        {hand(m * 6, 35, 2.2, "stroke-text-primary")}
        {seconds && hand(s * 6, 38, 0.9, "stroke-brand-primary")}
        <circle cx="50" cy="50" r="2.2" className={seconds ? "fill-brand-primary" : "fill-text-primary"} />
      </svg>
    </div>
  );
}

function Flip({ now, locale, h12, size, still, label, start }: { now: Date; locale: string; h12: boolean | undefined; size: ClockSize; still: boolean; label: string; start?: boolean }) {
  const compact = size === "s";
  const parts = dtf(intlLocale(locale), { hour: "2-digit", minute: "2-digit", ...(h12 === undefined ? {} : { hour12: h12 }), numberingSystem: "latn" }).formatToParts(now);
  const hh = parts.find((p) => p.type === "hour")?.value ?? "";
  const mm = parts.find((p) => p.type === "minute")?.value ?? "";
  const ap = parts.find((p) => p.type === "dayPeriod")?.value;
  return (
    <div className={cn("mt-3 flex items-center gap-2 @xl:gap-3", start ? "justify-start" : "justify-center")} role="img" aria-label={label} dir="ltr">
      <Card v={hh} size={size} still={still} />
      <span className={cn("font-semibold text-text-tertiary", compact ? "text-3xl" : size === "xl" ? "text-5xl @xl:text-6xl" : "text-5xl")} aria-hidden="true">
        :
      </span>
      <Card v={mm} size={size} still={still} />
      {ap && <span className="self-end pb-2 text-[13px] font-semibold uppercase text-text-secondary">{ap}</span>}
    </div>
  );
}

/** One flip card. On change, the new digits flip in (Web Animations, skipped when still or reduced motion). */
function Card({ v, size, still }: { v: string; size: ClockSize; still: boolean }) {
  const top = useRef<HTMLSpanElement>(null);
  const prev = useRef(v);
  useLayoutEffect(() => {
    if (prev.current === v) return;
    prev.current = v;
    if (still || !top.current?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    top.current.animate([{ transform: "perspective(400px) rotateX(-90deg)", opacity: 0.3 }, { transform: "perspective(400px) rotateX(0deg)", opacity: 1 }], { duration: 380, easing: "cubic-bezier(.2,.7,.3,1)" });
  }, [v, still]);
  return (
    <div
      className={cn(
        "relative grid place-items-center overflow-hidden rounded-2xl border border-border bg-surface-card font-semibold tabular-nums text-text-primary shadow-card",
        size === "s" ? "h-[72px] w-[78px] text-[46px]" : size === "xl" ? "h-[112px] w-[120px] text-[74px] @xl:h-[156px] @xl:w-[164px] @xl:text-[108px]" : "h-[104px] w-[112px] text-[68px] @xl:h-[124px] @xl:w-[132px] @xl:text-[84px]",
      )}
    >
      <span ref={top} className="relative inline-block">{v}</span>
      <div className="absolute inset-x-0 top-1/2 h-px bg-border" aria-hidden="true" />
    </div>
  );
}
