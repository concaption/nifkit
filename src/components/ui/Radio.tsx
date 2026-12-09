'use client'

import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * The radio mark on its own, for option cards that are already the
 * `role="radio"` element. Shares the Checkbox's states: hairline at rest,
 * stronger on hover, orange with a top highlight when selected.
 */
export function RadioDot({ checked, className }: { checked: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative grid place-items-center w-[18px] h-[18px] flex-shrink-0 rounded-full border transition-[background-color,border-color,box-shadow] duration-150',
        'group-focus-visible:border-brand-primary group-focus-visible:shadow-focus',
        checked
          ? 'bg-brand-primary border-brand-primary-strong shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_1px_2px_rgb(var(--fx-brand-primary-strong)/0.3)]'
          : 'bg-surface-card border-border-hover shadow-field group-hover:border-border-strong',
        className
      )}
    >
      <span
        className={cn(
          'w-1.5 h-1.5 rounded-full bg-brand-on-primary motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out-quint',
          checked ? 'scale-100' : 'scale-0'
        )}
      />
    </span>
  )
}

export interface RadioOption<T extends string> {
  value: T
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
}

/** A single choice from a short list. Arrow keys move the selection, as in a native radio group. */
export function RadioGroup<T extends string>({
  value,
  onChange,
  options,
  label,
  orientation = 'vertical',
  className,
}: {
  value: T
  onChange: (value: T) => void
  options: RadioOption<T>[]
  /** Accessible name for the group. */
  label: string
  orientation?: 'vertical' | 'horizontal'
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const enabled = options.filter((o) => !o.disabled)

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, current: T) => {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
    if (!step || enabled.length === 0) return
    e.preventDefault()
    const i = enabled.findIndex((o) => o.value === current)
    const next = enabled[(i + step + enabled.length) % enabled.length]
    onChange(next.value)
    ref.current?.querySelector<HTMLButtonElement>(`[data-value="${CSS.escape(next.value)}"]`)?.focus()
  }

  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={label}
      className={cn('flex', orientation === 'vertical' ? 'flex-col gap-2.5' : 'flex-wrap gap-x-5 gap-y-2', className)}
    >
      {options.map((opt) => {
        const checked = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={checked}
            data-value={opt.value}
            disabled={opt.disabled}
            tabIndex={checked || (!enabled.some((o) => o.value === value) && opt === enabled[0]) ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, opt.value)}
            className="group flex items-start gap-2.5 text-start focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 touch:min-h-11 touch:items-center"
          >
            <RadioDot checked={checked} className="mt-px" />
            <span className="min-w-0">
              <span className="block text-sm text-text-primary">{opt.label}</span>
              {opt.description && <span className="block text-xs text-text-tertiary mt-0.5">{opt.description}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}
