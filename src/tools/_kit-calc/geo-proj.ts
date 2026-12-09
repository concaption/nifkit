// UTM, MGRS and EPSG transforms through proj4 (MIT), loaded on first use. A bundled list of common
// coordinate systems works offline; any other system can be pasted as a proj4 string or WKT.
import type { LatLon } from "./geo";

type Proj4 = typeof import("proj4");
let pP: Promise<Proj4> | null = null;
export function loadProj4(): Promise<Proj4> {
  if (!pP) pP = import("proj4").then((m) => ((m as unknown as { default?: Proj4 }).default ?? (m as unknown as Proj4)));
  return pP;
}

export type Crs = { code: string; name: string; def: string; geographic?: boolean; units?: string };

const utm = (zone: number, south: boolean, datum: string) => `+proj=utm +zone=${zone}${south ? " +south" : ""} ${datum} +units=m +no_defs`;
const GRS_ZERO = "+ellps=GRS80 +towgs84=0,0,0,0,0,0,0";

/** Common systems, definitions as published for each EPSG code. */
export const CRS_LIST: Crs[] = [
  { code: "EPSG:4326", name: "WGS 84 (GPS latitude/longitude)", def: "+proj=longlat +datum=WGS84 +no_defs", geographic: true },
  { code: "EPSG:3857", name: "WGS 84 / Web Mercator (web maps)", def: "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs" },
  { code: "EPSG:3395", name: "WGS 84 / World Mercator", def: "+proj=merc +lon_0=0 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs" },
  { code: "EPSG:4269", name: "NAD83 (North America, lat/lon)", def: "+proj=longlat +datum=NAD83 +no_defs", geographic: true },
  { code: "EPSG:4258", name: "ETRS89 (Europe, lat/lon)", def: `+proj=longlat ${GRS_ZERO} +no_defs`, geographic: true },
  { code: "EPSG:4283", name: "GDA94 (Australia, lat/lon)", def: `+proj=longlat ${GRS_ZERO} +no_defs`, geographic: true },
  { code: "EPSG:7844", name: "GDA2020 (Australia, lat/lon)", def: "+proj=longlat +ellps=GRS80 +no_defs", geographic: true },
  { code: "EPSG:4490", name: "CGCS2000 (China, lat/lon)", def: "+proj=longlat +ellps=GRS80 +no_defs", geographic: true },
  { code: "EPSG:4674", name: "SIRGAS 2000 (Latin America, lat/lon)", def: "+proj=longlat +ellps=GRS80 +no_defs", geographic: true },
  { code: "EPSG:6668", name: "JGD2011 (Japan, lat/lon)", def: "+proj=longlat +ellps=GRS80 +no_defs", geographic: true },
  { code: "EPSG:27700", name: "OSGB36 / British National Grid", def: "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs" },
  { code: "EPSG:2154", name: "RGF93 / Lambert-93 (France)", def: `+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 ${GRS_ZERO} +units=m +no_defs` },
  { code: "EPSG:3035", name: "ETRS89 / LAEA Europe", def: `+proj=laea +lat_0=52 +lon_0=10 +x_0=4321000 +y_0=3210000 ${GRS_ZERO} +units=m +no_defs` },
  { code: "EPSG:28992", name: "Amersfoort / RD New (Netherlands)", def: "+proj=sterea +lat_0=52.1561605555556 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel +towgs84=565.4171,50.3319,465.5524,1.9342,-1.6677,9.1019,4.0725 +units=m +no_defs" },
  { code: "EPSG:31370", name: "Belge 1972 / Belgian Lambert 72", def: "+proj=lcc +lat_0=90 +lon_0=4.36748666666667 +lat_1=51.1666672333333 +lat_2=49.8333339 +x_0=150000.013 +y_0=5400088.438 +ellps=intl +towgs84=-106.8686,52.2978,-103.7239,0.3366,-0.457,1.8422,-1.2747 +units=m +no_defs" },
  { code: "EPSG:2056", name: "CH1903+ / LV95 (Switzerland)", def: "+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs" },
  { code: "EPSG:21781", name: "CH1903 / LV03 (Switzerland, old)", def: "+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=600000 +y_0=200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs" },
  { code: "EPSG:31467", name: "DHDN / Gauss-Kruger zone 3 (Germany)", def: "+proj=tmerc +lat_0=0 +lon_0=9 +k=1 +x_0=3500000 +y_0=0 +ellps=bessel +towgs84=598.1,73.7,418.2,0.202,0.045,-2.455,6.7 +units=m +no_defs" },
  { code: "EPSG:2180", name: "ETRF2000-PL / CS92 (Poland)", def: `+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 ${GRS_ZERO} +units=m +no_defs` },
  { code: "EPSG:3006", name: "SWEREF99 TM (Sweden)", def: utm(33, false, GRS_ZERO) },
  { code: "EPSG:3067", name: "ETRS-TM35FIN (Finland)", def: utm(35, false, GRS_ZERO) },
  { code: "EPSG:2193", name: "NZGD2000 / NZTM (New Zealand)", def: `+proj=tmerc +lat_0=0 +lon_0=173 +k=0.9996 +x_0=1600000 +y_0=10000000 ${GRS_ZERO} +units=m +no_defs` },
  { code: "EPSG:3577", name: "GDA94 / Australian Albers", def: `+proj=aea +lat_0=0 +lon_0=132 +lat_1=-18 +lat_2=-36 +x_0=0 +y_0=0 ${GRS_ZERO} +units=m +no_defs` },
  { code: "EPSG:3112", name: "GDA94 / Geoscience Australia Lambert", def: `+proj=lcc +lat_0=0 +lon_0=134 +lat_1=-18 +lat_2=-36 +x_0=0 +y_0=0 ${GRS_ZERO} +units=m +no_defs` },
  { code: "EPSG:5070", name: "NAD83 / Conus Albers (USA)", def: "+proj=aea +lat_0=23 +lon_0=-96 +lat_1=29.5 +lat_2=45.5 +x_0=0 +y_0=0 +datum=NAD83 +units=m +no_defs" },
  { code: "EPSG:2263", name: "NAD83 / New York Long Island (ftUS)", def: "+proj=lcc +lat_0=40.1666666666667 +lon_0=-74 +lat_1=41.0333333333333 +lat_2=40.6666666666667 +x_0=300000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs", units: "ftUS" },
  { code: "EPSG:3978", name: "NAD83 / Canada Atlas Lambert", def: "+proj=lcc +lat_0=49 +lon_0=-95 +lat_1=49 +lat_2=77 +x_0=0 +y_0=0 +datum=NAD83 +units=m +no_defs" },
  { code: "EPSG:3414", name: "SVY21 / Singapore TM", def: "+proj=tmerc +lat_0=1.36666666666667 +lon_0=103.833333333333 +k=1 +x_0=28001.642 +y_0=38744.572 +ellps=WGS84 +units=m +no_defs" },
  { code: "EPSG:3826", name: "TWD97 / TM2 zone 121 (Taiwan)", def: `+proj=tmerc +lat_0=0 +lon_0=121 +k=0.9999 +x_0=250000 +y_0=0 ${GRS_ZERO} +units=m +no_defs` },
  { code: "EPSG:5179", name: "Korea 2000 / Unified CS", def: `+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 ${GRS_ZERO} +units=m +no_defs` },
  { code: "EPSG:31983", name: "SIRGAS 2000 / UTM zone 23S (Brazil)", def: utm(23, true, "+ellps=GRS80") },
  ...Array.from({ length: 11 }, (_, i): Crs => ({ code: `EPSG:${25828 + i}`, name: `ETRS89 / UTM zone ${28 + i}N`, def: utm(28 + i, false, GRS_ZERO) })),
  ...Array.from({ length: 23 }, (_, i): Crs => ({ code: `EPSG:${26901 + i}`, name: `NAD83 / UTM zone ${1 + i}N`, def: utm(1 + i, false, "+datum=NAD83") })),
  ...Array.from({ length: 8 }, (_, i): Crs => ({ code: `EPSG:${28349 + i}`, name: `GDA94 / MGA zone ${49 + i}`, def: utm(49 + i, true, GRS_ZERO) })),
  ...Array.from({ length: 8 }, (_, i): Crs => ({ code: `EPSG:${7849 + i}`, name: `GDA2020 / MGA zone ${49 + i}`, def: utm(49 + i, true, "+ellps=GRS80") })),
  ...Array.from({ length: 60 }, (_, i): Crs => ({ code: `EPSG:${32601 + i}`, name: `WGS 84 / UTM zone ${1 + i}N`, def: utm(1 + i, false, "+datum=WGS84") })),
  ...Array.from({ length: 60 }, (_, i): Crs => ({ code: `EPSG:${32701 + i}`, name: `WGS 84 / UTM zone ${1 + i}S`, def: utm(1 + i, true, "+datum=WGS84") })),
];
export const crsByCode = (code: string) => CRS_LIST.find((c) => c.code === code.toUpperCase().replace(/\s/g, ""));

