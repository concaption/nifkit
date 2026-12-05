"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ArrowLeftRight, ArrowUpDown } from "@/components/icons";
import { Field, Segmented, type ToolProps } from "./kit";
import { fileName, render } from "./image-batch";
import LiveBatch from "./_image/LiveBatch";

export default function ImageRotateFlip({ t, c }: ToolProps) {
  const [rot, setRot] = useState(90);
  const [fh, setFh] = useState(false);
  const [fv, setFv] = useState(false);
  return (
    <LiveBatch
      t={t}
      c={c}
      zipName="rotated-images.zip"
      deps={[rot, fh, fv]}
      controls={
        <>
          <Field label={t.rotate}>
            <Segmented
              label={t.rotate}
              value={String(rot)}
              onChange={(v) => setRot(+v)}
              options={[0, 90, 180, 270].map((r) => ({ value: String(r), label: `${r}°` }))}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={fh ? "primary" : "secondary"} className="gap-1.5" aria-pressed={fh} onClick={() => setFh(!fh)}>
              <ArrowLeftRight size={16} aria-hidden="true" />
              {t.flipH}
            </Button>
            <Button type="button" variant={fv ? "primary" : "secondary"} className="gap-1.5" aria-pressed={fv} onClick={() => setFv(!fv)}>
              <ArrowUpDown size={16} aria-hidden="true" />
              {t.flipV}
            </Button>
          </div>
        </>
      }
      process={async (f) => {
        const type = f.type === "image/png" || f.type === "image/webp" ? f.type : "image/jpeg";
        const r = await render(f, { type, quality: 0.95, rotate: rot, flipH: fh, flipV: fv });
        return { blob: r.blob, name: fileName(f, type, "-rotated"), dims: `${r.width}×${r.height}` };
      }}
    />
  );
}
