'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface ValueSliderProps {
  /** Visible name at the start of the bar; also the accessible name. */
  label: string
  value: number
  onChange: (value: number) => void
  /** Called once when a drag, key press or typed edit ends (for undo history or saving). */
  onChangeEnd?: (value: number) => void
  min?: number
  max?: number
  step?: number
  /** Display text of the value at the end of the bar (default: the number at the step's precision, plus `unit`). */
  format?: (value: number) => string
  /** Short unit after the number ("px", "%", "deg"). Ignored when `format` is given. */
  unit?: string
  /** Spoken value (aria-valuetext). Default: the displayed text. */
  valueText?: (value: number) => string
  /** Double-click on the label resets to this value. */
  defaultValue?: number
  /** Where the fill starts: "min" (default) or a value in the range (centre-out fill, e.g. 0 for -100..100). */
  origin?: number
  /** Extra content at the end, after the value (a unit picker, a tiny button). Clicks in it do not drag. */
  end?: ReactNode
  disabled?: boolean
  /** md = 40 px (44 on touch); compact = 32 px (40 on touch) for dense rows. */
  size?: 'md' | 'compact'
  className?: string
  id?: string
}

const decimals = (step: number) => {
  const s = String(step)
  const i = s.indexOf('.')
  return i < 0 ? 0 : Math.min(6, s.length - i - 1)
}

/**
 * Value bar slider (2026-12-06, design-kit): one full-width field with the label at the start, the monospace value at
 * the end and a fill behind both that shows where the value sits in the range. Replaces a label row + thin slider +
 * number box with one 40 px control.
 *
 * - Drag anywhere on the bar (a plain click only focuses it, so double-click can edit without moving the value).
 * - Arrow keys step (Shift = 10 steps), PageUp/PageDown 10 steps, Home/End. Left/Right follow reading direction.
 * - Enter, or a double-click on the value, opens a text box to type the value (Enter commits, Escape cancels).
 * - Double-click on the label resets to `defaultValue`.
 * - `role="slider"` with aria-valuemin/max/now and aria-valuetext. The fill grows from the start edge (RTL aware).
 */
