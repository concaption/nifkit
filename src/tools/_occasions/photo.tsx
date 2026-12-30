"use client";
// The one photo of a card or an invitation: opened, made smaller, kept in this browser, and its settings.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ImagePlus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Segmented, type Common } from "../kit";
import { canvasToBlob, dims, drawFit, isImageFile, openBitmap } from "../_image-3/img";
import { getPhoto, prunePhotos, putPhoto } from "./blobs";
import { PHOTO_SHAPES, type PhotoShape, type Pic } from "./card";

export type PhotoLook = { photo: string; shape: PhotoShape; zoom: number; px: number; py: number };

/** `id` is the stored photo of the document; `onTake` gets the id of a new one. */
export function usePhoto(prefix: string, id: string, ready: boolean, onTake: (id: string) => void) {
  const [pic, setPic] = useState<{ id: string; p: NonNullable<Pic> } | null>(null);
  const [bad, setBad] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!id || pic?.id === id) return;
    let live = true;
    getPhoto(id)
      .then(async (b) => {
        if (!b) return;
        const src = await openBitmap(b);
        if (live) setPic({ id, p: { src, ...dims(src) } });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id, pic]);
  // A replaced photo is removed on the next visit (undo still works during this one).
  useEffect(() => {
    if (ready) prunePhotos(prefix, new Set(id ? [id] : []));
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  async function take(f: File | undefined) {
    setBad(false);
    if (!f) return;
    try {
      if (!isImageFile(f)) throw new Error("type");
      const src = await openBitmap(f);
      const { w, h } = dims(src);
      const s = Math.min(1, 2600 / Math.max(w, h));
      const small = drawFit(src, w, h, Math.round(w * s), Math.round(h * s), "contain");
      if ("close" in src) src.close();
      const next = `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      setPic({ id: next, p: { src: small, w: small.width, h: small.height } });
      onTake(next);
      await putPhoto(next, await canvasToBlob(small, "image/jpeg", 0.92));
    } catch {
      setBad(true);
    }
  }
  const input = (label: string): ReactNode => (
    <input
      ref={picker}
      type="file"
      accept="image/*"
      hidden
      aria-label={label}
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        void take(f);
      }}
    />
  );
  return { photo: id && pic?.id === id ? pic.p : null, bad, input, pick: () => picker.current?.click() };
}

export function PhotoFields({ t, c, v, set, pick }: { t: Record<string, string>; c: Common; v: PhotoLook; set: (p: Partial<PhotoLook>, history?: boolean) => void; pick: () => void }) {
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={pick}>
          <ImagePlus size={15} aria-hidden="true" />
          {v.photo ? t.replacePhoto : t.addPhoto}
        </Button>
        {v.photo && (
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => set({ photo: "" })}>
            <Trash2 size={15} aria-hidden="true" />
            {c.remove}
          </Button>
        )}
      </div>
      {v.photo && (
        <>
          <Segmented<PhotoShape> size="sm" label={t.shape} value={v.shape} onChange={(shape) => set({ shape })} options={PHOTO_SHAPES.map((s) => ({ value: s, label: t[`shape_${s}`] }))} />
          <Slider label={t.zoom} thumbLabel={t.zoom} min={1} max={4} step={0.05} value={v.zoom} formatValue={(x) => `${Math.round(x * 100)}%`} onChange={(zoom) => set({ zoom }, false)} />
          <Slider label={t.moveX} thumbLabel={t.moveX} value={Math.round(v.px * 100)} formatValue={(x) => `${x}%`} onChange={(x) => set({ px: x / 100 }, false)} />
          <Slider label={t.moveY} thumbLabel={t.moveY} value={Math.round(v.py * 100)} formatValue={(x) => `${x}%`} onChange={(x) => set({ py: x / 100 }, false)} />
        </>
      )}
    </div>
  );
}