/** Resolve a code from the list, or a pasted proj4 string / WKT. */
export function resolveCrs(codeOrDef: string): Crs | null {
  const s = codeOrDef.trim();
  if (!s) return null;
  const hit = crsByCode(/^\d+$/.test(s) ? `EPSG:${s}` : s);
  if (hit) return hit;
  if (/^\+proj=|^(PROJCS|GEOGCS|PROJCRS|GEOGCRS|GEODCRS)\[/i.test(s)) return { code: "custom", name: "custom", def: s, geographic: /\+proj=longlat|^GEOG|^GEOD/i.test(s) };
  return null;
}

/** WGS 84 lat/lon to a CRS's x, y (lon, lat for geographic systems). */
export function toCrs(p4: Proj4, crs: Crs, p: LatLon): [number, number] {
  return p4("EPSG:4326_", crs.def, [p.lon, p.lat]) as [number, number];
}
export function fromCrs(p4: Proj4, crs: Crs, x: number, y: number): LatLon {
  const [lon, lat] = p4(crs.def, "EPSG:4326_", [x, y]) as [number, number];
  return { lat, lon };
}

/** Register the WGS 84 alias once (proj4 knows EPSG:4326, this keeps calls explicit). */
export function prepare(p4: Proj4) {
  if (!p4.defs("EPSG:4326_")) p4.defs("EPSG:4326_", "+proj=longlat +datum=WGS84 +no_defs");
}

/* ------------------------------------------------------------- UTM / MGRS */

const BANDS = "CDEFGHJKLMNPQRSTUVWX";
export function utmZone({ lat, lon }: LatLon): number {
  let z = Math.floor((lon + 180) / 6) + 1;
  if (z > 60) z = 60;
  // Norway and Svalbard exceptions
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) z = 32;
  if (lat >= 72 && lat < 84) {
    if (lon >= 0 && lon < 9) z = 31;
    else if (lon >= 9 && lon < 21) z = 33;
    else if (lon >= 21 && lon < 33) z = 35;
    else if (lon >= 33 && lon < 42) z = 37;
  }
  return z;
}
export const utmBand = (lat: number) => (lat < -80 || lat > 84 ? "" : BANDS[Math.min(19, Math.floor((lat + 80) / 8))]);

