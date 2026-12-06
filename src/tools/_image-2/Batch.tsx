"use client";
// Image-2 pack adapter over the shared ImageBatchList (src/tools/image-batch.tsx): converters, batch rotate, crop
// and transform. Keeps this pack's props so its call sites need no changes.
import type { ReactNode } from "react";
import type { Common } from "../kit";
import { ImageBatchList, type BatchResult } from "../image-batch";
import { IMG_ACCEPT } from "./ui";

export default function Batch({
  c,
  controls,
  more,
  process,
  deps,
  zipName,
  accept = IMG_ACCEPT,
  sample,
  sampleLabel,
}: {
  c: Common;
  /** Settings most people want; shown above the list. */
  controls?: ReactNode;
  /** Settings few people change; behind the kit "More options" disclosure. */
  more?: ReactNode;
  process: (f: File) => Promise<BatchResult>;
  deps: unknown[];
  zipName: string;
  accept?: string;
  sample?: () => Promise<File[]>;
  sampleLabel?: string;
}) {
  return <ImageBatchList c={c} controls={controls} more={more} process={process} deps={deps} zipName={zipName} accept={accept} sample={sample} sampleLabel={sampleLabel} showSaving />;
}
