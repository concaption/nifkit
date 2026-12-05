// Text-alignment glyphs (not in the drawn icon set), drawn to match its 24-unit grid and line weight.
const lines = (rows: [number, number][], dim?: boolean) => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" opacity={dim ? 0.45 : 1}>
    {rows.map(([x1, x2], i) => (
      <path key={i} d={`M${x1} ${6 + i * 4}H${x2}`} />
    ))}
  </svg>
);

export const AlignLeftIcon = ({ dim }: { dim?: boolean }) => lines([[4, 20], [4, 14], [4, 18], [4, 12]], dim);
export const AlignCenterIcon = () => lines([[4, 20], [7, 17], [5, 19], [8, 16]]);
export const AlignRightIcon = () => lines([[4, 20], [10, 20], [6, 20], [12, 20]]);