export type Utm = { zone: number; band: string; e: number; n: number };
export function toUtm(p4: Proj4, p: LatLon, zone?: number): Utm | null {
  if (p.lat < -80 || p.lat > 84) return null;
  const z = zone ?? utmZone(p);
  const [e, n] = p4("EPSG:4326_", utm(z, p.lat < 0, "+datum=WGS84"), [p.lon, p.lat]) as [number, number];
  return { zone: z, band: utmBand(p.lat), e, n };
}
export function fromUtm(p4: Proj4, u: { zone: number; band: string; e: number; n: number }): LatLon {
  const south = u.band.toUpperCase() < "N";
  const [lon, lat] = p4(utm(u.zone, south, "+datum=WGS84"), "EPSG:4326_", [u.e, u.n]) as [number, number];
  return { lat, lon };
}
export const formatUtm = (u: Utm) => `${u.zone}${u.band} ${Math.round(u.e)} ${Math.round(u.n)}`;

/** MGRS at 1 m (5 digits each). Returns "" outside -80..84 latitude (polar UPS areas are not supported). */
export function toMgrs(p4: Proj4, p: LatLon, digits = 5): string {
  if (p.lat < -80 || p.lat > 84) return "";
  try {
    const raw = (p4.mgrs.forward as unknown as (ll: [number, number], acc?: number) => string)([p.lon, p.lat], digits);
    const m = raw.match(/^(\d{1,2}[A-Z])([A-Z]{2})(\d+)$/);
    if (!m) return raw;
    const h = m[3].length / 2;
    return `${m[1]} ${m[2]} ${m[3].slice(0, h)} ${m[3].slice(h)}`;
  } catch {
    return "";
  }
}
export function fromMgrs(p4: Proj4, text: string): LatLon | null {
  try {
    const [lon, lat] = p4.mgrs.toPoint(text.replace(/\s/g, ""));
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  } catch {
    return null;
  }
}
