/**
 * Clamp a number to [min, max] and snap it to the step grid counted from
 * `min` (or 0), the way a NumberField settles a typed value on blur.
 * Rounds away float noise (0.1 + 0.2) to the step's decimals.
 */
export function clampToStep(n: number, { min, max, step = 1 }: { min?: number; max?: number; step?: number }): number {
  if (!Number.isFinite(n)) return min ?? 0
  const base = min ?? 0
  let v = step > 0 ? base + Math.round((n - base) / step) * step : n
  if (min !== undefined && v < min) v = min
  if (max !== undefined && v > max) v = max
  const decimals = (String(step).split('.')[1] ?? '').length
  return Number(v.toFixed(decimals))
}
