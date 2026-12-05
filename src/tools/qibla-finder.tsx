"use client";
// Qibla finder: great-circle direction to the Kaaba from any city or the device position, a live
// compass on phones (device orientation), the angle from north for a normal compass, and the times
// today when the sun (or your shadow) points to the qibla. Works offline.
import { useEffect, useRef, useState } from "react";
import { Compass, Info, Sun } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { useNow } from "./_utilities-2/hooks";
import { useStoredSettings } from "./_pdf-3/settings";
import { Note } from "./_pdf-3/ui";
import { compassPoint, distanceKm, KAABA, qiblaBearing, sunQibla } from "./_islamic/astro";
import { PlacePicker, placeTx, usePlace } from "./_islamic/location";
import { clockTime, num, pageLang, ymdIn } from "./_islamic/format";
import { fromWall } from "./_utilities-2/tz";

type OrientationEvt = DeviceOrientationEvent & { webkitCompassHeading?: number };
type PermissionCtor = { requestPermission?: () => Promise<"granted" | "denied"> };

/** Live compass heading (degrees from north), or null. `start` must run from a tap (iOS asks permission). */
function useHeading() {
  const [heading, setHeading] = useState<number | null>(null);
  const [state, setState] = useState<"off" | "on" | "denied" | "none">("off");
  const smooth = useRef<number | null>(null);
  const supported = typeof window !== "undefined" && "DeviceOrientationEvent" in window;

  useEffect(() => {
    if (state !== "on") return;
    let gotAbsolute = false;
    const onEvt = (e: Event, absolute: boolean) => {
      const ev = e as OrientationEvt;
      let h: number | null = null;
      if (typeof ev.webkitCompassHeading === "number") h = ev.webkitCompassHeading;
      else if (ev.alpha !== null && (absolute || ev.absolute)) h = 360 - ev.alpha;
      if (h === null) return;
      if (absolute) gotAbsolute = true;
      else if (gotAbsolute && typeof ev.webkitCompassHeading !== "number") return;
      const angle = (screen.orientation?.angle ?? 0) as number;
      h = (h + angle + 360) % 360;
      // Low-pass filter along the shortest way round, so the dial does not jitter.
      const prev = smooth.current;
      const next = prev === null ? h : (prev + ((((h - prev + 540) % 360) - 180) * 0.25) + 360) % 360;
      smooth.current = next;
      setHeading(next);
    };
    const abs = (e: Event) => onEvt(e, true);
    const rel = (e: Event) => onEvt(e, false);
    window.addEventListener("deviceorientationabsolute", abs);
    window.addEventListener("deviceorientation", rel);
    const id = setTimeout(() => smooth.current === null && setState("none"), 4000);
    return () => {
      window.removeEventListener("deviceorientationabsolute", abs);
      window.removeEventListener("deviceorientation", rel);
      clearTimeout(id);
    };
  }, [state]);

  const start = async () => {
    const ctor = (window.DeviceOrientationEvent as unknown as PermissionCtor) ?? {};
    if (typeof ctor.requestPermission === "function") {
      try {
        if ((await ctor.requestPermission()) !== "granted") return setState("denied");
      } catch {
        return setState("denied");
      }
    }
    smooth.current = null;
    setState("on");
  };
  const stop = () => {
    setState("off");
    setHeading(null);
  };
  return { heading, state, start, stop, supported };
}

