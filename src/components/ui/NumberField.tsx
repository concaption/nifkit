'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { Minus, Plus } from '@/components/icons'
import { cn } from '@/lib/utils'
import { clampToStep } from '@/lib/number-field'

export interface NumberFieldProps {
  value: number | null
  onChange: (value: number | null) => void
  label?: ReactNode
  /** One short line under the field, e.g. "Between 1 and 200". Replaced by `error` when there is one. */
  hint?: ReactNode
  error?: string
  min?: number
  max?: number
  step?: number
  /** Text inside the field before or after the number: "$", "%", "per day". */
  prefix?: ReactNode
  suffix?: ReactNode
  /** Allow clearing the field (value null). Off by default: an empty field snaps back to the last value. */
  allowEmpty?: boolean
  disabled?: boolean
  id?: string
  name?: string
  placeholder?: string
  'aria-label'?: string
  className?: string
}

/**
 * A number input with − and + steppers (2026-11-14, BoardUI parity). Typing
 * is free; the value is clamped to [min, max] and the step on blur, so a
 * half-typed "1" on the way to "150" is never fought. Arrow Up/Down step,
 * Shift+arrow steps by ten, the buttons repeat by click. The steppers grow
 * to 44px on touch screens.
 */
export function NumberField({
  value, onChange, label, hint, error, min, max, step = 1, prefix, suffix, allowEmpty = false,
  disabled, id, name, placeholder, 'aria-label': ariaLabel, className,
}: NumberFieldProps) {
  const reactId = useId()
  const inputId = id ?? `number-${reactId}`
  const hintId = `${inputId}-hint`
  const [text, setText] = useState(value === null ? '' : String(value))

  // Follow outside changes (reset, server data) unless the user is mid-edit on the same number.
  useEffect(() => {
    setText((t) => (Number(t) === value && t !== '' ? t : value === null ? '' : String(value)))
  }, [value])

  const commit = (raw: string) => {
    if (raw.trim() === '' || Number.isNaN(Number(raw))) {
      if (allowEmpty) {
        setText('')
        onChange(null)
      } else setText(value === null ? '' : String(value))
      return
    }
    const next = clampToStep(Number(raw), { min, max, step })
    setText(String(next))
    if (next !== value) onChange(next)
  }

  const nudge = (dir: 1 | -1, times = 1) => {
    const base = value ?? min ?? 0
    const next = clampToStep(base + dir * step * times, { min, max, step })
    setText(String(next))
    if (next !== value) onChange(next)
  }

  const atMin = min !== undefined && value !== null && value <= min
  const atMax = max !== undefined && value !== null && value >= max
  // Narrow fields (two side by side on a phone) drop the steppers so the number itself stays readable;
  // the keypad and arrow keys still work, and the buttons were never in the tab order.
  // With a prefix or suffix the steppers go sooner (below 14rem), so the unit never squeezes the number out of sight.
  const btn = cn(prefix || suffix ? '@max-[14rem]:hidden' : '@max-[12rem]:hidden', 'grid h-7 w-7 touch:h-10 touch:w-10 flex-shrink-0 place-items-center rounded-lg text-text-tertiary transition-colors hover:bg-surface-section hover:text-text-primary active:bg-surface-elevated disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:shadow-focus')

  return (
    <div className={cn('@container w-full min-w-24', className)}>
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-text-primary">
          {label}
        </label>
      )}
      <div
        className={cn(
          'flex items-center gap-1 rounded-xl border border-border bg-surface-card ps-4 pe-1.5 shadow-field transition-[border-color,box-shadow] duration-150',
          'hover:border-border-hover hover:shadow-field-hover focus-within:border-brand-primary focus-within:shadow-focus',
          error && 'border-semantic-error hover:border-semantic-error focus-within:border-semantic-error focus-within:shadow-[0_0_0_3px_rgb(var(--fx-error)/0.18)]',
          disabled && 'pointer-events-none opacity-60',
        )}
      >
        {prefix && <span className="flex-shrink-0 text-sm text-text-tertiary">{prefix}</span>}
        <input
          id={inputId}
          name={name}
          type="text"
          inputMode={step % 1 === 0 && (min === undefined || min >= 0) ? 'numeric' : 'decimal'}
          role="spinbutton"
          aria-valuenow={value ?? undefined}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-label={ariaLabel}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint || error ? hintId : undefined}
          value={text}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => setText(e.target.value.replace(/[^\d.\-]/g, ''))}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              nudge(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey ? 10 : 1)
            } else if (e.key === 'Enter') commit((e.target as HTMLInputElement).value)
          }}
          className="h-10 touch:min-h-[42px] min-w-[4ch] flex-1 bg-transparent text-sm touch:text-base tabular-nums text-text-primary placeholder:text-text-muted focus:outline-none"
        />
        {suffix && <span className="flex-shrink-0 pe-1 text-sm text-text-tertiary">{suffix}</span>}
        <button type="button" tabIndex={-1} aria-hidden="true" className={btn} disabled={disabled || atMin} onClick={() => nudge(-1)}>
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button type="button" tabIndex={-1} aria-hidden="true" className={btn} disabled={disabled || atMax} onClick={() => nudge(1)}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      {(error || hint) && (
        <p id={hintId} className={cn('mt-1.5 text-xs', error ? 'text-semantic-error' : 'text-text-tertiary')}>
          {error || hint}
        </p>
      )}
    </div>
  )
}
