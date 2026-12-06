'use client'

import { cn } from '@/lib/utils'

type SwitchSize = 'sm' | 'md'

const TRACK: Record<SwitchSize, string> = { sm: 'w-7 h-4', md: 'w-[34px] h-5' }
const KNOB: Record<SwitchSize, string> = { sm: 'w-3 h-3', md: 'w-4 h-4' }
// The knob sits on the start edge when off and the end edge when on: inset-inline-start, so in RTL (ar,
// ur) it mirrors like the platform switches there, and it follows the nearest `dir` (an LTR island
// inside an RTL page stays LTR). Off = 2px inset; on = track width - knob width - 2px.
const OFF = 'start-0.5'
const ON: Record<SwitchSize, string> = { sm: 'start-3.5', md: 'start-4' }

/**
 * The switch drawing on its own, for rows where the WHOLE row is the
 * `role="switch"` button (label and help text clickable together). Purely
 * visual: put `role="switch"` and `aria-checked` on the row.
 */
export function SwitchTrack({ checked, size = 'md', className }: { checked: boolean; size?: SwitchSize; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex flex-shrink-0 rounded-full transition-colors duration-200',
        'shadow-[inset_0_1px_2px_rgb(0_0_0/0.12)]',
        // The focus halo is drawn on the track, whichever element holds focus.
        'group-focus-visible:shadow-focus',
        TRACK[size],
        checked ? 'bg-brand-primary' : 'bg-border-hover'
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.18),0_0_0_0.5px_rgb(0_0_0/0.06)]',
          'motion-safe:transition-[left,right] motion-safe:duration-[220ms] motion-safe:ease-out-quint',
          KNOB[size],
          checked ? ON[size] : OFF
        )}
      />
    </span>
  )
}

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  size?: SwitchSize
  /** Visible label, rendered after the track. Omit and pass `aria-label` for a bare switch. */
  label?: React.ReactNode
  id?: string
  title?: string
  className?: string
  'aria-label'?: string
}

/** On/off setting that applies immediately. For a choice submitted with a form, use Checkbox. */
export function Switch({ checked, onChange, disabled, size = 'md', label, id, title, className, 'aria-label': ariaLabel }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      title={title}
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
      className={cn(
        'group relative inline-flex flex-shrink-0 items-center gap-2 text-sm text-text-primary focus-visible:outline-none',
        // Taller tap area on touch screens; the drawing does not change.
        "touch:min-h-11 touch:after:absolute touch:after:-inset-x-2 touch:after:inset-y-0 touch:after:content-['']",
        'disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
    >
      <SwitchTrack checked={checked} size={size} />
      {label}
    </button>
  )
}
