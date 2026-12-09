'use client'

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

/** Two-option switch that filters one view (list tabs, preview mode). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  size: sizeProp,
  className,
  showLabel = false,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; count?: number }[]
  label: string
  /**
   * md: the page's type switch (32px track, 13px). sm: inside a sheet (30px track, 12px).
   * field: in a labelled field row beside Input / Select / NumberField (42px track, 14px,
   * 44px on touch); its options share the width when the control is stretched (`w-full`).
   * Defaults to `field` with `showLabel` (so a labelled switch is as tall as the fields beside it), else `md`.
   */
  size?: 'md' | 'sm' | 'field'
  className?: string
  /** Show `label` above the control (same style as form field labels) instead of only to screen readers. */
  showLabel?: boolean
}) {
  const size = sizeProp ?? (showLabel ? 'field' : 'md')
  const groupRef = useRef<HTMLDivElement>(null)
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null)
  // The first placement must not animate in from the left edge.
  const [ready, setReady] = useState(false)

  // One thumb slides to the selected option, so the eye follows the change
  // instead of seeing a tile vanish and reappear. Measured from the DOM so
  // counts and translated labels size it correctly.
  useLayoutEffect(() => {
    const group = groupRef.current
    if (!group) return
    const place = () => {
      const active = group.querySelector<HTMLElement>('[aria-checked="true"]')
      if (active) setThumb({ x: active.offsetLeft, w: active.offsetWidth })
    }
    place()
    const raf = requestAnimationFrame(() => setReady(true))
    const ro = new ResizeObserver(place)
    ro.observe(group)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [value, options])

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (i + step + options.length) % options.length
    onChange(options[next].value)
    groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus()
  }

  const group = (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      className={cn('relative inline-flex gap-0.5 bg-surface-muted p-[3px] shadow-track', size === 'field' ? 'rounded-xl' : 'rounded-lg', className)}
    >
      {thumb && (
        <span
          aria-hidden="true"
          className={cn(
            // Physical left + offsetLeft is correct in RTL too (offsetLeft is always from the left edge).
            'absolute top-[3px] left-0 bg-surface-card shadow-thumb',
            size === 'field' ? 'h-9 touch:h-[38px] rounded-lg' : size === 'md' ? 'h-[26px] touch:h-9 rounded-md' : 'h-6 touch:h-8 rounded-md',
            ready && 'motion-safe:transition-[transform,width] motion-safe:duration-[240ms] motion-safe:ease-out-quint'
          )}
          style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }}
        />
      )}
      {options.map((opt, i) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active || (!options.some((o) => o.value === value) && i === 0) ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'relative inline-flex items-center gap-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40',
              size === 'field'
                ? 'h-9 flex-1 justify-center whitespace-nowrap rounded-lg px-3 text-sm touch:h-[38px] touch:px-3.5'
                : size === 'md'
                  ? 'h-[26px] whitespace-nowrap rounded-md px-2.5 text-[13px] touch:h-9 touch:px-3.5 touch:text-sm'
                  : 'h-6 whitespace-nowrap rounded-md px-2 text-xs touch:h-8 touch:px-3',
              active ? 'text-text-primary' : 'text-text-secondary hover:text-text-primary',
              // Before the first measurement there is no thumb; paint the
              // selected option itself so the control never renders blank.
              active && !thumb && 'bg-surface-card shadow-thumb'
            )}
          >
            {opt.label}
            {opt.count != null && <span className="text-xs font-normal text-text-tertiary tabular-nums">{opt.count}</span>}
          </button>
        )
      })}
    </div>
  )
  if (!showLabel) return group
  return (
    <div className="min-w-0">
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div>{group}</div>
    </div>
  )
}
