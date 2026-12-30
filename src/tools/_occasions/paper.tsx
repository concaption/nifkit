"use client";
// The preview canvas of cards and invitations, and canvases for saving. All sizes in mm (or any unit), `k` = pixels per unit.
import { useEffect, useRef, type CSSProperties } from "react";

export type Draw = (g: CanvasRenderingContext2D, k: number) => void;
/** Software canvas: the pictures are still, and are read back for saving. */
const soft = (cv: HTMLCanvasElement) => cv.getContext("2d", { willReadFrequently: true })!;
export function paint(w: number, h: number, k: number, draw: Draw) {
  const cv = document.createElement("canvas");
  cv.width = Math.round(w * k);
  cv.height = Math.round(h * k);
  draw(soft(cv), k);
  return cv;
}

/** A canvas of `w` x `h` mm that redraws when `draw` changes. */
export function Paper({ w, h, draw, label, className, style }: { w: number; h: number; draw: Draw; label: string; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const k = 1300 / Math.max(w, h);
    cv.width = Math.round(w * k);
    cv.height = Math.round(h * k);
    draw(soft(cv), k);
  }, [w, h, draw]);
  return <canvas ref={ref} role="img" aria-label={label} className={className} style={style} />;
}
