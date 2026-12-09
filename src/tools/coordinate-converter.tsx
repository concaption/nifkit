"use client";
import { useDeferredValue, useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Check, Controls, CopyButton, DataTable, ErrorText, KeyValue, MoreOptions, Output, Panel, PaneHeader, Segmented, TextInput, fmt, useUrlState, type ToolProps } from "./kit";
import { formatDD, formatDDM, formatDMS, geohashEncode, normLon, parseCoordinate, plusEncode, toWebMercator, validLatLon, fromWebMercator, type LatLon, type Parsed } from "./_kit-calc/geo";
import { CRS_LIST, fromCrs, fromMgrs, fromUtm, formatUtm, loadProj4, prepare, resolveCrs, toCrs, toMgrs, toUtm, type Crs } from "./_kit-calc/geo-proj";
import { SeeAlso } from "./_kit-calc/ui";

type Proj4 = Awaited<ReturnType<typeof loadProj4>>;
type FmtKey = "dd" | "dms" | "ddm" | "utm" | "mgrs" | "webm" | "geohash" | "plus" | "target";
const FMTS: FmtKey[] = ["dd", "dms", "ddm", "utm", "mgrs", "webm", "geohash", "plus", "target"];
const EXAMPLE = "48.858370, 2.294481";
const WEB_MAX = 20037508.342789244;

function useProj4() {
  const [p4, setP4] = useState<Proj4 | null>(null);
  useEffect(() => {
    let live = true;
    loadProj4().then((m) => {
      prepare(m);
      if (live) setP4(() => m);
    });
    return () => {
      live = false;
    };
  }, []);
  return p4;
}

const num = (v: number, geo: boolean) => (geo ? v.toFixed(8) : v.toFixed(3));

/** Turn a parsed input into WGS 84. `inCrs` is used for plain number pairs (and lat/lon in another datum). */
function resolvePoint(parsed: Parsed, p4: Proj4 | null, inCrs: Crs | null): { p?: LatLon; err?: "wait" | "range" | "bad"; note?: "assumedWeb" } {
  switch (parsed.kind) {
    case "plus":
    case "geohash":
      return { p: parsed.p };
    case "latlon":
      if (inCrs && inCrs.geographic && inCrs.code !== "EPSG:4326") {
        if (!p4) return { err: "wait" };
        return { p: fromCrs(p4, inCrs, parsed.p.lon, parsed.p.lat) };
      }
      if (inCrs && !inCrs.geographic) {
        if (!p4) return { err: "wait" };
        return { p: fromCrs(p4, inCrs, parsed.p.lat, parsed.p.lon) };
      }
      return { p: parsed.p };
    case "utm":
      if (!p4) return { err: "wait" };
      return { p: fromUtm(p4, parsed) };
    case "mgrs": {
      if (!p4) return { err: "wait" };
      const p = fromMgrs(p4, parsed.text);
      return p ? { p } : { err: "bad" };
    }
    case "xy": {
      if (inCrs) {
        if (!p4) return { err: "wait" };
        return { p: fromCrs(p4, inCrs, parsed.x, parsed.y) };
      }
      if (Math.abs(parsed.x) <= WEB_MAX && Math.abs(parsed.y) <= WEB_MAX * 1.01) return { p: fromWebMercator(parsed.x, parsed.y), note: "assumedWeb" };
      return { err: "range" };
    }
  }
}

function formatOne(key: FmtKey, p: LatLon, p4: Proj4 | null, target: Crs | null): string {
  switch (key) {
    case "dd":
      return formatDD(p);
    case "dms":
      return formatDMS(p);
    case "ddm":
      return formatDDM(p);
    case "geohash":
      return geohashEncode(p, 10);
    case "plus":
      return plusEncode(p, 11);
    case "webm": {
      if (Math.abs(p.lat) > 85.06) return "";
      const [x, y] = toWebMercator(p);
      return `${x.toFixed(2)}, ${y.toFixed(2)}`;
    }
    case "utm": {
      const u = p4 && toUtm(p4, p);
      return u ? formatUtm(u) : "";
    }
    case "mgrs":
      return p4 ? toMgrs(p4, p) : "";
    case "target": {
      if (!p4 || !target) return "";
      try {
        const [x, y] = toCrs(p4, target, p);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return "";
        return target.geographic ? `${num(y, true)}, ${num(x, true)}` : `${num(x, false)}, ${num(y, false)}`;
      } catch {
        return "";
      }
    }
  }
}

