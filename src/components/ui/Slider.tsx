'use client'

import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { clampToStep } from '@/lib/number-field'

interface SliderBase {
  min?: number
  max?: number
  step?: number
  label?: ReactNode
  /** Show the value in a bubble above each thumb. Default true. */
  showValue?: boolean
  formatValue?: (value: number) => ReactNode
  disabled?: boolean
  className?: string
}

export interface SliderProps extends SliderBase {
  value: number
  onChange: (value: number) => void
  /** Called once when a drag or key press ends, for saving. */
  onChangeEnd?: (value: number) => void
  thumbLabel?: string
}

export interface RangeSliderProps extends SliderBase {
  value: [number, number]
  onChange: (value: [number, number]) => void
  onChangeEnd?: (value: [number, number]) => void
  thumbLabels?: [string, string]
}

/**
 * Slider and RangeSlider (2026-11-14, after BoardUI's slider): an inset
 * track, an orange fill, raised thumbs with a value bubble that lifts while
 * dragging or focused. Each thumb is a `role="slider"` with arrow, Page
 * Up/Down (10 steps), Home and End keys; clicking the track moves the
 * nearest thumb. Range thumbs cannot cross.
 *
 * RTL (2026-12-06): in a right-to-left context (ar, ur) the track fills from
 * the right, dragging follows, and Left/Right arrows follow reading direction.
 * The direction is read from the track's computed style, so an LTR island
 * inside an RTL page stays LTR.
 *
 * Labelled (2026-12-06): with a `label`, the value sits at the end of the
 * label row and the bubble only shows while dragging or focused (floating,
 * no reserved space), and the track is 42px tall like Input, Select and
 * NumberField. So a labelled slider is exactly label + field tall and lines
 * up in a control row whether the row aligns its items at the top or the
 * bottom. Without a label the bubble keeps its reserved space above the track.
 */
export function Slider({ value, onChange, onChangeEnd, thumbLabel = 'Value', ...rest }: SliderProps) {
  return (
    <SliderCore
      {...rest}
      values={[value]}
      labels={[thumbLabel]}
      onValues={(v) => onChange(v[0])}
      onValuesEnd={onChangeEnd ? (v) => onChangeEnd(v[0]) : undefined}
    />
  )
}

export function RangeSlider({ value, onChange, onChangeEnd, thumbLabels = ['Minimum', 'Maximum'], ...rest }: RangeSliderProps) {
  return (
    <SliderCore
      {...rest}
      values={value}
      labels={thumbLabels}
      onValues={(v) => onChange([v[0], v[1]])}
      onValuesEnd={onChangeEnd ? (v) => onChangeEnd([v[0], v[1]]) : undefined}
    />
  )
}

