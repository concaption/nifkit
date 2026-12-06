"use client";
// Image pack adapter over the shared ImageBatchList (src/tools/image-batch.tsx). Keeps this pack's props (`t`,
// `compare`) so image-compressor, image-converter, image-resizer and image-rotate-flip need no changes.
import type { ReactNode } from "react";
import type { Common } from "../kit";
import { ImageBatchList, type BatchResult } from "../image-batch";
import { imageFiles } from "./img";
import { BeforeAfter, ImageDrop, type T } from "./ui";

export type LiveResult = BatchResult;

const keep = (f: File) => imageFiles([f]).length > 0;
const img = "block h-auto max-h-[60vh] max-w-full";

export default function LiveBatch({
  t,
  c,
  controls,
  more,
  process,
  deps,
  zipName,
  showSaving = false,
  compare = false,
}: {
  t: T;
  c: Common;
  controls: ReactNode;
  /** Rarely needed options, behind "More options". */
  more?: ReactNode;
  /** With one image, show a before/after wipe (for lossy changes). */
  compare?: boolean;
  process: (f: File) => Promise<LiveResult>;
  deps: unknown[];
  zipName: string;
  /** Show the size change as the headline (compressors). */
  showSaving?: boolean;
}) {
  return (
    <ImageBatchList
      c={c}
      controls={controls}
      more={more}
      process={process}
      deps={deps}
      zipName={zipName}
      showSaving={showSaving}
      filter={keep}
      downloadAllLabel={t.downloadZip}
      errorText={(e) => (e instanceof Error && e.message === "unsupported" && t.unsupported ? t.unsupported : (t.badImage ?? c.error))}
      renderDrop={(add, compact) => (compact ? <ImageDrop c={c} t={t} multiple onFiles={add} compact /> : <ImageDrop c={c} t={t} multiple onFiles={add} sampleCount={1} />)}
      renderCompare={compare ? (before, after, name) => <BeforeAfter labels={[t.before ?? "", t.after ?? ""]} before={<img src={before} alt="" className={img} />} after={<img src={after} alt={name} className={img} />} /> : undefined}
    />
  );
}