export default function CoordinateConverter({ t, c }: ToolProps) {
  const p4 = useProj4();
  const [mode, setMode] = useState<"one" | "batch">("one");
  const [q, setQ] = useState(EXAMPLE);
  const [lonFirst, setLonFirst] = useState(false);
  const [inCode, setInCode] = useState("auto");
  const [inCustom, setInCustom] = useState("");
  const [outCode, setOutCode] = useState("EPSG:27700");
  const [outCustom, setOutCustom] = useState("");
  useUrlState({
    m: { value: mode, set: (v) => (v === "one" || v === "batch") && setMode(v), default: "one" },
    q: { value: q, set: setQ, default: EXAMPLE },
    lf: { value: lonFirst, set: setLonFirst, default: false },
    in: { value: inCode, set: setInCode, default: "auto" },
    out: { value: outCode, set: setOutCode, default: "EPSG:27700" },
  });

  const inCrs = useMemo(() => (inCode === "auto" ? null : inCode === "custom" ? resolveCrs(inCustom) : resolveCrs(inCode)), [inCode, inCustom]);
  const target = useMemo(() => (outCode === "custom" ? resolveCrs(outCustom) : resolveCrs(outCode)), [outCode, outCustom]);
  const crsOptions = useMemo(() => CRS_LIST.map((x) => ({ value: x.code, label: `${x.code} ${x.name}` })), []);

  const parsed = useMemo(() => parseCoordinate(q, lonFirst), [q, lonFirst]);
  const res = useMemo(() => (parsed ? resolvePoint(parsed, p4, inCrs) : null), [parsed, p4, inCrs]);
  const p = res?.p && validLatLon(res.p) ? res.p : null;
  const setPoint = (pt: LatLon) => setQ(formatDD({ lat: Math.max(-90, Math.min(90, pt.lat)), lon: normLon(pt.lon) }));

  const crsControls = (
    <MoreOptions c={c} more={t.systems} defaultOpen={inCode !== "auto"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Select label={t.inCrs} value={inCode} onChange={setInCode} options={[{ value: "auto", label: t.auto }, ...crsOptions, { value: "custom", label: t.custom }]} searchable />
          {inCode === "custom" && <Textarea label={t.customDef} value={inCustom} onChange={(e) => setInCustom(e.target.value)} rows={3} placeholder="+proj=... or PROJCS[...]" dir="ltr" spellCheck={false} />}
          {inCode === "custom" && inCustom.trim() && !inCrs && <ErrorText msg={t.badDef} />}
        </div>
        <div className="space-y-2">
          <Select label={t.outCrs} value={outCode} onChange={setOutCode} options={[...crsOptions, { value: "custom", label: t.custom }]} searchable />
          {outCode === "custom" && <Textarea label={t.customDef} value={outCustom} onChange={(e) => setOutCustom(e.target.value)} rows={3} placeholder="+proj=... or PROJCS[...]" dir="ltr" spellCheck={false} />}
          {outCode === "custom" && outCustom.trim() && !target && <ErrorText msg={t.badDef} />}
        </div>
      </div>
      <p className="mt-2 text-xs text-text-tertiary">{t.systemsHint}</p>
    </MoreOptions>
  );

  return (
    <div className="space-y-4">
      <Segmented
        label={t.mode}
        value={mode}
        onChange={setMode}
        options={[
          { value: "one", label: t.mode_one },
          { value: "batch", label: t.mode_batch },
        ]}
      />
      {mode === "one" ? (
        <>
          <Panel className="space-y-3">
            <Input label={t.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.placeholder} dir="ltr" spellCheck={false} autoComplete="off" className="font-mono" />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Check label={t.lonFirst} v={lonFirst} set={setLonFirst} />
              {parsed && <span className="text-xs text-text-tertiary">{fmt(t.readAs, { kind: t[`kind_${parsed.kind === "latlon" ? parsed.fmt : parsed.kind}`] })}</span>}
            </div>
            <p className="text-xs text-text-tertiary">{t.inputHint}</p>
            {q.trim() && !parsed && <ErrorText msg={t.unreadable} />}
            {res?.err === "range" && <ErrorText msg={t.needCrs} />}
            {res?.err === "bad" && <ErrorText msg={t.unreadable} />}
            {res?.p && !p && <ErrorText msg={t.outOfRange} />}
            {res?.note === "assumedWeb" && <p className="text-xs text-semantic-warning">{t.assumedWeb}</p>}
          </Panel>
          {crsControls}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Results t={t} c={c} p={p} p4={p4} target={target} />
            <WorldMap t={t} p={p} onPick={setPoint} />
          </div>
        </>
      ) : (
        <>
          {crsControls}
          <Batch t={t} c={c} p4={p4} inCrs={inCrs} target={target} lonFirst={lonFirst} setLonFirst={setLonFirst} />
        </>
      )}
      <SeeAlso label={t.seeAlso} items={[["exif-viewer", t.l_exif], ["traverse-calculator", t.l_traverse], ["geometry-calculator", t.l_geometry]]} />
    </div>
  );
}

/* ------------------------------------------------------------- single point results */

function Results({ t, c, p, p4, target }: { t: Record<string, string>; c: ToolProps["c"]; p: LatLon | null; p4: Proj4 | null; target: Crs | null }) {
  if (!p) return <Panel className="text-sm text-text-tertiary">{t.empty}</Panel>;
  const rows = FMTS.map((k) => {
    const v = formatOne(k, p, p4, target);
    const label = k === "target" ? (target ? (target.code === "custom" ? t.customOut : target.code) : t.target) : t[`f_${k}`];
    const hint = k === "utm" || k === "mgrs" ? (v ? "" : p4 ? t.polar : t.loading) : k === "webm" && !v ? t.polarWeb : k === "target" && !v ? (p4 ? t.noTarget : t.loading) : "";
    return { k, label, v, hint };
  });
  const lat = p.lat.toFixed(7),
    lon = p.lon.toFixed(7);
  const geojson = JSON.stringify({ type: "Feature", geometry: { type: "Point", coordinates: [Number(lon), Number(lat)] }, properties: {} });
  const wkt = `POINT (${lon} ${lat})`;
  const kml = `<Placemark><Point><coordinates>${lon},${lat},0</coordinates></Point></Placemark>`;
  const osm = `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(6)}&mlon=${p.lon.toFixed(6)}#map=15/${p.lat.toFixed(6)}/${p.lon.toFixed(6)}`;
  const extra: [string, string][] = [
    ["GeoJSON", geojson],
    ["WKT", wkt],
    ["KML", kml],
  ];
  return (
    <div className="min-w-0 space-y-3">
      <KeyValue
        title={t.results}
        mono
        items={rows.map((r) => ({
          label: r.label,
          value: r.v ? <span dir="ltr" className="break-all">{r.v}</span> : <span className="font-sans text-xs text-text-tertiary">{r.hint}</span>,
          action: r.v ? <CopyButton text={r.v} c={c} variant="ghost" /> : undefined,
        }))}
      />
      <Panel className="space-y-2">
        <PaneHeader label={t.share} />
        {extra.map(([k, v]) => (
          <div key={k} className="flex items-start gap-2">
            <span className="w-20 shrink-0 pt-1 text-xs font-medium text-text-secondary">{k}</span>
            <code dir="ltr" className="min-w-0 flex-1 break-all rounded-md bg-surface-section px-2 py-1 font-mono text-[12px] text-text-primary">
              {v}
            </code>
            <CopyButton text={v} c={c} variant="ghost" />
          </div>
        ))}
        <a className="inline-block text-sm font-medium text-brand-primary underline-offset-2 hover:underline" href={osm} target="_blank" rel="noopener noreferrer">
          {t.openMap}
        </a>
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------- map preview */

function WorldMap({ t, p, onPick }: { t: Record<string, string>; p: LatLon | null; onPick: (p: LatLon) => void }) {
  const [path, setPath] = useState("");
  useEffect(() => {
    let live = true;
    import("./_kit-calc/world-path").then((m) => live && setPath(m.WORLD_PATH));
    return () => {
      live = false;
    };
  }, []);
  const click = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onPick({ lon: ((e.clientX - r.left) / r.width) * 360 - 180, lat: 90 - ((e.clientY - r.top) / r.height) * 180 });
  };
  const key = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = e.shiftKey ? 10 : 1;
    const d: Record<string, [number, number]> = { ArrowUp: [step, 0], ArrowDown: [-step, 0], ArrowLeft: [0, -step], ArrowRight: [0, step] };
    const m = d[e.key];
    if (!m) return;
    e.preventDefault();
    const base = p ?? { lat: 0, lon: 0 };
    onPick({ lat: base.lat + m[0], lon: base.lon + m[1] });
  };
  const x = p ? p.lon + 180 : 0,
    y = p ? 90 - p.lat : 0;
  return (
    <Panel className="min-w-0 space-y-2">
      <PaneHeader label={t.preview} />
      <svg
        viewBox="0 0 360 180"
        className="block h-auto w-full cursor-crosshair rounded-lg bg-surface-section focus-visible:shadow-focus focus-visible:outline-none"
        style={{ direction: "ltr" }}
        role="application"
        aria-label={p ? fmt(t.mapLabel, { lat: p.lat.toFixed(4), lon: p.lon.toFixed(4) }) : t.mapEmpty}
        tabIndex={0}
        onClick={click}
        onKeyDown={key}
      >
        {[30, 60, 90, 120, 150].map((v) => (
          <line key={`h${v}`} x1={0} x2={360} y1={v} y2={v} className="stroke-border-default" strokeWidth={v === 90 ? 0.6 : 0.3} />
        ))}
        {[30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((v) => (
          <line key={`v${v}`} y1={0} y2={180} x1={v} x2={v} className="stroke-border-default" strokeWidth={v === 180 ? 0.6 : 0.3} />
        ))}
        {path && <path d={path} className="fill-text-muted/40 stroke-text-tertiary" strokeWidth={0.25} />}
        {p && (
          <g>
            <line x1={x} x2={x} y1={0} y2={180} className="stroke-brand-primary/50" strokeWidth={0.4} />
            <line y1={y} y2={y} x1={0} x2={360} className="stroke-brand-primary/50" strokeWidth={0.4} />
            <circle cx={x} cy={y} r={3.2} className="fill-brand-primary/25" />
            <circle cx={x} cy={y} r={1.6} className="fill-brand-primary stroke-surface-card" strokeWidth={0.5} />
          </g>
        )}
      </svg>
      <p className="text-xs text-text-tertiary">{t.mapHint}</p>
    </Panel>
  );
}

/* ------------------------------------------------------------- batch */

function splitCsvLine(line: string, d: string): string[] {
  const out: string[] = [];
  let cur = "",
    q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}
const csvCell = (s: string, d: string) => (s.includes(d) || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s);

function detectDelim(lines: string[]): string {
  const sample = lines.slice(0, 10);
  for (const d of ["\t", ";", "|"]) if (sample.length && sample.every((l) => l.includes(d))) return d;
  return ",";
}
const LAT_H = /^(lat|latitude|y|northing|breite)$/i;
const LON_H = /^(lon|lng|long|longitude|x|easting|lange|länge)$/i;
const COORD_H = /^(coord|coords|coordinate|coordinates|location|position|point|mgrs|utm|plus ?code|geohash)$/i;

const BATCH_EXAMPLE = "name,lat,lon\nSummit hut,46.5763,7.9904\nHarbour light,-33.8523,151.2108\nOld mill,51.4778,-0.0015\nRiver ford,40.7484,-73.9857";

function Batch({ t, c, p4, inCrs, target, lonFirst, setLonFirst }: { t: Record<string, string>; c: ToolProps["c"]; p4: Proj4 | null; inCrs: Crs | null; target: Crs | null; lonFirst: boolean; setLonFirst: (b: boolean) => void }) {
  const [text, setText] = useState(BATCH_EXAMPLE);
  const [formats, setFormats] = useState<FmtKey[]>(["dms", "utm", "mgrs"]);
  const deferred = useDeferredValue(text);
  const result = useMemo(() => {
    const lines = deferred.split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return null;
    const d = detectDelim(lines);
    const rows = lines.map((l) => splitCsvLine(l, d));
    const head = rows[0];
    const latI = head.findIndex((h) => LAT_H.test(h));
    const lonI = head.findIndex((h) => LON_H.test(h));
    const coordI = head.findIndex((h) => COORD_H.test(h));
    const hasHeader = (latI >= 0 && lonI >= 0) || coordI >= 0 || head.every((h) => !/\d/.test(h));
    const body = hasHeader ? rows.slice(1) : rows;
    const pairCols = latI >= 0 && lonI >= 0;
    let ok = 0;
    const out = body.slice(0, 5000).map((r) => {
      let src: string;
      if (pairCols) src = `${r[latI]}, ${r[lonI]}`;
      else if (coordI >= 0) src = r[coordI];
      else src = r.length >= 2 && r.slice(0, 2).every((x) => /^[-+]?\d/.test(x)) ? `${r[0]}, ${r[1]}` : r[0];
      // Lat/lon columns named in the header are read in that order, whatever the "longitude first" toggle says.
      const parsed = parseCoordinate(src ?? "", pairCols ? false : lonFirst);
      const res = parsed ? resolvePoint(parsed, p4, inCrs) : null;
      const p = res?.p && validLatLon(res.p) ? res.p : null;
      if (p) ok++;
      return { r, p, vals: formats.map((k) => (p ? formatOne(k, p, p4, target) : "")) };
    });
    const fmtLabel = (k: FmtKey) => (k === "target" ? (target?.code === "custom" ? t.customOut : target?.code ?? t.target) : t[`f_${k}`]);
    const outHead = [...(hasHeader ? head : head.map((_, i) => `col${i + 1}`)), "lat_wgs84", "lon_wgs84", ...formats.map(fmtLabel)];
    const csv = [outHead, ...out.map((o) => [...o.r, o.p ? o.p.lat.toFixed(7) : "", o.p ? o.p.lon.toFixed(7) : "", ...o.vals])].map((row) => row.map((x) => csvCell(x, d)).join(d)).join("\n");
    return { d, out, ok, total: body.length, csv, outHead, pairCols, coordI, head: hasHeader ? head : null, fmtLabel };
  }, [deferred, p4, inCrs, target, formats, lonFirst, t]);

  const toggle = (k: FmtKey) => setFormats((f) => (f.includes(k) ? f.filter((x) => x !== k) : FMTS.filter((x) => x === k || f.includes(x))));
  return (
    <>
      <TextInput value={text} set={setText} c={c} label={t.csvInput} rows={7} example={BATCH_EXAMPLE} accept=".csv,.tsv,.txt,text/*" openLabel={t.open} placeholder={t.csvPlaceholder} />
      <Controls>
        <div className="min-w-0">
          <span className="label">{t.addColumns}</span>
          <div className="flex flex-wrap gap-x-4">
            {FMTS.map((k) => (
              <Check key={k} label={k === "target" ? t.target : t[`f_${k}`]} v={formats.includes(k)} set={() => toggle(k)} />
            ))}
          </div>
        </div>
        <Check label={t.lonFirst} v={lonFirst} set={setLonFirst} />
      </Controls>
      {result && (
        <>
          <p className="text-xs text-text-tertiary" aria-live="polite">
            {fmt(t.batchSummary, { ok: result.ok, total: result.total, delim: result.d === "\t" ? "Tab" : result.d })}{" "}
            {result.pairCols ? t.usingLatLon : result.coordI >= 0 ? fmt(t.usingColumn, { col: result.head?.[result.coordI] ?? "" }) : t.usingFirst}
          </p>
          {result.total > 5000 && <p className="text-xs text-semantic-warning">{t.batchCap}</p>}
          <DataTable
            caption={t.batchPreview}
            dense
            rows={result.out.slice(0, 100)}
            columns={[
              { key: "in", header: t.source, mono: true, render: (o) => o.r.join(" | ") },
              { key: "ll", header: t.f_dd, mono: true, render: (o) => (o.p ? formatDD(o.p) : <span className="text-semantic-error">{t.rowError}</span>) },
              ...formats.map((k, j) => ({ key: k, header: result.fmtLabel(k), mono: true, render: (o: (typeof result.out)[number]) => o.vals[j] || "-" })),
            ]}
          />
          <Output value={result.csv} c={c} label={t.csvOutput} filename="coordinates.csv" rows={6} />
        </>
      )}
    </>
  );
}
