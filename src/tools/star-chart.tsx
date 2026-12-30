"use client";
// Star chart: the sky dome for any place and time. Yale Bright Star Catalogue (public domain) to magnitude 6.5,
// constellation figures and names (d3-celestial data, BSD-3), Sun, Moon phase and planets from astronomy-engine
// (MIT), alt-az and equatorial grids, ecliptic, time scrubber, red night mode, PNG export and print.
// Everything is bundled, so it works offline; the device location is optional.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { Download, Moon, Pause, Play, Print, RotateCcw, ZoomIn, ZoomOut } from "@/components/icons";
import { ChipGroup, Check, ErrorText, MoreOptions, Panel, download, fmt, useUrlState, type ToolProps } from "./kit";
import { PlacePicker, placeTx, usePlace } from "./_faith/place";
import { MoonGlyph } from "./_faith/MoonGlyph";
import { type Astro, type Sky, altAz, apply, bodies as bodiesAt, eclipticPoints, eqjToHor, fromWall, loadAstro, loadSky, phaseKey, toWall, twilight, zoneOffset } from "./_kit-math/sky/sky";
import { type Hit, type Layers, type View, draw } from "./_kit-math/sky/render";

const LAYER_KEYS: (keyof Layers)[] = ["lines", "conNames", "starNames", "planets", "altaz", "equ", "ecliptic", "daylight", "below"];
const LAYER_CODE: Record<keyof Layers, string> = { lines: "l", conNames: "c", starNames: "s", planets: "p", altaz: "a", equ: "q", ecliptic: "e", daylight: "d", below: "b" };
const DEFAULT_LAYERS: Layers = { lines: true, conNames: true, starNames: true, planets: true, altaz: false, equ: false, ecliptic: false, daylight: true, below: false };
const encodeLayers = (l: Layers) => LAYER_KEYS.filter((k) => l[k]).map((k) => LAYER_CODE[k]).join("");
const decodeLayers = (s: string): Layers => Object.fromEntries(LAYER_KEYS.map((k) => [k, s.includes(LAYER_CODE[k])])) as Layers;
const FACING: Record<string, number> = { S: 0, W: 90, N: 180, E: 270 };

const pad2 = (n: number) => String(n).padStart(2, "0");
function hms(deg: number) {
  const h = (((deg / 15) % 24) + 24) % 24;
  const H = Math.floor(h);
  const M = Math.floor((h - H) * 60);
  const S = Math.round(((h - H) * 60 - M) * 60);
  return `${H}h ${pad2(M)}m ${pad2(S % 60)}s`;
}
function dms(deg: number) {
  const s = deg < 0 ? "-" : "+";
  const a = Math.abs(deg);
  const D = Math.floor(a);
  const M = Math.floor((a - D) * 60);
  return `${s}${D}° ${pad2(M)}′`;
}
const offStr = (min: number) => `UTC${min >= 0 ? "+" : "-"}${Math.floor(Math.abs(min) / 60)}${Math.abs(min) % 60 ? ":" + pad2(Math.abs(min) % 60) : ""}`;

type Sel = { kind: "star" | "body" | "con"; id: string | number } | null;

