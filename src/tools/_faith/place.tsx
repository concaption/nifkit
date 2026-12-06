"use client";
// The place a time-of-day tool calculates for: a city from the offline list (./cities, about 950), the
// device's position, or typed coordinates. One place is remembered per device and shared by every tool
// (prayer times, qibla, sunrise, moonrise, zmanim, panchang...).
//
//   const { place, setCity, setPoint } = usePlace();          // place is null until mounted
//   <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
//
// placeTx(t) reads these keys from the tool's strings: city, searchCity, useLocation, locating,
// locationDenied, coordinates, latitude, longitude, apply, myLocation, badCoords.
import { useCallback, useEffect, useMemo, useState } from "react";
import { MapPin, Target } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cities, cityById, cityId, type City } from "./cities";
import { ErrorText } from "../kit";

export type Place = { name: string; cc: string; lat: number; lng: number; tz: string; gps: boolean };
type Saved = { kind: "city"; id: string } | { kind: "gps"; lat: number; lng: number; tz: string; name: string; cc: string };
const KEY = "nifkit:place";
/** Older key used by the Islamic tools before the place became shared; read as a fallback. */
const OLD_KEY = "nifkit:islamic:place";

/** Great-circle distance in km (haversine). */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const localZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

/** First listed city in the browser's time zone (the list is ordered by importance), else the fallback city (default Makkah). */
function guessCity(fallback?: string): City {
  const tz = localZone();
  const all = cities();
  return all.find((c) => c.tz === tz) ?? (fallback ? cityById(fallback) : undefined) ?? all[0];
}

const fromCity = (c: City): Place => ({ name: c.name, cc: c.cc, lat: c.lat, lng: c.lng, tz: c.tz, gps: false });

/** Nearest listed city, for naming a GPS position. */
export function nearest(lat: number, lng: number) {
  let best = cities()[0],
    km = Infinity;
  for (const c of cities()) {
    const d = distanceKm(lat, lng, c.lat, c.lng);
    if (d < km) (km = d), (best = c);
  }
  return { city: best, km };
}

/**
 * The remembered place (null until mounted, then a city guessed from the device zone).
 * `fallback`: cityId ("London|GB") used when no listed city shares the device zone; default Makkah.
 */
export function usePlace(opts: { fallback?: string } = {}) {
  const [place, setPlaceState] = useState<Place | null>(null);
  const fallback = opts.fallback;
  useEffect(() => {
    let p: Place | null = null;
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY) ?? "null") as Saved | null;
      if (s?.kind === "city") {
        const c = cityById(s.id);
        if (c) p = fromCity(c);
      } else if (s?.kind === "gps" && Number.isFinite(s.lat) && Number.isFinite(s.lng)) p = { name: s.name, cc: s.cc, lat: s.lat, lng: s.lng, tz: s.tz || localZone(), gps: true };
    } catch {
      /* storage blocked */
    }
    setPlaceState(p ?? fromCity(guessCity(fallback)));
  }, [fallback]);
  const save = useCallback((p: Place, saved: Saved) => {
    setPlaceState(p);
    try {
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {
      /* storage blocked */
    }
  }, []);
  const setCity = useCallback(
    (id: string) => {
      const c = cityById(id);
      if (c) save(fromCity(c), { kind: "city", id: cityId(c) });
    },
    [save],
  );
  /** A position (device or typed). Named after the nearest city when it is close, time zone of this device. */
  const setPoint = useCallback(
    (lat: number, lng: number, label: string, tz?: string) => {
      const { city, km } = nearest(lat, lng);
      const zone = tz ?? (km < 150 ? city.tz : localZone());
      const name = km < 25 ? city.name : label;
      save({ name, cc: km < 150 ? city.cc : "", lat, lng, tz: zone, gps: true }, { kind: "gps", lat, lng, tz: zone, name, cc: km < 150 ? city.cc : "" });
    },
    [save],
  );
  return { place, setCity, setPoint };
}

