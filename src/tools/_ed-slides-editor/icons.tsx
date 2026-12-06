// Small inline glyphs the shared icon set does not have (shape types, layouts, alignment). Stroke icons on a
// 16 x 16 grid, currentColor, matching the weight of the drawn set.
import { shapePath } from "./geometry";
import type { Geom, LayoutId } from "./model";

const S = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

export function ShapeIcon({ geom, size = 16 }: { geom: Geom | "line" | "arrow"; size?: number }) {
  if (geom === "line")
    return (
      <svg {...S} width={size} height={size}>
        <path d="M3 13L13 3" />
      </svg>
    );
  if (geom === "arrow")
    return (
      <svg {...S} width={size} height={size}>
        <path d="M3 13L13 3M7.5 3H13V8.5" />
      </svg>
    );
  const w = 12,
    h = geom === "rightArrow" ? 9 : 12;
  return (
    <svg {...S} width={size} height={size}>
      <path d={shapePath(geom, w, h, 0.25)} transform={`translate(2 ${(16 - h) / 2})`} />
    </svg>
  );
}

export function AlignIcon({ how }: { how: string }) {
  const d: Record<string, string> = {
    left: "M2.5 2v12M5 5h8M5 11h5",
    hcenter: "M8 2v12M3.5 5h9M5 11h6",
    right: "M13.5 2v12M3 5h8M6 11h5",
    top: "M2 2.5h12M5 5v8M11 5v5",
    vmiddle: "M2 8h12M5 3.5v9M11 5v6",
    bottom: "M2 13.5h12M5 3v8M11 6v5",
    distH: "M2 2v12M14 2v12M6.5 5v6M9.5 5v6",
    distV: "M2 2h12M2 14h12M5 6.5h6M5 9.5h6",
    tleft: "M2.5 4h11M2.5 8h7M2.5 12h9",
    tcenter: "M2.5 4h11M4.5 8h7M3.5 12h9",
    tright: "M2.5 4h11M6.5 8h7M4.5 12h9",
    tjustify: "M2.5 4h11M2.5 8h11M2.5 12h11",
    indent: "M2.5 3.5h11M7 6.5h6.5M7 9.5h6.5M2.5 12.5h11M2.5 6l2.5 2-2.5 2",
    outdent: "M2.5 3.5h11M7 6.5h6.5M7 9.5h6.5M2.5 12.5h11M5 6L2.5 8 5 10",
  };
  return (
    <svg {...S}>
      <path d={d[how] ?? d.left} />
    </svg>
  );
}

/** Miniature of a layout for the "New slide" chooser. */
export function LayoutIcon({ layout }: { layout: LayoutId }) {
  const box = (x: number, y: number, w: number, h: number, k: string, strong = false) => <rect key={k} x={x} y={y} width={w} height={h} rx={1} className={strong ? "fill-text-tertiary" : "fill-border"} />;
  const parts: Record<LayoutId, React.ReactNode[]> = {
    title: [box(10, 14, 44, 6, "a", true), box(18, 23, 28, 3, "b")],
    titleContent: [box(6, 5, 40, 5, "a", true), box(6, 13, 52, 3, "b"), box(6, 18, 46, 3, "c"), box(6, 23, 50, 3, "d")],
    twoCol: [box(6, 5, 40, 5, "a", true), box(6, 13, 24, 15, "b"), box(34, 13, 24, 15, "c")],
    section: [box(6, 13, 40, 6, "a", true), box(0, 22, 64, 1.5, "b", true), box(6, 25, 26, 3, "c")],
    imageCaption: [box(5, 5, 32, 26, "a"), box(41, 8, 18, 4, "b", true), box(41, 15, 16, 3, "c"), box(41, 20, 14, 3, "d")],
    titleOnly: [box(6, 5, 40, 5, "a", true)],
    blank: [],
  };
  return (
    <svg width="64" height="36" viewBox="0 0 64 36" aria-hidden="true" className="rounded-sm border border-border bg-surface-card">
      {parts[layout]}
    </svg>
  );
}
