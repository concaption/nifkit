import { HTMLAttributes, ReactNode, forwardRef } from 'react'
import { cn } from '@/lib/utils'
import { TONE } from './tones'

export type BadgeVariant = 'default' | 'brand' | 'success' | 'warning' | 'error' | 'info'
/** xs: 11px text, for cards. sm (default): 12px, the status badge. md: 13px, the tool-header attribute chips (same height as a tag chip). */
export type BadgeSize = 'xs' | 'sm' | 'md'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
 variant?: BadgeVariant
 size?: BadgeSize
 /** A 1px border in the variant's hue (the attribute chips beside tag chips). Off by default. */
 bordered?: boolean
 /** An icon before the text, e.g. `<Lock size={13} aria-hidden />`. */
 icon?: ReactNode
}

// Soft badges: a tint of the hue with text in a deep (light mode) or bright
// (dark mode) shade of the same hue, softly rounded, no dot and no ring.
// The status variants use the muted pairs from globals.css, every one above
// 6.5:1 (the older `/10` tint with the solid hue as text measured 2.8:1).
// `brand` is the orange one (it follows the accent colour and the Mono style),
// for emphasis that is not a status.
const VARIANTS: Record<BadgeVariant, string> = {
 default: 'bg-surface-elevated text-text-secondary',
 brand: 'bg-brand-primary/15 text-brand-primary-ink dark:text-brand-primary',
 success: 'bg-semantic-success-muted text-semantic-success-muted-foreground',
 warning: 'bg-semantic-warning-muted text-semantic-warning-muted-foreground',
 error: 'bg-semantic-error-muted text-semantic-error-muted-foreground',
 info: 'bg-semantic-info-muted text-semantic-info-muted-foreground',
}

const BORDERS: Record<BadgeVariant, string> = {
 default: TONE.neutral.border,
 brand: TONE.brand.border,
 success: TONE.success.border,
 warning: TONE.warning.border,
 error: TONE.error.border,
 info: TONE.info.border,
}

const SIZES: Record<BadgeSize, string> = {
 xs: 'px-1.5 py-0.5 text-[11px] [&_svg]:size-3',
 sm: 'px-2 py-0.5 text-xs',
 md: 'px-2 py-0.5 text-[13px] leading-[18px] [&_svg]:size-[13px]',
}

/**
 * The badge classes on their own, for an element that is not a span (a
 * `<Link>` attribute chip that filters by its tag). Same look as `<Badge>`.
 */
export function badgeClass({ variant = 'default', size = 'sm', bordered = false }: { variant?: BadgeVariant; size?: BadgeSize; bordered?: boolean } = {}) {
 return cn(
 'inline-flex items-center gap-1 rounded-md font-medium',
 SIZES[size],
 VARIANTS[variant],
 // A hairline in the text's own hue gives flat chips a crisp edge (no box change, so heights stay).
 bordered ? cn('border', BORDERS[variant]) : 'shadow-[inset_0_0_0_1px_color-mix(in_oklab,currentColor_14%,transparent)]',
 )
}

const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
 ({ className, variant = 'default', size = 'sm', bordered = false, icon, children, ...props }, ref) => {
 return (
 <span ref={ref} className={cn(badgeClass({ variant, size, bordered }), className)} {...props}>
 {icon}
 {children}
 </span>
 )
 }
)

Badge.displayName = 'Badge'

export { Badge }
