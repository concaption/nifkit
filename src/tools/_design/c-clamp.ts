// Fluid clamp() maths. All inputs in px; output in rem (or px) with a vw slope.
export function fluid(minPx: number, maxPx: number, vwMin: number, vwMax: number, root: number, unit: "rem" | "px" = "rem") {
  const slope = (maxPx - minPx) / (vwMax - vwMin || 1);
  const intercept = minPx - slope * vwMin;
  const u = (px: number) => (unit === "rem" ? `${+(px / root).toFixed(4)}rem` : `${+px.toFixed(2)}px`);
  const lo = Math.min(minPx, maxPx), hi = Math.max(minPx, maxPx);
  const pref = `${u(intercept)} + ${+(slope * 100).toFixed(4)}vw`;
  const css = minPx === maxPx ? u(minPx) : `clamp(${u(lo)}, ${pref}, ${u(hi)})`;
  const at = (vw: number) => Math.min(hi, Math.max(lo, intercept + slope * vw));
  return { css, slope, intercept, at };
}