function SliderCore({
  values, labels, onValues, onValuesEnd, min = 0, max = 100, step = 1, label, showValue = true, formatValue, disabled, className,
}: SliderBase & { values: number[]; labels: string[]; onValues: (v: number[]) => void; onValuesEnd?: (v: number[]) => void }) {
  const labelId = useId()
  const trackRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const latest = useRef(values)
  latest.current = values
  const [rtl, setRtl] = useState(false)
  useLayoutEffect(() => {
    if (trackRef.current) setRtl(getComputedStyle(trackRef.current).direction === 'rtl')
  }, [])
  const isRtl = () => (trackRef.current ? getComputedStyle(trackRef.current).direction === 'rtl' : rtl)

  const pct = (v: number) => (max === min ? 0 : ((v - min) / (max - min)) * 100)
  const fmt = (v: number) => (formatValue ? formatValue(v) : v.toLocaleString())

  const setAt = useCallback(
    (index: number, raw: number) => {
      const next = [...latest.current]
      let v = clampToStep(raw, { min, max, step })
      if (next.length > 1) {
        if (index === 0) v = Math.min(v, next[1])
        else v = Math.max(v, next[0])
      }
      if (v === next[index]) return next
      next[index] = v
      latest.current = next
      onValues(next)
      return next
    },
    [min, max, step, onValues],
  )

  const fromPointer = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return min
    const from = isRtl() ? rect.right - clientX : clientX - rect.left
    return min + Math.min(Math.max(from / rect.width, 0), 1) * (max - min)
  }

  const startDrag = (index: number, e: React.PointerEvent) => {
    if (disabled) return
    e.preventDefault()
    setActive(index)
    ;(e.currentTarget as HTMLElement).focus()
    const move = (ev: PointerEvent) => setAt(index, fromPointer(ev.clientX))
    const up = () => {
      setActive(null)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      onValuesEnd?.(latest.current)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const onTrackDown = (e: React.PointerEvent) => {
    if (disabled || (e.target as HTMLElement).getAttribute('role') === 'slider') return
    const v = fromPointer(e.clientX)
    const index = values.length > 1 && Math.abs(v - values[1]) < Math.abs(v - values[0]) ? 1 : 0
    setAt(index, v)
    const thumb = trackRef.current?.querySelectorAll<HTMLElement>('[role="slider"]')[index]
    if (thumb) startDrag(index, { ...e, currentTarget: thumb, preventDefault: () => e.preventDefault() } as unknown as React.PointerEvent)
  }

  const onKey = (index: number, e: React.KeyboardEvent) => {
    const v = values[index]
    const fwd = isRtl() ? -1 : 1
    const map: Record<string, number> = {
      ArrowRight: v + step * fwd, ArrowUp: v + step, ArrowLeft: v - step * fwd, ArrowDown: v - step,
      PageUp: v + step * 10, PageDown: v - step * 10, Home: min, End: max,
    }
    if (!(e.key in map)) return
    e.preventDefault()
    const next = setAt(index, map[e.key])
    onValuesEnd?.(next)
  }

  const isRange = values.length > 1
  const start = isRange ? pct(values[0]) : 0
  const end = pct(values[values.length - 1])
  // Labelled: value in the label row, bubble only while active, field-height track (see the doc comment).
  const inline = !!label && showValue

  return (
    <div className={cn('flex w-full min-w-0 flex-col', !label && 'gap-2', disabled && 'cursor-not-allowed opacity-50', className)}>
      {label && (
        <div className="mb-1.5 flex min-w-0 items-baseline justify-between gap-3">
          <span id={labelId} className="min-w-0 text-sm font-medium text-text-primary">{label}</span>
          {inline && (
            <span aria-hidden="true" dir="ltr" className="shrink-0 whitespace-nowrap text-sm tabular-nums text-text-secondary">
              {values.map((v, i) => (
                <span key={i}>
                  {i > 0 && ' – '}
                  {fmt(v)}
                </span>
              ))}
            </span>
          )}
        </div>
      )}
      <div
        ref={trackRef}
        onPointerDown={onTrackDown}
        className={cn(
          'group/slider relative w-full touch-none select-none',
          label ? 'h-[42px] touch:h-11' : 'h-8',
          showValue && !label && 'mt-8',
          !disabled && 'cursor-pointer',
        )}
      >
        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-surface-elevated shadow-[inset_0_1px_1px_rgb(0_0_0/0.08)] transition-colors group-hover/slider:bg-border" />
        <span
          aria-hidden="true"
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-brand-primary bg-[linear-gradient(180deg,rgb(255_255_255/0.22),rgb(255_255_255/0)_70%)]"
          style={{ insetInlineStart: `${start}%`, insetInlineEnd: `${100 - end}%` }}
        />
        {values.map((v, i) => (
          <div
            key={i}
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label={labels[i]}
            aria-labelledby={label && !isRange ? labelId : undefined}
            aria-valuemin={isRange && i === 1 ? values[0] : min}
            aria-valuemax={isRange && i === 0 ? values[1] : max}
            aria-valuenow={v}
            aria-valuetext={typeof fmt(v) === 'string' ? (fmt(v) as string) : undefined}
            aria-disabled={disabled || undefined}
            onPointerDown={(e) => startDrag(i, e)}
            onKeyDown={(e) => onKey(i, e)}
            onFocus={() => setActive((a) => (a === null ? i : a))}
            onBlur={() => setActive(null)}
            style={{ insetInlineStart: `${pct(v)}%`, zIndex: active === i ? 20 : 10 }}
            className={cn(
              'group/thumb absolute top-1/2 grid h-5 w-5 touch:h-7 touch:w-7 -translate-y-1/2 place-items-center',
              // Centre the thumb on its inline-start offset: back half its width toward the start side.
              rtl ? 'translate-x-1/2' : '-translate-x-1/2',
              'rounded-full border border-border bg-surface-card',
              'shadow-[0_2px_4px_rgb(0_0_0/0.12),inset_0_1px_0_rgb(255_255_255/0.8)] transition-[transform,box-shadow,border-color] duration-150',
              'focus-visible:outline-none focus-visible:shadow-focus',
              !disabled && 'cursor-grab hover:scale-105 active:cursor-grabbing',
              active === i && 'scale-110 border-brand-primary',
            )}
          >
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand-primary" />
            {showValue && (
              <span
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute bottom-[calc(100%+9px)] whitespace-nowrap rounded-lg border border-border bg-surface-card px-2 py-1 text-xs font-medium tabular-nums text-text-primary shadow-xs',
                  'transition-[transform,box-shadow] duration-150',
                  // Centered on the thumb, but pinned to the thumb's edge near the track ends so a
                  // wide value never pokes past a narrow (390 px) page.
                  pct(v) > 85 ? 'end-[-2px]' : pct(v) < 15 ? 'start-[-2px]' : 'left-1/2 -translate-x-1/2',
                  active === i && '-translate-y-0.5 shadow-md',
                  // Labelled sliders show the value in the label row; the bubble floats only while active.
                  inline && 'z-30 transition-[transform,box-shadow,opacity]',
                  inline && active !== i && 'opacity-0',
                )}
              >
                {fmt(v)}
                <span aria-hidden="true" className="absolute -bottom-[4.5px] left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-b border-r border-border bg-surface-card" />
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
