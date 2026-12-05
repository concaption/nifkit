// Human-readable values for common EXIF tags. Units and camera terms are universal, so they stay inline.
import type { Tag } from "./meta";

// Rotation needed to display upright; "\u2194" marks a mirrored variant.
const ORIENT: Record<number, string> = { 1: "1 (0°)", 2: "2 (0° \u2194)", 3: "3 (180°)", 4: "4 (180° \u2194)", 5: "5 (90° \u2194)", 6: "6 (90°)", 7: "7 (270° \u2194)", 8: "8 (270°)" };

export function pretty(x: Tag): string {
  const n = Array.isArray(x.raw) ? (x.raw as number[]) : undefined;
  const v0 = n?.[0];
  switch (x.name) {
    case "ExposureTime":
      return v0 ? (v0 >= 1 ? `${+v0.toFixed(2)} s` : `1/${Math.round(1 / v0)} s`) : x.value;
    case "FNumber":
      return v0 ? `f/${+v0.toFixed(1)}` : x.value;
    case "FocalLength":
      return v0 ? `${+v0.toFixed(1)} mm` : x.value;
    case "FocalLengthIn35mmFilm":
      return `${x.value} mm`;
    case "Orientation":
      return ORIENT[Number(x.value)] ?? x.value;
    case "GPSLatitude":
    case "GPSLongitude":
      return n && n.length >= 3 ? `${n[0]}° ${n[1]}' ${+n[2].toFixed(3)}"` : x.value;
    case "GPSAltitude":
      return v0 !== undefined ? `${+v0.toFixed(1)} m` : x.value;
    case "ExposureBiasValue":
      return v0 !== undefined ? `${v0 > 0 ? "+" : ""}${+v0.toFixed(2)} EV` : x.value;
    default:
      return x.value;
  }
}