type Tx = { city: string; search: string; useLocation: string; locating: string; locationDenied: string; coordinates: string; latitude: string; longitude: string; apply: string; myLocation: string; badCoords: string };

/** City search + "Use my location", with typed coordinates behind a small toggle. */
export function PlacePicker({ place, setCity, setPoint, tx, locale }: { place: Place; setCity: (id: string) => void; setPoint: (lat: number, lng: number, label: string, tz?: string) => void; tx: Tx; locale: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [manual, setManual] = useState(false);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const region = useMemo(() => {
    try {
      const dn = new Intl.DisplayNames([locale, "en"], { type: "region" });
      return (cc: string) => (cc ? dn.of(cc) ?? cc : "");
    } catch {
      return (cc: string) => cc;
    }
  }, [locale]);
  const options = useMemo(() => {
    const list = cities().map((c) => ({ value: cityId(c), label: c.name, description: region(c.cc) }));
    if (place.gps) list.unshift({ value: "__gps", label: place.name, description: `${place.lat.toFixed(3)}, ${place.lng.toFixed(3)}` });
    return list;
  }, [region, place]);
  const value = place.gps ? "__gps" : `${place.name}|${place.cc}`;

  const locate = () => {
    setErr("");
    if (!navigator.geolocation) return setErr(tx.locationDenied);
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        setPoint(+p.coords.latitude.toFixed(4), +p.coords.longitude.toFixed(4), tx.myLocation, localZone());
      },
      () => {
        setBusy(false);
        setErr(tx.locationDenied);
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  };
  const apply = () => {
    const a = parseFloat(lat.replace(",", ".")),
      b = parseFloat(lng.replace(",", "."));
    if (!(Math.abs(a) <= 90 && Math.abs(b) <= 180)) return setErr(tx.badCoords);
    setErr("");
    setPoint(a, b, `${a.toFixed(3)}, ${b.toFixed(3)}`);
    setManual(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <Select label={tx.city} searchPlaceholder={tx.search} value={value} onChange={(v) => v !== "__gps" && setCity(v)} options={options} searchable panelMinWidth={280} />
        </div>
        <Button type="button" variant="secondary" className="gap-1.5" onClick={locate} isLoading={busy} aria-label={tx.useLocation}>
          <Target size={16} aria-hidden="true" />
          <span>{busy ? tx.locating : tx.useLocation}</span>
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-tertiary">
        <span className="inline-flex items-center gap-1" dir="ltr">
          <MapPin size={13} aria-hidden="true" />
          {place.lat.toFixed(3)}, {place.lng.toFixed(3)} · {place.tz}
        </span>
        <button type="button" className="rounded-sm text-brand-primary underline-offset-2 hover:underline focus-visible:shadow-focus focus-visible:outline-none" onClick={() => setManual((m) => !m)} aria-expanded={manual}>
          {tx.coordinates}
        </button>
      </div>
      {manual && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-32">
            <Input label={tx.latitude} value={lat} onChange={(e) => setLat(e.target.value)} placeholder={String(place.lat)} inputMode="decimal" dir="ltr" />
          </div>
          <div className="w-32">
            <Input label={tx.longitude} value={lng} onChange={(e) => setLng(e.target.value)} placeholder={String(place.lng)} inputMode="decimal" dir="ltr" onKeyDown={(e) => e.key === "Enter" && apply()} />
          </div>
          <Button type="button" variant="secondary" onClick={apply}>
            {tx.apply}
          </Button>
        </div>
      )}
      {err && (
        <ErrorText msg={err} className="mt-0 text-xs" />
      )}
    </div>
  );
}

/** Picker strings from a tool's t. */
export function placeTx(t: Record<string, string>) {
  return { city: t.city, search: t.searchCity, useLocation: t.useLocation, locating: t.locating, locationDenied: t.locationDenied, coordinates: t.coordinates, latitude: t.latitude, longitude: t.longitude, apply: t.apply, myLocation: t.myLocation, badCoords: t.badCoords };
}
