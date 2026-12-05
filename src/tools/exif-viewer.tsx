"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Camera, Calendar, CheckCircle, FileText, MapPin, ShieldAlert } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { cn } from "@/lib/utils";
import { samplePhoto } from "./_security/sample";
import { baseName, DownloadButton, FileDrop, fmt, formatBytes, type ToolProps } from "./kit";
import { readMeta, type Meta } from "./_security/meta";
import { pretty } from "./_security/exif-format";
import { fileBitmap } from "./kit-image";

type Info = { file: File; meta: Meta; url: string; w: number; h: number };
type Finding = { key: string; icon: typeof MapPin; level: "high" | "medium" | "low"; title: string; value: string; link?: string };

const ACCEPT = "image/jpeg,image/png,image/webp,image/tiff,image/heic,image/heif,image/avif,.jpg,.jpeg,.png,.webp,.tif,.tiff,.heic,.heif,.avif";

export default function ExifViewer({ t, c }: ToolProps) {
  const [info, setInfo] = useState<Info | null>(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    const url = info?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [info]);

  const take = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setErr("");
    setQ("");
    try {
      const meta = readMeta(await f.arrayBuffer());
      const url = URL.createObjectURL(f);
      let w = 0,
        h = 0;
      try {
        const bm = await fileBitmap(f);
        [w, h] = [bm.width, bm.height];
        bm.close();
      } catch {
        /* The browser cannot decode it (HEIC outside Safari); metadata still shows. */
      }
      setInfo({ file: f, meta, url, w, h });
    } catch {
      setErr(c.error);
    }
  };

  const get = (n: string) => info?.meta.tags.find((x) => x.name === n)?.value;
  const findings: Finding[] = [];
  if (info) {
    const m = info.meta;
    if (m.gps) {
      const ll = `${m.gps.lat.toFixed(6)}, ${m.gps.lon.toFixed(6)}`;
      findings.push({ key: "gps", icon: MapPin, level: "high", title: t.fGps, value: m.gps.alt !== undefined ? `${ll} · ${Math.round(m.gps.alt)} m` : ll, link: `https://www.openstreetmap.org/?mlat=${m.gps.lat}&mlon=${m.gps.lon}#map=16/${m.gps.lat}/${m.gps.lon}` });
    } else if (m.found.gps) findings.push({ key: "gps", icon: MapPin, level: "medium", title: t.fGpsPartial, value: t.fGpsPartialV });
    const ids = ["BodySerialNumber", "LensSerialNumber", "CameraOwnerName", "Artist", "XPAuthor", "Copyright", "ImageUniqueID"].map((n) => [n, get(n)] as const).filter(([, v]) => v);
    if (ids.length) findings.push({ key: "id", icon: ShieldAlert, level: "high", title: t.fIdentity, value: ids.map(([n, v]) => `${n}: ${v}`).join(" · ") });
    const when = get("DateTimeOriginal") ?? get("DateTime");
    if (when) findings.push({ key: "date", icon: Calendar, level: "medium", title: t.fDate, value: [when, get("OffsetTimeOriginal")].filter(Boolean).join(" ") });
    const device = [get("Make"), get("Model")].filter(Boolean).join(" ");
    const lens = get("LensModel");
    if (device || lens) findings.push({ key: "device", icon: Camera, level: "low", title: t.fDevice, value: [device, lens].filter(Boolean).join(" · ") });
    const sw = get("Software");
    if (sw) findings.push({ key: "sw", icon: FileText, level: "low", title: t.fSoftware, value: sw });
    const comments = m.tags.filter((x) => x.group === "Comment" || /^XP(Comment|Title|Subject|Keywords)$|ImageDescription|UserComment/.test(x.name));
    if (comments.length || m.xmp || m.found.iptc) findings.push({ key: "text", icon: FileText, level: "medium", title: t.fText, value: [comments.length ? fmt(t.fTextComments, { n: comments.length }) : "", m.xmp ? "XMP" : "", m.found.iptc ? "IPTC" : ""].filter(Boolean).join(" · ") });
  }
  const high = findings.filter((f) => f.level === "high").length;

  const shown = useMemo(() => {
    const tags = info?.meta.tags ?? [];
    const s = q.trim().toLowerCase();
    return s ? tags.filter((x) => `${x.group} ${x.name} ${x.value}`.toLowerCase().includes(s)) : tags;
  }, [info, q]);
  const groups = [...new Set(shown.map((x) => x.group))];

  const json = info ? JSON.stringify({ file: info.file.name, format: info.meta.format, width: info.w || undefined, height: info.h || undefined, gps: info.meta.gps, tags: Object.fromEntries(info.meta.tags.map((x) => [`${x.group}.${x.name}`, x.value])), xmp: info.meta.xmp || undefined }, null, 2) : "";

  if (!info)
    return (
      <div className="space-y-4">
        <FileDrop accept={ACCEPT} onFiles={take} c={c} hint={t.dropHint} sample={async () => [await samplePhoto()]} sampleLabel={t.trySample} />
        {err && <p className="text-sm text-semantic-error">{err}</p>}
      </div>
    );

  const levelTone = { high: "error", medium: "warning", low: "default" } as const;
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-4">
        {info.w > 0 && <img src={info.url} alt="" className="h-20 w-20 rounded-xl border border-border object-cover" />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-text-primary" dir="auto">
            {info.file.name}
          </p>
          <p className="text-sm text-text-secondary" dir="ltr">
            {info.meta.format} · {formatBytes(info.file.size)}
            {info.w > 0 && ` · ${info.w} × ${info.h}`}
            {info.meta.orientation && info.meta.orientation !== 1 ? ` · ${fmt(t.rotated, { n: info.meta.orientation })}` : ""}
          </p>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={() => setInfo(null)}>
          {c.change}
        </Button>
      </div>

      <div className={cn("flex items-start gap-3 rounded-2xl border p-4", high ? "border-semantic-error/40 bg-semantic-error-muted text-semantic-error-muted-foreground" : findings.length ? "border-semantic-warning/40 bg-semantic-warning-muted text-semantic-warning-muted-foreground" : "border-semantic-success/40 bg-semantic-success-muted text-semantic-success-muted-foreground")} role="status">
        {findings.length ? <AlertTriangle size={22} aria-hidden="true" className="mt-0.5 shrink-0" /> : <CheckCircle size={22} aria-hidden="true" className="mt-0.5 shrink-0" />}
        <div>
          <p className="font-semibold">{high ? t.verdictHigh : findings.length ? t.verdictSome : t.verdictClean}</p>
          <p className="text-sm">{findings.length ? t.verdictTip : t.verdictCleanTip}</p>
        </div>
      </div>

      {findings.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {findings.map((f) => (
            <div key={f.key} className="panel flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border bg-surface-section text-text-secondary">
                <f.icon size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-text-primary">{f.title}</p>
                  <Badge variant={levelTone[f.level]}>{t["level_" + f.level]}</Badge>
                </div>
                <p className="mt-0.5 break-words text-sm text-text-secondary" dir="auto">
                  {f.value}
                </p>
                {f.link && (
                  <a href={f.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm text-brand-primary underline-offset-2 hover:underline">
                    {t.openMap}
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-text-primary">{fmt(t.allTags, { n: info.meta.tags.length })}</p>
          <div className="flex items-center gap-2">
            <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} size="sm" />
            <DownloadButton data={json} filename={baseName(info.file.name) + "-metadata.json"} type="application/json" c={c} label="JSON" />
          </div>
        </div>
        {shown.length === 0 ? (
          <p className="text-sm text-text-tertiary">{info.meta.tags.length ? t.noMatch : t.noTags}</p>
        ) : (
          groups.map((g) => (
            <div key={g}>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-text-tertiary">{g}</p>
              <div className="overflow-auto rounded-xl border border-border">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-border">
                    {shown
                      .filter((x) => x.group === g)
                      .map((x, i) => (
                        <tr key={i} className="align-top">
                          <th scope="row" className="w-48 bg-surface-section px-3 py-1.5 text-start font-medium text-text-primary" dir="ltr">
                            {x.name}
                          </th>
                          <td className="break-all px-3 py-1.5 font-mono text-[13px] text-text-primary" dir="auto">
                            {pretty(x)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
        {info.meta.xmp && (
          <details>
            <summary className="cursor-pointer text-sm font-medium text-text-primary">XMP</summary>
            <pre className="max-h-80 overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-xs text-text-primary" dir="ltr">
              {info.meta.xmp}
            </pre>
          </details>
        )}
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
