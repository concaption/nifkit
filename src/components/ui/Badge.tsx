import { HTMLAttributes, forwardRef } from 'react'
import { cn } from '@/lib/utils'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
 variant?: 'default' | 'brand' | 'success' | 'warning' | 'error' | 'info'
}

const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
 ({ className, variant = 'default', ...props }, ref) => {
 // Soft badges: a tint of the hue with text in a deep (light mode) or bright
 // (dark mode) shade of the same hue, softly rounded, no dot and no ring.
 // The status variants use the muted pairs from globals.css, every one above
 // 6.5:1 (the older `/10` tint with the solid hue as text measured 2.8:1).
 // `brand` is the orange one, for emphasis that is not a status.
 const variants = {
 default: 'bg-surface-elevated text-text-secondary',
 brand: 'bg-brand-primary/15 text-brand-primary-ink dark:text-brand-primary',
 success: 'bg-semantic-success-muted text-semantic-success-muted-foreground',
 warning: 'bg-semantic-warning-muted text-semantic-warning-muted-foreground',
 error: 'bg-semantic-error-muted text-semantic-error-muted-foreground',
 info: 'bg-semantic-info-muted text-semantic-info-muted-foreground',
 }

 return (
 <span
 ref={ref}
 className={cn(
 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium',
 variants[variant],
 className
 )}
 {...props}
 />
 )
 }
)

Badge.displayName = 'Badge'

export { Badge }
