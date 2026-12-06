// The moon's lit shape for a phase angle (0 new, 90 first quarter, 180 full, 270 last quarter), as an SVG.
// Northern-hemisphere view by default (waxing lit on the right); `south` mirrors it. Fixed moon colours,
// since this is a picture, not UI chrome.
//
//   <MoonGlyph angle={phase.angle} size={120} />     <MoonGlyph angle={a} size={14} south />
export function MoonGlyph({ angle, size = 64, south = false, label, className }: { angle: number; size?: number; south?: boolean; label?: string; className?: string }) {
  const a = ((angle % 360) + 360) % 360;
  const r = 50;
  const rx = Math.abs(Math.cos((a * Math.PI) / 180)) * r;
  const waxing = a < 180;
  // Outer half: right side when waxing, left when waning. Terminator: an ellipse arc back to the top.
  const outer = waxing ? `A ${r} ${r} 0 0 1 0 ${r}` : `A ${r} ${r} 0 0 0 0 ${r}`;
  const bulgeRight = waxing ? a < 90 : a < 270;
  const term = `A ${rx} ${r} 0 0 ${bulgeRight ? 0 : 1} 0 ${-r}`;
  const lit = a < 0.5 || a > 359.5 ? "" : `M 0 ${-r} ${outer} ${term} Z`;
  return (
    <svg viewBox="-52 -52 104 104" width={size} height={size} className={className} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle r={r} fill="#2b2f3a" stroke="#8a8f9c" strokeOpacity="0.35" strokeWidth="1.5" />
      {lit && <path d={lit} fill="#f3eedc" transform={south ? "scale(-1 1)" : undefined} />}
    </svg>
  );
}
