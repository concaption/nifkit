// Text alignment glyphs (start / centre / end), mirrored automatically in RTL.
const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const };
const make = (rows: [number, number][]) =>
  function AlignIcon() {
    return (
      <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden="true" className="rtl:-scale-x-100">
        {rows.map(([a, b], i) => (
          <path key={i} {...P} d={`M${a} ${6 + i * 4}H${b}`} />
        ))}
      </svg>
    );
  };
export const AlignStartIcon = make([[4, 20], [4, 14], [4, 18], [4, 12]]);
export const AlignCenterIcon = make([[4, 20], [7, 17], [5, 19], [8, 16]]);
export const AlignEndIcon = make([[4, 20], [10, 20], [6, 20], [12, 20]]);
