"use client";
import { useCallback, useState } from "react";
import { X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CopyButton, FileDrop, formatBytes, type ToolProps } from "./kit";
import { Chips, IMAGE_ACCEPT, dropHint } from "./_image/ui";
import { sampleImage } from "./_image/sample";
import { usePasteImages } from "./_image/hooks";
import { imageFiles, ratio } from "./_image/img";
import { fileBitmap } from "./kit-image";

type Row = { name: string; size: number; type: string; w: number; h: number; thumb: string };

/** Common named ratios, so 1366x768 reads as "about 16:9". */
const NAMED: [string, number][] = [
  ["1:1", 1],
  ["5:4", 1.25],
  ["4:3", 4 / 3],
  ["3:2", 1.5],
  ["16:10", 1.6],
  ["16:9", 16 / 9],
  ["2:1", 2],
  ["21:9", 21 / 9],
  ["4:5", 0.8],
  ["3:4", 0.75],
  ["2:3", 2 / 3],
  ["9:16", 9 / 16],
];

function nearest(r: number) {
  let best = NAMED[0];
  for (const n of NAMED) if (Math.abs(n[1] - r) < Math.abs(best[1] - r)) best = n;
  return Math.abs(best[1] - r) / r < 0.02 ? best[0] : null;
}

export default function ImageDimensions({ t, c }: ToolProps) {
  const [rows, setRows] = useState<Row[]>([]);
  const [dpi, setDpi] = useState("300");

  const add = useCallback(async (files: File[]) => {
    const out: Row[] = [];
    for (const f of imageFiles(files)) {
      try {
        const bm = await fileBitmap(f);
        const k = 64 / Math.max(bm.width, bm.height);
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(bm.width * k));
        cv.height = Math.max(1, Math.round(bm.height * k));
        cv.getContext("2d")!.drawImage(bm, 0, 0, cv.width, cv.height);
        out.push({ name: f.name, size: f.size, type: f.type.replace("image/", "").toUpperCase(), w: bm.width, h: bm.height, thumb: cv.toDataURL() });
        bm.close();
      } catch {
        out.push({ name: f.name, size: f.size, type: f.type, w: 0, h: 0, thumb: "" });
      }
    }
    setRows((cur) => [...cur, ...out]);
  }, []);
  usePasteImages(add);

  const d = +dpi;
  const orient = (r: Row) => (r.w === r.h ? t.square : r.w > r.h ? t.landscape : t.portrait);
  const csv = [
    ["file", "width", "height", "ratio", "megapixels", "bytes", "type"].join(","),
    ...rows.map((r) => [`"${r.name.replace(/"/g, '""')}"`, r.w, r.h, r.w ? ratio(r.w, r.h) : "", ((r.w * r.h) / 1e6).toFixed(2), r.size, r.type].join(",")),
  ].join("\n");

  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple accept={`${IMAGE_ACCEPT},image/svg+xml`} onFiles={add} hint={dropHint(t, c)} compact={rows.length > 0} sample={rows.length ? undefined : () => Promise.all([sampleImage(0, 1600, 1067), sampleImage(1, 1080, 1350), sampleImage(2, 1080, 1080)])} />
      {rows.length > 0 && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <span className="label">{t.printAt}</span>
              <Chips label={t.printAt} value={dpi} onChange={setDpi} options={["72", "150", "300", "600"].map((x) => ({ value: x, label: `${x} DPI` }))} />
            </div>
            <div className="flex gap-2">
              <CopyButton text={csv} c={c} />
              <Button size="sm" variant="ghost" onClick={() => setRows([])}>
                {c.clear}
              </Button>
            </div>
          </div>
          <ul className="space-y-3">
            {rows.map((r, i) => {
              const named = r.w ? nearest(r.w / r.h) : null;
              const exact = r.w ? ratio(r.w, r.h) : "";
              return (
                <li key={i} className="flex gap-3 rounded-2xl border border-border bg-surface-card p-3 shadow-xs">
                  {r.thumb ? <img src={r.thumb} alt="" className="h-16 w-16 shrink-0 rounded-lg border border-border object-contain" /> : <div className="h-16 w-16 shrink-0 rounded-lg bg-surface-section" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-text-primary">{r.name}</div>
                    {r.w ? (
                      <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-text-secondary tabular-nums sm:grid-cols-3 lg:grid-cols-6">
                        <div>
                          <dt className="text-text-tertiary">{t.size}</dt>
                          <dd className="text-sm font-semibold text-text-primary">
                            {r.w} × {r.h}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-tertiary">{t.ratio}</dt>
                          <dd>
                            {exact}
                            {named && named !== exact && ` (≈ ${named})`} · {(r.w / r.h).toFixed(3)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-tertiary">{t.megapixels}</dt>
                          <dd>{((r.w * r.h) / 1e6).toFixed(2)} MP</dd>
                        </div>
                        <div>
                          <dt className="text-text-tertiary">{t.orientation}</dt>
                          <dd>{orient(r)}</dd>
                        </div>
                        <div>
                          <dt className="text-text-tertiary">{t.print}</dt>
                          <dd>
                            {(r.w / d).toFixed(2)} × {(r.h / d).toFixed(2)} in · {((r.w / d) * 2.54).toFixed(1)} × {((r.h / d) * 2.54).toFixed(1)} cm
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-tertiary">{t.file}</dt>
                          <dd>
                            {r.type} · {formatBytes(r.size)}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="mt-1 text-xs text-semantic-error">{c.error}</p>
                    )}
                  </div>
                  <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                    <X aria-hidden="true" />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
