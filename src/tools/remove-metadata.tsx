"use client";
import { useState } from "react";
import { Check, fmt, formatBytes, type ToolProps } from "./kit";
import BatchZip from "./_image/BatchZip";
import { encode, fitSize, makeCanvas, openImage } from "./_image/img";
import { readMeta, strip, type Found } from "./_image/meta";
import { sampleExifPhoto } from "./_image/sample";

const EXT: Record<string, string> = { JPEG: "jpg", PNG: "png", WebP: "webp" };

export default function RemoveMetadata({ t, c }: ToolProps) {
  const [keepIcc, setKeepIcc] = useState(true);
  const [keepOrientation, setKeepOrientation] = useState(true);
  const list = (f: Found) =>
    [f.exif && "EXIF", f.gps && "GPS", f.xmp && "XMP", f.iptc && "IPTC", !keepIcc && f.icc && "ICC", f.comment && t.comments, ...f.other].filter(Boolean).join(", ");
  return (
    <BatchZip
      t={t}
      c={c}
      settings={[keepIcc, keepOrientation]}
      autoRun
      pattern="{name}"
      zipName="clean-images.zip"
      sample={async () => [await sampleExifPhoto()]}
      more={
        <>
          <Check label={t.keepIcc} v={keepIcc} set={setKeepIcc} />
          <Check label={t.keepOrientation} v={keepOrientation} set={setKeepOrientation} />
        </>
      }
      process={async (f) => {
        const buf = await f.arrayBuffer();
        const meta = readMeta(buf);
        const r = strip(buf, { keepIcc, keepOrientation });
        if (r.supported) {
          const found = list(meta.found);
          const info = found ? fmt(t.removed, { what: found, size: formatBytes(r.removed) }) : t.nothing;
          return { blob: new Blob([r.bytes as BlobPart], { type: f.type || "application/octet-stream" }), ext: EXT[meta.format], info };
        }
        // No lossless path for this format: re-draw the pixels, which drops all metadata.
        const img = await openImage(f);
        const s = fitSize(img.naturalWidth, img.naturalHeight);
        const cv = makeCanvas(s.w, s.h);
        cv.getContext("2d")!.drawImage(img, 0, 0, s.w, s.h);
        const type = meta.format === "HEIC" ? "image/jpeg" : "image/png";
        return { blob: await encode(cv, type, 0.95), info: fmt(t.reencoded, { format: meta.format, to: type === "image/jpeg" ? "JPG" : "PNG" }) };
      }}
    />
  );
}
