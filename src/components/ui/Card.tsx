import { HTMLAttributes, forwardRef } from 'react'
import { cn } from '@/lib/utils'

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
 hover?: boolean
 /** A pane that floats on the section background (inbox, 2026-11-20): `rounded-3xl`, clipped so its content follows the corners. */
 floating?: boolean
}

const Card = forwardRef<HTMLDivElement, CardProps>(
 ({ className, hover = false, floating = false, ...props }, ref) => {
 return (
 <div
 ref={ref}
 className={cn(
 'bg-surface-card border border-border shadow-card',
 floating ? 'rounded-3xl overflow-hidden' : 'rounded-2xl',
 // Clickable cards lift one step (md), not to the floating-layer shadow.
 hover && 'transition-[box-shadow,border-color] duration-150 hover:shadow-md hover:border-border-hover',
 className
 )}
 {...props}
 />
 )
 }
)
Card.displayName = 'Card'

const CardHeader = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
 ({ className, ...props }, ref) => (
 <div ref={ref} className={cn('p-6 pb-4', className)} {...props} />
 )
)
CardHeader.displayName = 'CardHeader'

const CardTitle = forwardRef<HTMLHeadingElement, HTMLAttributes<HTMLHeadingElement>>(
 ({ className, ...props }, ref) => (
 <h3 ref={ref} className={cn('text-lg font-semibold text-text-primary', className)} {...props} />
 )
)
CardTitle.displayName = 'CardTitle'

const CardDescription = forwardRef<HTMLParagraphElement, HTMLAttributes<HTMLParagraphElement>>(
 ({ className, ...props }, ref) => (
 <p ref={ref} className={cn('text-sm text-text-secondary mt-1', className)} {...props} />
 )
)
CardDescription.displayName = 'CardDescription'

const CardContent = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
 ({ className, ...props }, ref) => (
 <div ref={ref} className={cn('p-6 pt-0', className)} {...props} />
 )
)
CardContent.displayName = 'CardContent'

const CardFooter = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
 ({ className, ...props }, ref) => (
 <div ref={ref} className={cn('p-6 pt-0 flex items-center', className)} {...props} />
 )
)
CardFooter.displayName = 'CardFooter'

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter }
