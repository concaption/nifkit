'use client'

import { forwardRef, ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
import { Spinner } from './Spinner'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
 variant?: 'primary' | 'secondary' | 'accent' | 'ghost' | 'danger' | 'link'
 size?: 'sm' | 'md' | 'lg'
 isLoading?: boolean
}

// Filled buttons: a gloss along the top edge (white 12% fading out by 60%) over
// the fill. Kept in one place so primary, accent and danger match.
// Top highlight; style themes set --fx-gloss to none for a flat look.
const GLOSS = 'bg-[image:var(--fx-gloss)]'

const baseStyles = 'relative inline-flex items-center justify-center font-medium border border-transparent transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.97] active:duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-page disabled:pointer-events-none disabled:opacity-50 aria-busy:!opacity-100 rounded-xl'

const variants = {
 primary: cn('bg-brand-primary text-brand-on-primary font-semibold shadow-button hover:bg-brand-primary-strong active:shadow-[inset_0_1px_2px_rgb(0_0_0/0.25)]', GLOSS),
 secondary: 'bg-surface-card bg-[image:var(--fx-sheen)] border-border text-text-primary shadow-raised hover:border-border-hover hover:shadow-raised-hover active:border-border-strong active:bg-surface-section active:shadow-none',
 accent: cn('bg-brand-primary text-brand-on-primary font-semibold shadow-button hover:bg-brand-primary-strong active:shadow-[inset_0_1px_2px_rgb(0_0_0/0.25)]', GLOSS),
 ghost: 'text-text-secondary hover:bg-surface-section hover:text-text-primary active:bg-surface-elevated',
 // Inline text action ("Test link", "Show all"): no box, brand ink, underline on hover. Sizes only set the text size.
 link: 'gap-1.5 h-auto min-h-0 border-0 bg-transparent p-0 text-brand-primary-ink underline-offset-2 hover:underline dark:text-brand-primary rounded-sm focus-visible:ring-offset-1 active:scale-100',
 danger: cn('bg-semantic-error text-semantic-error-foreground font-semibold shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_0_0_1px_rgb(var(--fx-error)/0.9),0_1px_2px_rgb(var(--fx-error)/0.3)] hover:bg-semantic-error/90', GLOSS),
}

// Heights: sm 32 (matches Select sm, SearchInput sm, chips), md 42 (matches
// Input, Select md, NumberField, DatePicker), lg 48. Icons inside: 15 px in
// sm and md, 16 px in lg.
const sizes = {
 sm: 'h-8 px-3 text-sm touch:min-h-10',
 md: 'px-4 py-2.5 text-sm touch:min-h-11',
 lg: 'px-6 py-3 text-base touch:min-h-12',
}

// The link variant keeps only the text size of each size.
const linkSizes = { sm: 'text-sm', md: 'text-sm', lg: 'text-base' }

type Variant = NonNullable<ButtonProps['variant']>
type Size = NonNullable<ButtonProps['size']>

/**
 * The Button classes, for an element that must look like a button but is not one (an external `<a>` link, a
 * `<label>` for a file input). Same variants and sizes as `Button`.
 */
export function buttonClass({ variant = 'primary', size = 'md', className }: { variant?: Variant; size?: Size; className?: string } = {}) {
 return cn(baseStyles, variants[variant], variant === 'link' ? linkSizes[size] : sizes[size], className)
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
 ({ className, variant = 'primary', size = 'md', isLoading, children, disabled, ...props }, ref) => {
 const spinnerInk = {
 link: 'text-brand-primary-ink',
 primary: 'text-brand-on-primary',
 accent: 'text-brand-on-primary',
 danger: 'text-semantic-error-foreground',
 secondary: 'text-text-primary',
 ghost: 'text-text-secondary',
 }

 return (
 <button
 ref={ref}
 className={cn(
 buttonClass({ variant, size }),
 // Loading keeps the button's width: the content goes invisible in
 // place (text and child elements) under a centred spinner, instead of
 // a spinner being added beside the label.
 isLoading && '!text-transparent [&>*:not([data-button-spinner])]:opacity-0',
 className
 )}
 disabled={disabled || isLoading}
 aria-busy={isLoading || undefined}
 {...props}
 >
 {children}
 {isLoading && (
 <span data-button-spinner className="absolute inset-0 grid place-items-center">
 <Spinner size="sm" className={spinnerInk[variant]} />
 </span>
 )}
 </button>
 )
 }
)

Button.displayName = 'Button'

export { Button }
