import { Loader2 } from '@/components/icons'
import { cn } from '@/lib/utils'

interface SpinnerProps {
 /** sm (h-4, in buttons/inline), md (h-6), lg (h-8, full-page/regional loaders) */
 size?: 'sm' | 'md' | 'lg'
 /** override colour/margins; e.g. `text-current` inside buttons, `mx-auto` when centered */
 className?: string
 /** accessible label announced to screen readers */
 label?: string
}

const sizes = {
 sm: 'h-4 w-4',
 md: 'h-6 w-6',
 lg: 'h-8 w-8',
}

/**
 * The single app spinner. Use for auth gates, regional/inline loaders, and
 * in-button `isLoading`. For content areas that will land into a known layout,
 * use a `Skeleton*` preset instead (no CLS) — see design-system/patterns.md.
 */
export function Spinner({ size = 'md', className, label = 'Loading' }: SpinnerProps) {
 return (
 <Loader2
 role="status"
 aria-label={label}
 className={cn('animate-spin text-brand-primary', sizes[size], className)}
 />
 )
}