export default function QiblaFinder({ t }: ToolProps) {
  const lang = pageLang();
  const now = useNow(60000);
  const { place, setCity, setPoint } = usePlace();
  const [s, set] = useStoredSettings("qibla-finder", { units: "km" as "km" | "mi", clock: "auto" as "auto" | "12" | "24" });
  const { heading, state, start, stop, supported } = useHeading();
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  const wasAligned = useRef(false);

  const bearing = place ? qiblaBearing(place.lat, place.lng) : 0;
  const live = state === "on" && heading !== null;
  const delta = live ? ((bearing - heading! + 540) % 360) - 180 : 0; // + = turn right
  const aligned = live && Math.abs(delta) < 4;
  useEffect(() => {
    if (aligned && !wasAligned.current) navigator.vibrate?.(60);
    wasAligned.current = aligned;
  }, [aligned]);

  if (!place || !now) return <div className="panel h-72 skeleton" aria-busy="true" />;

  const km = distanceKm(place.lat, place.lng, KAABA.lat, KAABA.lng);
  const dist = s.units === "km" ? km : km * 0.621371;
  const p = ymdIn(now.getTime(), place.tz);
  const dayStart = fromWall(p.y, p.m, p.d, 0, 0, place.tz).getTime();
  const sun = sunQibla(dayStart, place.lat, place.lng, bearing);
  const time = (ms: number) => clockTime(ms, place.tz, s.clock, lang);
  const deg = (v: number) => `${num(Math.round(v * 10) / 10, lang)}°`;
  const atKaaba = km < 0.2;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel">
        <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
      </div>

      <section aria-label={t.compass} className={cn("panel flex flex-col items-center gap-4 transition-colors", aligned && "border-semantic-success")}>
        <Dial bearing={bearing} heading={live ? heading! : 0} live={live} aligned={aligned} letters={[t.dN, t.dE, t.dS, t.dW]} label={t.qibla} />
        <div className="text-center" aria-live="polite">
          {atKaaba ? (
            <p className="text-lg font-semibold text-text-primary">{t.atKaaba}</p>
          ) : live ? (
            <p className={cn("text-lg font-semibold", aligned ? "text-semantic-success" : "text-text-primary")}>{aligned ? t.facing : fmt(delta > 0 ? t.turnRight : t.turnLeft, { deg: num(Math.round(Math.abs(delta)), lang) })}</p>
          ) : (
            <p className="text-lg font-semibold text-text-primary">{fmt(t.howTo, { deg: deg(bearing), point: compassPoint(bearing) })}</p>
          )}
          <p className="mt-1 text-sm text-text-secondary">{live ? t.holdFlat : t.compassHint}</p>
        </div>
        {supported && touch && (
          <div className="flex flex-wrap justify-center gap-2">
            {state === "on" ? (
              <Button type="button" variant="secondary" onClick={stop}>
                {t.stopCompass}
              </Button>
            ) : (
              <Button type="button" variant="primary" className="gap-1.5" onClick={start}>
                <Compass size={16} aria-hidden="true" />
                {t.startCompass}
              </Button>
            )}
          </div>
        )}
        {state === "denied" && <p className="text-sm text-semantic-error">{t.compassDenied}</p>}
        {state === "none" && <p className="text-sm text-text-secondary">{t.noCompass}</p>}
      </section>

      <Stats className="lg:grid-cols-3">
        <Stat label={t.qiblaDirection} value={<span dir="ltr">{deg(bearing)} {compassPoint(bearing)}</span>} hint={t.fromNorth} />
        <Stat label={t.distance} value={<span dir="ltr">{num(Math.round(dist), lang)} {s.units === "km" ? t.km : t.mi}</span>} hint={t.toKaaba} />
        <Stat label={t.yourHeading} value={<span dir="ltr">{live ? `${num(Math.round(heading!), lang)}°` : "-"}</span>} hint={live ? compassPoint(heading!) : t.compassOff} />
      </Stats>

      <section aria-label={t.sunMethod} className="panel space-y-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
          <Sun size={16} aria-hidden="true" />
          {t.sunMethod}
        </h2>
        {sun.face || sun.shadow ? (
          <ul className="space-y-1 text-sm text-text-secondary">
            {sun.face && <li>{fmt(t.sunFace, { time: time(sun.face) })}</li>}
            {sun.shadow && <li>{fmt(t.sunShadow, { time: time(sun.shadow) })}</li>}
          </ul>
        ) : (
          <p className="text-sm text-text-secondary">{t.sunNone}</p>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={t.units}
          value={s.units}
          onChange={(v) => set({ units: v })}
          options={[
            { value: "km", label: t.km },
            { value: "mi", label: t.mi },
          ]}
        />
        <Segmented
          label={t.clock}
          value={s.clock}
          onChange={(v) => set({ clock: v })}
          options={[
            { value: "auto", label: t.auto },
            { value: "12", label: "12h" },
            { value: "24", label: "24h" },
          ]}
        />
      </div>
      <Note icon={<Info size={16} aria-hidden="true" />}>{t.calibrate}</Note>
    </div>
  );
}

/** Compass rose. With a live heading the rose turns so north points north; the gold needle is the qibla. */
function Dial({ bearing, heading, live, aligned, letters, label }: { bearing: number; heading: number; live: boolean; aligned: boolean; letters: string[]; label: string }) {
  const rot = live ? -heading : 0;
  return (
    <div className="relative aspect-square w-full max-w-[18rem]" dir="ltr">
      {/* Fixed "you are facing" marker at the top. */}
      <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <path d="M100 4 L106 16 L94 16 Z" className={aligned ? "fill-semantic-success" : "fill-text-primary"} />
      </svg>
      <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label={`${label} ${Math.round(bearing)}°`}>
        <g style={{ transform: `rotate(${rot}deg)`, transformOrigin: "100px 100px", transition: live ? "transform 120ms linear" : "transform 600ms ease" }}>
          <circle cx="100" cy="100" r="80" className={cn("fill-surface-section", aligned ? "stroke-semantic-success" : "stroke-border")} strokeWidth="2" />
          {Array.from({ length: 72 }, (_, i) => {
            const a = (i * 5 * Math.PI) / 180;
            const long = i % 18 === 0;
            const mid = i % 6 === 0;
            const r1 = long ? 66 : mid ? 70 : 74;
            return <line key={i} x1={100 + Math.sin(a) * r1} y1={100 - Math.cos(a) * r1} x2={100 + Math.sin(a) * 78} y2={100 - Math.cos(a) * 78} className="stroke-text-tertiary" strokeWidth={long ? 2 : 1} strokeLinecap="round" />;
          })}
          {letters.map((l, i) => {
            const a = (i * 90 * Math.PI) / 180;
            return (
              <text key={i} x={100 + Math.sin(a) * 54} y={100 - Math.cos(a) * 54} textAnchor="middle" dominantBaseline="central" fontSize="13" fontWeight="700" className={i === 0 ? "fill-semantic-error" : "fill-text-secondary"} style={{ transform: `rotate(${-rot}deg)`, transformBox: "fill-box", transformOrigin: "center" }}>
                {l}
              </text>
            );
          })}
          {/* Qibla needle */}
          <g style={{ transform: `rotate(${bearing}deg)`, transformOrigin: "100px 100px" }}>
            <line x1="100" y1="100" x2="100" y2="30" stroke="#b8860b" strokeWidth="3.5" strokeLinecap="round" />
            <rect x="91" y="12" width="18" height="18" rx="2.5" fill="#1f1f1f" stroke="#b8860b" strokeWidth="2" />
            <line x1="91" y1="17.5" x2="109" y2="17.5" stroke="#b8860b" strokeWidth="1.6" />
          </g>
          <circle cx="100" cy="100" r="5" className="fill-text-primary" />
        </g>
      </svg>
    </div>
  );
}