export default function StarChart({ t, c }: ToolProps) {
  const { place, setCity, setPoint } = usePlace({ fallback: "London|GB" });
  const [lang, setLang] = useState("en");
  const [sky, setSky] = useState<Sky | null>(null);
  const [A, setA] = useState<Astro | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [live, setLive] = useState(true);
  const [base, setBase] = useState(() => Date.now());
  const [offset, setOffset] = useState(0); // minutes
  const [playing, setPlaying] = useState(false);
  const [layers, setLayers] = useState<Layers>(DEFAULT_LAYERS);
  const [limit, setLimit] = useState(5.5);
  const [night, setNight] = useState(false);
  const [facing, setFacing] = useState("S");
  const [view, setView] = useState<{ zoom: number; x: number; y: number }>({ zoom: 1, x: 0, y: 0 });
  const [sel, setSel] = useState<Sel>(null);
  const [now, setNow] = useState(() => Date.now());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hitsRef = useRef<Hit[]>([]);
  const [size, setSize] = useState(560);
  const urlPlace = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => setLang((location.pathname.split("/")[1] || "en").slice(0, 2)), []);
  useEffect(() => {
    Promise.all([loadSky(), loadAstro()])
      .then(([s, a]) => {
        setSky(s);
        setA(a);
      })
      .catch(() => setLoadErr(t.loadError));
  }, [t.loadError]);
  // Live clock.
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, [live]);

  const time = (live ? now : base) + offset * 60000;

  // URL: place, time, view settings.
  useUrlState({
    lat: { value: place ? Math.round(place.lat * 100) / 100 : NaN, set: (v) => (urlPlace.current = { lat: v, lng: urlPlace.current?.lng ?? NaN }), parse: (r) => (Math.abs(+r) <= 90 ? +r : null), format: (v) => (Number.isFinite(v) ? String(v) : null) },
    lng: { value: place ? Math.round(place.lng * 100) / 100 : NaN, set: (v) => (urlPlace.current = { lat: urlPlace.current?.lat ?? NaN, lng: v }), parse: (r) => (Math.abs(+r) <= 180 ? +r : null), format: (v) => (Number.isFinite(v) ? String(v) : null) },
    t: { value: live && !offset ? 0 : Math.round(time / 60000), set: (v) => v > 0 && (setLive(false), setBase(v * 60000)), default: 0 },
    layers: { value: encodeLayers(layers), set: (v) => setLayers(decodeLayers(v)), default: encodeLayers(DEFAULT_LAYERS), maxLen: 12 },
    mag: { value: limit, set: (v) => setLimit(Math.max(1, Math.min(6.5, v))), default: 5.5 },
    night: { value: night, set: setNight, default: false },
    face: { value: facing, set: (v) => FACING[v] !== undefined && setFacing(v), default: "S" },
  });
  // Apply a place from the URL once the remembered place has loaded.
  useEffect(() => {
    const u = urlPlace.current;
    if (!place || !u || !Number.isFinite(u.lat) || !Number.isFinite(u.lng)) return;
    urlPlace.current = null;
    if (Math.abs(u.lat - place.lat) > 0.006 || Math.abs(u.lng - place.lng) > 0.006) setPoint(u.lat, u.lng, `${u.lat.toFixed(3)}, ${u.lng.toFixed(3)}`);
  }, [place, setPoint]);

  // Responsive square canvas.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize(Math.max(280, Math.min(el.clientWidth, 900))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Playback.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (ts: number) => {
      const dt = ts - last;
      last = ts;
      setOffset((o) => o + dt * 0.06); // 1 hour of sky per second
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const date = useMemo(() => new Date(time), [time]);
  const scene = useMemo(() => {
    if (!A || !place) return null;
    const m = eqjToHor(A, date, place.lat, place.lng);
    const bs = bodiesAt(A, date, place.lat, place.lng);
    const sun = bs.find((b) => b.id === "Sun")!;
    const sunAlt = altAz(apply(m, ...sun.v)).alt;
    return { m, bodies: bs, sunAlt };
  }, [A, place, date]);
  const ecl = useMemo(() => (A ? eclipticPoints(A) : []), [A]);

  const labels = useMemo(
    () => ({ N: t.cardN, E: t.cardE, S: t.cardS, W: t.cardW, NE: t.cardNE, SE: t.cardSE, SW: t.cardSW, NW: t.cardNW, body: (id: string) => t[`body${id}`] ?? id }),
    [t],
  );
  const conName = useCallback((id: string) => {
    const cn = sky?.cons.find((x) => x.id === id);
    return cn ? (cn.n[lang] ?? cn.n.en ?? id) : id;
  }, [sky, lang]);

  // Draw.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !sky || !scene) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v: View = { ...view, rot: FACING[facing] };
    hitsRef.current = draw(ctx, size, size, { sky, m: scene.m, bodies: scene.bodies, ecliptic: ecl, sunAlt: scene.sunAlt, limit, layers, view: v, palette: night ? "night" : "normal", lang, labels, highlight: sel });
  }, [sky, scene, ecl, size, view, facing, limit, layers, night, lang, labels, sel]);

  // Pointer: drag to pan, pinch / wheel to zoom, tap to identify.
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: number; dist: number } | null>(null);
  const zoomBy = useCallback((f: number, px?: number, py?: number) => {
    setView((v) => {
      const z = Math.max(1, Math.min(10, v.zoom * f));
      if (z === 1) return { zoom: 1, x: 0, y: 0 };
      // Keep the point under the cursor fixed.
      const R0 = (size / 2) * 0.92;
      const ox = px === undefined ? 0 : (px - size / 2) / R0;
      const oy = py === undefined ? 0 : (py - size / 2) / R0;
      const k = 1 / v.zoom - 1 / z;
      return { zoom: z, x: v.x + ox * k, y: v.y + oy * k };
    });
  }, [size]);
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    return () => cv.removeEventListener("wheel", onWheel);
  }, [zoomBy]);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = { moved: 0, dist: pinchDist() };
  };
  const pinchDist = () => {
    const p = [...ptrs.current.values()];
    return p.length >= 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const prev = ptrs.current.get(e.pointerId);
    if (!prev || !gesture.current) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current.moved += Math.abs(dx) + Math.abs(dy);
    if (ptrs.current.size >= 2) {
      const d = pinchDist();
      if (gesture.current.dist > 0 && d > 0) zoomBy(d / gesture.current.dist);
      gesture.current.dist = d;
      return;
    }
    setView((v) => {
      if (v.zoom <= 1) return v;
      const R = (size / 2) * 0.92 * v.zoom;
      return { ...v, x: v.x - dx / R, y: v.y - dy / R };
    });
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    ptrs.current.delete(e.pointerId);
    if (g && g.moved < 6 && ptrs.current.size === 0) {
      const r = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      let best: Hit | null = null;
      let bd = Infinity;
      for (const h of hitsRef.current) {
        const d = Math.hypot(h.x - x, h.y - y) - h.r;
        const pri = h.kind === "body" ? -4 : h.kind === "con" ? 4 : 0;
        if (d < 10 && d + pri < bd) {
          bd = d + pri;
          best = h;
        }
      }
      setSel(best ? { kind: best.kind, id: best.id } : null);
    }
    if (ptrs.current.size === 0) gesture.current = null;
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step = 0.12 / view.zoom;
    if (e.key === "+" || e.key === "=") zoomBy(1.25);
    else if (e.key === "-" || e.key === "_") zoomBy(0.8);
    else if (e.key === "0") setView({ zoom: 1, x: 0, y: 0 });
    else if (e.key === "ArrowLeft" && view.zoom > 1) setView((v) => ({ ...v, x: v.x - step }));
    else if (e.key === "ArrowRight" && view.zoom > 1) setView((v) => ({ ...v, x: v.x + step }));
    else if (e.key === "ArrowUp" && view.zoom > 1) setView((v) => ({ ...v, y: v.y - step }));
    else if (e.key === "ArrowDown" && view.zoom > 1) setView((v) => ({ ...v, y: v.y + step }));
    else if (e.key === "[" || e.key === ",") setOffset((o) => o - 60);
    else if (e.key === "]" || e.key === ".") setOffset((o) => o + 60);
    else return;
    e.preventDefault();
  };

  const tz = place?.tz ?? "UTC";
  const wall = toWall(time, tz);
  const offMin = zoneOffset(time, tz);
  const setWall = (w: string) => {
    const ms = fromWall(w, tz);
    if (!Number.isFinite(ms)) return;
    setLive(false);
    setBase(ms);
    setOffset(0);
  };
  const goNow = () => {
    setLive(true);
    setNow(Date.now());
    setOffset(0);
    setPlaying(false);
  };
  const tonight = () => {
    // 22:00 local tonight (or now if it is already night).
    const d = toWall(Date.now(), tz).slice(0, 10);
    setWall(`${d}T22:00`);
  };
  const shift = (min: number) => setOffset((o) => o + min);

  const fmtTime = (ms: number, withDate = true) => {
    try {
      return new Intl.DateTimeFormat(lang, { timeZone: tz, weekday: withDate ? "short" : undefined, day: withDate ? "numeric" : undefined, month: withDate ? "short" : undefined, hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
    } catch {
      return new Date(ms).toISOString();
    }
  };

  // Selection details.
  const details = useMemo(() => {
    if (!sel || !sky || !scene || !A || !place) return null;
    if (sel.kind === "star") {
      const i = sel.id as number;
      const nm = sky.names.get(i);
      const h = apply(scene.m, sky.vec[i * 3], sky.vec[i * 3 + 1], sky.vec[i * 3 + 2]);
      const { alt, az } = altAz(h);
      const ra = (Math.atan2(sky.vec[i * 3 + 1], sky.vec[i * 3]) * 180) / Math.PI;
      const dec = (Math.asin(sky.vec[i * 3 + 2]) * 180) / Math.PI;
      return { title: nm?.name || nm?.desig || fmt(t.starN, { n: i + 1 }), sub: [nm?.name ? nm.desig : "", nm?.con ? conName(nm.con) : "", nm?.hr ? `HR ${nm.hr}` : ""].filter(Boolean).join(" · "), mag: sky.mag[i], alt, az, ra, dec, rise: null as null | number, set: null as null | number };
    }
    if (sel.kind === "body") {
      const b = scene.bodies.find((x) => x.id === sel.id)!;
      const { alt, az } = altAz(apply(scene.m, ...b.v));
      const obs = new A.Observer(place.lat, place.lng, 0);
      const from = new Date(time - 12 * 3600000);
      let rise: number | null = null;
      let set: number | null = null;
      try {
        rise = A.SearchRiseSet(b.id as never, obs, +1, from, 2)?.date.getTime() ?? null;
        set = A.SearchRiseSet(b.id as never, obs, -1, from, 2)?.date.getTime() ?? null;
      } catch {
        /* polar */
      }
      return { title: labels.body(b.id), sub: b.id === "Moon" ? `${t[phaseKey(b.phase ?? 0)]} · ${Math.round((b.illum ?? 0) * 100)}%` : "", mag: b.mag, alt, az, ra: b.ra, dec: b.dec, rise, set };
    }
    const cn = sky.cons.find((x) => x.id === sel.id);
    if (!cn) return null;
    const { alt, az } = altAz(apply(scene.m, ...cn.v));
    return { title: conName(cn.id), sub: cn.n.la && cn.n.la !== conName(cn.id) ? cn.n.la : "", mag: NaN, alt, az, ra: cn.ra, dec: cn.dec, rise: null, set: null };
  }, [sel, sky, scene, A, place, time, labels, t, conName]);

  // Search list.
  const searchOptions = useMemo(() => {
    if (!sky) return [];
    const out: { value: string; label: string; description?: string }[] = [];
    for (const id of ["Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Sun"]) out.push({ value: `b:${id}`, label: labels.body(id), description: t.kindPlanet });
    const named = [...sky.names].filter(([, v]) => v.name).sort((a, b) => sky.mag[a[0]] - sky.mag[b[0]]);
    for (const [i, v] of named) out.push({ value: `s:${i}`, label: v.name, description: `${v.desig} · ${fmt(t.magN, { m: sky.mag[i].toFixed(1) })}` });
    for (const cn of sky.cons.slice().sort((a, b) => conName(a.id).localeCompare(conName(b.id)))) out.push({ value: `c:${cn.id}`, label: conName(cn.id), description: t.kindCon });
    return out;
  }, [sky, labels, t, conName]);
  const pickSearch = (v: string) => {
    const [k, id] = [v.slice(0, 1), v.slice(2)];
    const s: Sel = k === "b" ? { kind: "body", id } : k === "s" ? { kind: "star", id: +id } : { kind: "con", id };
    setSel(s);
  };

  // Summary: Sun, Moon, planets.
  const summary = useMemo(() => {
    if (!scene) return null;
    const tw = twilight(scene.sunAlt);
    const moon = scene.bodies.find((b) => b.id === "Moon")!;
    const moonAlt = altAz(apply(scene.m, ...moon.v)).alt;
    const planets = scene.bodies
      .filter((b) => !["Sun", "Moon"].includes(b.id))
      .map((b) => ({ b, ...altAz(apply(scene.m, ...b.v)) }))
      .sort((a, b) => b.alt - a.alt);
    return { tw, moon, moonAlt, planets };
  }, [scene]);

  async function exportImage(kind: "png" | "print") {
    if (!sky || !scene) return;
    const N = 2000;
    const cv = document.createElement("canvas");
    cv.width = N;
    cv.height = N + (kind === "print" ? 0 : 0);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const caption = `${place?.name ?? ""} (${place?.lat.toFixed(2)}, ${place?.lng.toFixed(2)}) · ${fmtTime(time)} ${offStr(offMin)}`;
    draw(ctx, N, N, { sky, m: scene.m, bodies: scene.bodies, ecliptic: ecl, sunAlt: scene.sunAlt, limit, layers, view: { ...view, rot: FACING[facing] }, palette: kind === "print" ? "print" : night ? "night" : "normal", lang, labels, highlight: sel, caption });
    const blob: Blob | null = await new Promise((r) => cv.toBlob(r, "image/png"));
    if (!blob) return;
    const name = `star-chart-${wall.replace(/[:T]/g, "-")}.png`;
    if (kind === "png") return download(blob, name, "image/png");
    const url = URL.createObjectURL(blob);
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(`<!doctype html><title>${t.printTitle}</title><style>@page{margin:12mm}body{margin:0;text-align:center;font:14px system-ui}img{width:100%;max-width:180mm}</style><img src="${url}" alt="">`);
    doc.close();
    const img = doc.querySelector("img");
    const go = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      setTimeout(() => {
        frame.remove();
        URL.revokeObjectURL(url);
      }, 60000);
    };
    if (img && !img.complete) img.onload = go;
    else go();
  }

  const layerLabel: Record<keyof Layers, string> = { lines: t.layLines, conNames: t.layConNames, starNames: t.layStarNames, planets: t.layPlanets, altaz: t.layAltAz, equ: t.layEqu, ecliptic: t.layEcliptic, daylight: t.layDaylight, below: t.layBelow };
  const twText = summary ? t[`tw_${summary.tw}`] : "";

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        {place ? <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} /> : <div className="h-[74px]" />}
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-60">
            <DateTimePicker label={fmt(t.timeAt, { tz: `${tz} ${offStr(offMin)}` })} value={wall} onChange={setWall} />
          </div>
          <Button type="button" variant={live && !offset ? "primary" : "secondary"} onClick={goNow}>
            {t.now}
          </Button>
          <Button type="button" variant="secondary" onClick={tonight}>
            {t.tonight}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton label={playing ? t.pause : t.play} variant="secondary" size="md" onClick={() => setPlaying((p) => !p)}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </IconButton>
          <div className="min-w-0 flex-1 basis-48">
            <Slider
              label={t.scrub}
              value={Math.max(-720, Math.min(720, Math.round(offset)))}
              onChange={(v) => (setPlaying(false), setOffset(v))}
              min={-720}
              max={720}
              step={5}
              thumbLabel={t.scrub}
              formatValue={(v) => `${v >= 0 ? "+" : "-"}${Math.floor(Math.abs(v) / 60)}:${pad2(Math.abs(v) % 60)}`}
            />
          </div>
          <ChipGroup label={t.stepTime} size="sm" onPick={(v) => shift(v)} options={[-1440, -60, 60, 1440].map((m) => ({ value: m, label: m === -1440 ? t.minusDay : m === -60 ? t.minusHour : m === 60 ? t.plusHour : t.plusDay }))} />
        </div>
      </Panel>

      {loadErr && <ErrorText variant="panel" msg={loadErr} />}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-2 lg:sticky lg:top-20 lg:self-start">
          <div ref={wrapRef} className="relative w-full overflow-hidden rounded-2xl border border-border bg-[#050812]" style={{ aspectRatio: "1 / 1" }}>
            {(!sky || !scene) && !loadErr && <div className="absolute inset-0 grid place-items-center text-sm text-white/70">{t.loading}</div>}
            <canvas
              ref={canvasRef}
              style={{ width: size, height: size, touchAction: "none" }}
              className="block max-w-full cursor-grab focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary active:cursor-grabbing"
              tabIndex={0}
              role="img"
              aria-label={fmt(t.chartLabel, { place: place?.name ?? "", time: fmtTime(time) })}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onKeyDown={onKey}
            />
            <div className="absolute end-2 top-2 flex flex-col gap-1.5">
              <IconButton label={t.zoomIn} variant="secondary" size="sm" onClick={() => zoomBy(1.4)}>
                <ZoomIn size={15} />
              </IconButton>
              <IconButton label={t.zoomOut} variant="secondary" size="sm" onClick={() => zoomBy(1 / 1.4)}>
                <ZoomOut size={15} />
              </IconButton>
              {view.zoom > 1 && (
                <IconButton label={t.resetView} variant="secondary" size="sm" onClick={() => setView({ zoom: 1, x: 0, y: 0 })}>
                  <RotateCcw size={15} />
                </IconButton>
              )}
            </div>
            <div className="pointer-events-none absolute start-3 top-3 rounded-lg bg-black/45 px-2 py-1 text-[12px] leading-4 text-white/90" dir="auto">
              <div className="font-semibold">{place?.name}</div>
              <div>{fmtTime(time)}</div>
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.chartHint}</p>
        </div>

        <div className="min-w-0 space-y-3">
          <Panel className="space-y-2" aria-live="polite">
            {details ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-text-primary">{details.title}</div>
                    {details.sub && <div className="text-[13px] text-text-secondary">{details.sub}</div>}
                  </div>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSel(null)}>
                    {c.clear}
                  </Button>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
                  <dt className="text-text-tertiary">{t.altitude}</dt>
                  <dd dir="ltr" className="text-end tabular-nums text-text-primary">
                    {details.alt.toFixed(1)}° {details.alt < 0 ? `(${t.belowHorizon})` : ""}
                  </dd>
                  <dt className="text-text-tertiary">{t.azimuth}</dt>
                  <dd dir="ltr" className="text-end tabular-nums text-text-primary">
                    {details.az.toFixed(1)}° {compass(details.az, labels)}
                  </dd>
                  {Number.isFinite(details.mag) && (
                    <>
                      <dt className="text-text-tertiary">{t.magnitude}</dt>
                      <dd dir="ltr" className="text-end tabular-nums text-text-primary">
                        {details.mag.toFixed(2)}
                      </dd>
                    </>
                  )}
                  <dt className="text-text-tertiary">{t.ra}</dt>
                  <dd dir="ltr" className="text-end tabular-nums text-text-primary">
                    {hms(details.ra)}
                  </dd>
                  <dt className="text-text-tertiary">{t.dec}</dt>
                  <dd dir="ltr" className="text-end tabular-nums text-text-primary">
                    {dms(details.dec)}
                  </dd>
                  {details.rise != null && (
                    <>
                      <dt className="text-text-tertiary">{t.rises}</dt>
                      <dd className="text-end tabular-nums text-text-primary">{fmtTime(details.rise)}</dd>
                    </>
                  )}
                  {details.set != null && (
                    <>
                      <dt className="text-text-tertiary">{t.sets}</dt>
                      <dd className="text-end tabular-nums text-text-primary">{fmtTime(details.set)}</dd>
                    </>
                  )}
                </dl>
              </>
            ) : (
              <p className="text-[13px] text-text-secondary">{t.tapHint}</p>
            )}
            <Select label={t.find} value="" onChange={pickSearch} options={searchOptions} searchable placeholder={t.findPlaceholder} size="sm" />
          </Panel>

          {summary && (
            <Panel className="space-y-3">
              <div className="flex items-center gap-3">
                <MoonGlyph angle={summary.moon.phase ?? 0} size={40} south={(place?.lat ?? 0) < 0} label={t[phaseKey(summary.moon.phase ?? 0)]} />
                <div className="min-w-0 text-[13px]">
                  <div className="font-medium text-text-primary">{t[phaseKey(summary.moon.phase ?? 0)]}</div>
                  <div className="text-text-secondary">
                    {fmt(t.moonLine, { pct: Math.round((summary.moon.illum ?? 0) * 100), alt: summary.moonAlt.toFixed(0) })}
                  </div>
                </div>
              </div>
              <div className="text-[13px] text-text-secondary">
                <span className="font-medium text-text-primary">{twText}</span> · {fmt(t.sunLine, { alt: scene!.sunAlt.toFixed(0) })}
              </div>
              <ul className="space-y-1">
                {summary.planets.map(({ b, alt, az }) => (
                  <li key={b.id}>
                    <button
                      type="button"
                      onClick={() => setSel({ kind: "body", id: b.id })}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-start text-[13px] hover:bg-surface-section focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                    >
                      <span className={alt > 0 ? "font-medium text-text-primary" : "text-text-tertiary"}>{labels.body(b.id)}</span>
                      <span dir="ltr" className={`tabular-nums ${alt > 0 ? "text-text-secondary" : "text-text-tertiary"}`}>
                        {alt > 0 ? `${alt.toFixed(0)}° ${compass(az, labels)} · ${b.mag.toFixed(1)}` : t.down}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant={night ? "primary" : "secondary"} className="gap-1.5" onClick={() => setNight((n) => !n)} aria-pressed={night}>
            <Moon size={16} aria-hidden="true" />
            {t.nightMode}
          </Button>
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => exportImage("png")} disabled={!scene}>
            <Download size={16} aria-hidden="true" />
            {t.downloadPng}
          </Button>
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => exportImage("print")} disabled={!scene}>
            <Print size={16} aria-hidden="true" />
            {t.print}
          </Button>
        </div>
        <ChipGroup label={t.facing} showLabel="inline" value={facing} onChange={setFacing} options={["N", "E", "S", "W"].map((f) => ({ value: f, label: t[`card${f}`] }))} />
        <div className="max-w-md">
          <Slider label={t.limitMag} value={limit} onChange={setLimit} min={1} max={6.5} step={0.5} formatValue={(v) => v.toFixed(1)} thumbLabel={t.limitMag} />
          <p className="mt-1 text-xs text-text-tertiary">{t.limitHint}</p>
        </div>
        <MoreOptions c={c} defaultOpen>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {LAYER_KEYS.map((k) => (
              <Check key={k} label={layerLabel[k]} v={layers[k]} set={(b) => setLayers((l) => ({ ...l, [k]: b }))} />
            ))}
          </div>
        </MoreOptions>
        <p className="text-xs text-text-tertiary">{t.credits}</p>
      </Panel>
    </div>
  );
}

function compass(az: number, l: { N: string; NE: string; E: string; SE: string; S: string; SW: string; W: string; NW: string }) {
  const k = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
  return l[k[Math.round(az / 45) % 8]];
}