export function ValueSlider({
  label,
  value,
  onChange,
  onChangeEnd,
  min = 0,
  max = 100,
  step = 1,
  format,
  unit,
  valueText,
  defaultValue,
  origin,
  end,
  disabled,
  size = 'md',
  className,
  id,
}: ValueSliderProps) {
  const autoId = useId()
  const sid = id ?? autoId
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; moved: boolean; pid: number } | null>(null)
  const last = useRef(value)
  last.current = value
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [dragging, setDragging] = useState(false)
  const dp = decimals(step)
  const clamp = (v: number) => {
    const snapped = Math.round((v - min) / step) * step + min
    return Math.min(max, Math.max(min, +snapped.toFixed(dp)))
  }
  const shown = format ? format(value) : `${value.toFixed(dp)}${unit ?? ''}`
  const span = max - min || 1
  const pct = ((Math.min(max, Math.max(min, value)) - min) / span) * 100
  const o = origin == null ? 0 : ((Math.min(max, Math.max(min, origin)) - min) / span) * 100
  const fillStart = Math.min(o, pct)
  const fillSize = Math.abs(pct - o)

  const set = (v: number) => {
    const c = clamp(v)
    if (c !== last.current) onChange(c)
    return c
  }
  const isRtl = () => (ref.current ? getComputedStyle(ref.current).direction === 'rtl' : false)
  const fromPointer = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect()
    let f = (clientX - r.left) / r.width
    if (isRtl()) f = 1 - f
    return min + Math.min(1, Math.max(0, f)) * span
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || editing || e.button !== 0) return
    if ((e.target as HTMLElement).closest('[data-vs-end]')) return
    ref.current?.focus({ preventScroll: true })
    drag.current = { x: e.clientX, moved: false, pid: e.pointerId }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.pid !== e.pointerId) return
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x) < 3) return
      d.moved = true
      setDragging(true)
      try {
        ref.current?.setPointerCapture(e.pointerId)
      } catch {
        /* pointer already gone */
      }
    }
    set(fromPointer(e.clientX))
  }
  const endDrag = () => {
    const d = drag.current
    drag.current = null
    if (d?.moved) {
      setDragging(false)
      onChangeEnd?.(last.current)
    }
  }

  const startEdit = () => {
    if (disabled) return
    setDraft(value.toFixed(dp))
    setEditing(true)
  }
  const commit = () => {
    const n = Number(draft.replace(',', '.').replace(/[^\d.eE+-]/g, ''))
    setEditing(false)
    if (draft.trim() !== '' && Number.isFinite(n)) {
      const c = set(n)
      onChangeEnd?.(c)
    }
    requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || editing) return
    const big = step * 10
    const s = e.shiftKey ? big : step
    const rtl = isRtl()
    let next: number | null = null
    switch (e.key) {
      case 'ArrowRight':
        next = value + (rtl ? -s : s)
        break
      case 'ArrowLeft':
        next = value + (rtl ? s : -s)
        break
      case 'ArrowUp':
        next = value + s
        break
      case 'ArrowDown':
        next = value - s
        break
      case 'PageUp':
        next = value + big
        break
      case 'PageDown':
        next = value - big
        break
      case 'Home':
        next = min
        break
      case 'End':
        next = max
        break
      case 'Enter':
        e.preventDefault()
        startEdit()
        return
      default:
        return
    }
    e.preventDefault()
    // Editors bind single-key shortcuts on the window; slider keys must not reach them.
    e.stopPropagation()
    const c = set(next)
    onChangeEnd?.(c)
  }

  useEffect(() => {
    if (!editing) return
    const el = document.getElementById(`${sid}-edit`) as HTMLInputElement | null
    el?.focus()
    el?.select()
  }, [editing, sid])

  const h = size === 'compact' ? 'h-8 touch:h-10 text-xs' : 'h-10 touch:h-11 text-[13px]'
  return (
    <div
      ref={ref}
      id={sid}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText ? valueText(value) : shown}
      aria-disabled={disabled || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onKeyDown={onKeyDown}
      className={cn(
        'group/vs relative flex w-full min-w-0 select-none items-center overflow-hidden rounded-xl border border-border bg-surface-card shadow-field outline-none transition-colors',
        'touch-pan-y focus-visible:border-brand-primary focus-visible:shadow-focus',
        disabled ? 'cursor-not-allowed opacity-50' : dragging ? 'cursor-grabbing' : 'cursor-ew-resize hover:border-border-hover',
        h,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 bg-text-primary/[0.07] transition-[background-color] dark:bg-text-primary/[0.1]',
          (dragging || editing) && 'bg-brand-primary/15 dark:bg-brand-primary/20',
        )}
        style={{ insetInlineStart: `${fillStart}%`, width: `${fillSize}%` }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-1.5 w-0.5 rounded-full bg-text-primary/25 opacity-0 transition-opacity group-hover/vs:opacity-100 group-focus-visible/vs:opacity-100"
        style={{ insetInlineStart: `calc(${pct}% - 1px)` }}
      />
      <span
        className="relative min-w-0 flex-1 truncate ps-3 text-text-secondary"
        onDoubleClick={() => {
          if (defaultValue != null && !disabled) {
            const c = set(defaultValue)
            onChangeEnd?.(c)
          }
        }}
      >
        {label}
      </span>
      {editing ? (
        <input
          id={`${sid}-edit`}
          dir="ltr"
          inputMode="decimal"
          aria-label={label}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              setEditing(false)
              requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }))
            }
          }}
          onBlur={() => editing && commit()}
          className="relative me-1.5 h-[calc(100%-8px)] w-20 rounded-lg border border-brand-primary bg-surface-card px-2 text-end font-mono tabular-nums text-text-primary outline-none"
        />
      ) : (
        <span dir="ltr" className="relative shrink-0 pe-3 ps-2 font-mono tabular-nums text-text-primary" onDoubleClick={startEdit}>
          {shown}
        </span>
      )}
      {end != null && (
        <span data-vs-end className="relative flex shrink-0 items-center pe-1.5">
          {end}
        </span>
      )}
    </div>
  )
}
