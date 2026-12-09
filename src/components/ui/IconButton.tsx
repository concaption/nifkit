'use client'

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from '@/components/icons'
import { cn } from '@/lib/utils'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Required: an icon-only button needs a name for screen readers. Also shown as the native tooltip. */
  label: string
  children: ReactNode
  /** `ghost` (default) is quiet until hover; `secondary` has a border and the card surface; `danger` turns red on hover. */
  variant?: 'ghost' | 'secondary' | 'danger'
  /**
   * sm 28px, toolbar 32px (dense editor toolbars, beside Button sm / Select sm / chips), md 36px, lg 42px (beside a
   * field: Input, Select, Button md). On touch screens toolbar grows to 40px, the others to 44px.
   */
  size?: 'sm' | 'toolbar' | 'md' | 'lg'
  /** Pressed / selected state for toggles (sets aria-pressed). */
  active?: boolean
}

const SIZES = {
  sm: 'h-7 w-7 rounded-lg [&_svg]:h-4 [&_svg]:w-4 touch:h-11 touch:w-11',
  toolbar: 'h-8 w-8 rounded-lg [&_svg]:h-4 [&_svg]:w-4 touch:h-10 touch:w-10',
  md: 'h-9 w-9 [&_svg]:h-[18px] [&_svg]:w-[18px] touch:h-11 touch:w-11',
  lg: 'h-[42px] w-[42px] [&_svg]:h-[18px] [&_svg]:w-[18px] touch:h-11 touch:w-11',
}

const VARIANTS = {
  ghost: 'text-text-tertiary hover:bg-surface-section hover:text-text-primary active:bg-surface-elevated',
  secondary: 'border border-border bg-surface-card bg-[image:var(--fx-sheen)] text-text-secondary shadow-raised hover:border-border-hover hover:shadow-raised-hover hover:text-text-primary active:bg-surface-section',
  danger: 'text-text-tertiary hover:bg-semantic-error/10 hover:text-semantic-error active:bg-semantic-error/15',
}

/**
 * A square button with only an icon in it (2026-11-14, BoardUI parity).
 * Replaces the hand-rolled `p-1.5 rounded-lg` buttons that each had their
 * own hover, focus and size. Always pass `label`.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, children, variant = 'ghost', size = 'md', active, className, type = 'button', title, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      aria-pressed={active}
      title={title ?? label}
      className={cn(
        'inline-grid flex-shrink-0 place-items-center rounded-xl transition-[background-color,color,border-color,box-shadow,transform] duration-150',
        'focus-visible:outline-none focus-visible:shadow-focus active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50',
        SIZES[size],
        VARIANTS[variant],
        active && 'bg-surface-elevated text-text-primary',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
})

/** The close (X) button for dialogs, sheets, panels and dismissible cards. */
export const CloseButton = forwardRef<HTMLButtonElement, Omit<IconButtonProps, 'label' | 'children'> & { label?: string }>(
  function CloseButton({ label = 'Close', ...props }, ref) {
    return (
      <IconButton ref={ref} label={label} {...props}>
        <X aria-hidden="true" />
      </IconButton>
    )
  },
)
