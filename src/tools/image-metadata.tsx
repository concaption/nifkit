"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { CopyButton, FileDrop, Panel, fmt, formatBytes, type ToolProps } from "./kit";
import type { ReactNode } from "react";

/** One fact in the compact summary grid. */
function Stat({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-tertiary">{label}</dt>
      <dd className="mt-0.5 text-[15px] font-semibold text-text-primary [overflow-wrap:anywhere]">{value}</dd>
      {hint && <dd className="text-xs text-text-secondary">{hint}</dd>}
    </div>
  );
}
function Stats({ children }: { children: ReactNode }) {
  return <dl className="panel grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">{children}</dl>;
}
import { usePasteImages } from "./_image/hooks";
import { readMeta, type Meta } from "./_image/meta";
import { sampleExifPhoto } from "./_image/sample";
import { ratio } from "./_image/img";
import { fileBitmap } from "./kit-image";

type Info = { file: File; meta: Meta; w: number; h: number };

const ORIENT: Record<number, string> = { 1: "0°", 2: "0°, mirrored", 3: "180°", 4: "180°, mirrored", 5: "90°, mirrored", 6: "90°", 7: "270°, mirrored", 8: "270°" };

export default function ImageMetadata({ t, c }: ToolProps) {
  const [info, setInfo] = useState<Info | null>(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState(false);

  const take = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setErr(false);
    try {
      const meta = readMeta(await f.arrayBuffer());
      let w = 0,
        h = 0;
      try {
        const bm = await fileBitmap(f);
        [w, h] = [bm.width, bm.height];
        bm.close();
      } catch {
        /* format the browser cannot decode (e.g. HEIC outside Safari): metadata still shows */
      }
      setInfo({ file: f, meta, w, h });
    } catch {
      setErr(true);
    }
  };
  usePasteImages(take);
  useEffect(() => setQ(""), [info]);

  const get = (n: string) => info?.meta.tags.find((x) => x.name === n)?.value;
  const shown = useMemo(() => {
    const tags = info?.meta.tags ?? [];
    const s = q.trim().toLowerCase();
    return s ? tags.filter((x) => `${x.group} ${x.name} ${x.value}`.toLowerCase().includes(s)) : tags;
  }, [info, q]);

  const json = info
    ? JSON.stringify(
        {
          file: info.file.name,
          size: info.file.size,
          format: info.meta.format,
          width: info.w || undefined,
          height: info.h || undefined,
          gps: info.meta.gps,
          tags: Object.fromEntries(info.meta.tags.map((x) => [`${x.group}.${x.name}`, x.value])),
        },
        null,
        2,
      )
    : "";

  const exposure = () => {
    const v = Number(get("ExposureTime"));
    if (!v) return undefined;
    return v >= 1 ? `${v}s` : `1/${Math.round(1 / v)}s`;
  };
  const f = info?.meta.found;
  const gps = info?.meta.gps;

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept="image/jpeg,image/png,image/webp,image/heic,image/tiff,image/avif,.heic,.heif,.tif,.tiff" onFiles={take} hint={t.pasteHint} compact={!!info} sample={info ? undefined : async () => [await sampleExifPhoto()]} />
      {err && <p className="text-sm text-semantic-error">{c.error}</p>}
      {info && f && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="me-1 text-sm font-medium text-text-primary [overflow-wrap:anywhere]">{info.file.name}</span>
            {(
              [
                ["EXIF", f.exif],
                ["GPS", f.gps],
                ["XMP", f.xmp],
                ["IPTC", f.iptc],
                ["ICC", f.icc],
                [t.comments, f.comment],
              ] as const
            ).map(([k, on]) => (
              <Badge key={k} variant={on ? (k === "GPS" ? "warning" : "info") : "default"}>
                {on ? k : `${k}: ${t.none}`}
              </Badge>
            ))}
          </div>
          <Stats>
            <Stat label={t.format} value={info.meta.format} />
            <Stat label={t.fileSize} value={formatBytes(info.file.size)} />
            {info.w > 0 && <Stat label={t.dimensions} value={`${info.w}×${info.h}`} hint={`${ratio(info.w, info.h)} · ${((info.w * info.h) / 1e6).toFixed(1)} MP`} />}
            {(get("Make") || get("Model")) && <Stat label={t.camera} value={[get("Make"), get("Model")].filter(Boolean).join(" ")} />}
            {get("LensModel") && <Stat label={t.lens} value={get("LensModel")} />}
            {(get("DateTimeOriginal") || get("DateTime")) && <Stat label={t.taken} value={get("DateTimeOriginal") ?? get("DateTime")} />}
            {exposure() && <Stat label={t.exposure} value={exposure()} />}
            {get("FNumber") && <Stat label={t.aperture} value={`f/${Number(get("FNumber")).toFixed(1)}`} />}
            {get("ISO") && <Stat label="ISO" value={get("ISO")} />}
            {get("FocalLength") && <Stat label={t.focal} value={`${Number(get("FocalLength")).toFixed(0)} mm`} hint={get("FocalLengthIn35mmFilm") ? fmt(t.equiv, { mm: get("FocalLengthIn35mmFilm")! }) : undefined} />}
            {info.meta.orientation && <Stat label={t.orientation} value={ORIENT[info.meta.orientation] ?? String(info.meta.orientation)} />}
            {get("Software") && <Stat label={t.software} value={get("Software")} />}
          </Stats>
          {gps && (
            <Panel className="space-y-2">
              <p className="text-sm font-medium text-semantic-warning">{t.gpsWarning}</p>
              <p className="font-mono text-sm text-text-primary tabular-nums" dir="ltr">
                {gps.lat.toFixed(6)}, {gps.lon.toFixed(6)}
                {gps.alt !== undefined && ` · ${gps.alt.toFixed(0)} m`}
              </p>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <a className="font-medium text-brand-primary underline-offset-2 hover:underline" href="../remove-metadata/">
                  {t.removeIt}
                </a>
                <a className="text-brand-primary underline-offset-2 hover:underline" href={`https://www.openstreetmap.org/?mlat=${gps.lat}&mlon=${gps.lon}#map=15/${gps.lat}/${gps.lon}`} target="_blank" rel="noopener noreferrer">
                  {t.openMap}
                </a>
                <CopyButton text={`${gps.lat.toFixed(6)}, ${gps.lon.toFixed(6)}`} c={c} />
              </div>
            </Panel>
          )}
          {info.meta.tags.length > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="w-full sm:w-72">
                  <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
                </div>
                <CopyButton text={json} c={c} />
              </div>
              <div className="overflow-auto rounded-2xl border border-border bg-surface-card shadow-xs">
                <table className="w-full text-sm">
                  <thead className="bg-surface-section text-xs text-text-secondary">
                    <tr>
                      <th className="px-3 py-2 text-start font-medium">{t.group}</th>
                      <th className="px-3 py-2 text-start font-medium">{t.tag}</th>
                      <th className="px-3 py-2 text-start font-medium">{t.value}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {shown.map((x, i) => (
                      <tr key={i}>
                        <td className="px-3 py-1.5 text-text-tertiary">{x.group}</td>
                        <td className="px-3 py-1.5 font-medium text-text-primary">{x.name}</td>
                        <td className="px-3 py-1.5 text-text-secondary [overflow-wrap:anywhere]" dir="auto">
                          {x.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <p className="text-sm text-text-secondary">{t.noTags}</p>
          )}
          {info.meta.xmp && (
            <details className="panel">
              <summary className="cursor-pointer text-sm font-medium text-text-primary">XMP</summary>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all font-mono text-xs text-text-secondary" dir="ltr">
                {info.meta.xmp}
              </pre>
            </details>
          )}
        </>
      )}
    </div>
  );
}
