"use client";
// Ordered list of loaded images with reorder / remove, for stitching and GIF making.
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { ArrowDown, ArrowUp, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { sampleFile, type SampleKind } from "./sample";
import { IMG_ACCEPT } from "./ui";
import { FileDrop, formatBytes, type Common } from "../kit";
import { dims, loadImg } from "./canvas";

export type Loaded = { id: number; file: File; img: HTMLImageElement; w: number; h: number; url: string };

let seq = 0;

export function useImageList() {
  const [items, setItems] = useState<Loaded[]>([]);
  const [failed, setFailed] = useState(0);
  const live = useRef(items);
  live.current = items;
  useEffect(() => () => live.current.forEach((i) => URL.revokeObjectURL(i.url)), []);
  async function add(files: File[]) {
    const out: Loaded[] = [];
    let bad = 0;
    for (const file of files.filter((f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name))) {
      try {
        const img = await loadImg(file);
        out.push({ id: ++seq, file, img, ...dims(img), url: URL.createObjectURL(file) });
      } catch {
        bad++;
      }
    }
    setFailed(bad);
    setItems((cur) => [...cur, ...out]);
  }
  const move = (i: number, d: number) =>
    setItems((cur) => {
      const j = i + d;
      if (j < 0 || j >= cur.length) return cur;
      const n = cur.slice();
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const remove = (i: number) =>
    setItems((cur) => {
      URL.revokeObjectURL(cur[i].url);
      return cur.filter((_, k) => k !== i);
    });
  const clear = () => setItems((cur) => (cur.forEach((i) => URL.revokeObjectURL(i.url)), []));
  return { items, add, move, remove, clear, failed };
}

export function ImageListView({ list, c, sample }: { list: ReturnType<typeof useImageList>; c: Common; sample?: { label?: string; kinds: SampleKind[] } }) {
  return (
    <div className="space-y-3">
      <FileDrop
        c={c}
        multiple
        accept={IMG_ACCEPT}
        onFiles={list.add}
        compact={list.items.length > 0}
        sample={!list.items.length && sample?.label ? () => Promise.all(sample.kinds.map(sampleFile)) : undefined}
        sampleLabel={sample?.label}
      />
      {list.failed > 0 && <p className="text-sm text-semantic-error">{c.error}</p>}
      {list.items.length > 1 && (
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={list.clear}>
            <Trash2 size={15} aria-hidden="true" />
            {c.clear}
          </Button>
        </div>
      )}
      {list.items.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
          {list.items.map((it, i) => (
            <li key={it.id} className="flex items-center gap-3 p-2.5">
              <span className="w-6 text-center text-xs text-text-tertiary tabular-nums">{i + 1}</span>
              <img src={it.url} alt="" className="h-11 w-11 shrink-0 rounded-lg border border-border object-cover" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-text-primary">{it.file.name}</div>
                <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
                  {it.w}×{it.h} · {formatBytes(it.file.size)}
                </div>
              </div>
              <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => list.move(i, -1)}>
                <ArrowUp aria-hidden="true" />
              </IconButton>
              <IconButton label={c.moveDown} size="sm" disabled={i === list.items.length - 1} onClick={() => list.move(i, 1)}>
                <ArrowDown aria-hidden="true" />
              </IconButton>
              <IconButton label={c.remove} variant="danger" size="sm" onClick={() => list.remove(i)}>
                <X aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
